const upstreamBase = "https://api.earthmc.net/v4";
const maxQueryBytes = 16_384;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const entityRoutes = ["/players", "/towns", "/nations", "/quarters"];
const getRoutes = ["", "/online", ...entityRoutes];
const postRoutes = ["/nearby", "/location", ...entityRoutes];
const privateDetailRoutes = ["/players", "/towns", "/nations"];
const corsHeaders = { "Access-Control-Allow-Origin": "*" };

function errorResponse(status, message) {
  return Response.json({ error: message }, { status, headers: corsHeaders });
}

async function readQuery(request) {
  const reader = request.body?.getReader();
  if (!reader) return errorResponse(400, "A query is required.");

  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxQueryBytes) {
      await reader.cancel();
      return errorResponse(413, "The query is too large.");
    }
    body += decoder.decode(value, { stream: true });
  }

  try {
    const { query, template } = JSON.parse(body + decoder.decode()) ?? {};
    if (query != null) return { query, template };
  } catch {
    return errorResponse(400, "The query must be valid JSON.");
  }
  return errorResponse(400, "A query is required.");
}

function applyTemplate(records, template) {
  if (!template || typeof template !== "object" || Array.isArray(template)) return records;

  const fields = Object.keys(template);
  if (fields.length === 0) return records;

  return records.map((record) =>
    Object.fromEntries(
      fields
        .filter((field) => template[field] === true && Object.hasOwn(record, field))
        .map((field) => [field, record[field]]),
    ),
  );
}

async function filterPlayerDetails(records, earthmc) {
  if (records.length === 0) return records;
  if (!records.every((record) => typeof record?.uuid === "string" && uuid.test(record.uuid))) {
    throw new Error("EarthMC returned a player with no valid UUID.");
  }

  // EarthMC lets the key owner query their own opted-out player.
  const auth = await earthmc("/authtest");
  if (!auth.ok) throw new Error("Could not verify the key owner.");
  const { authorized } = await auth.json();
  if (typeof authorized !== "string" || !uuid.test(authorized)) {
    throw new Error("EarthMC returned an invalid key owner.");
  }
  const ownerUuid = authorized.toLowerCase();
  const isOwner = (record) => record.uuid?.toLowerCase() === ownerUuid;
  if (!records.some(isOwner)) return records;

  const players = await earthmc("/players");
  if (!players.ok) throw new Error("Could not verify public player visibility.");
  const publicPlayers = await players.json();
  return publicPlayers.some(isOwner) ? records : records.filter((record) => !isOwner(record));
}

export async function proxyEarthmc(request, apiKey, fetchUpstream = fetch) {
  const path = new URL(request.url).pathname;
  if (path === "/health" && request.method === "GET") {
    return Response.json({ status: "ok", message: "Proxy running" }, { headers: corsHeaders });
  }

  const match = /^\/api(?:\/v4)?(\/[^/]+)?\/?$/.exec(path);
  if (!match) return errorResponse(404, "API route not found.");

  const route = match[1] ?? "";
  const methods = [];
  if (getRoutes.includes(route)) methods.push("GET");
  if (postRoutes.includes(route)) methods.push("POST");
  if (methods.length === 0) return errorResponse(404, "API route not found.");
  methods.push("OPTIONS");

  const allow = methods.join(", ");
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders,
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": allow,
      },
    });
  }
  if (!methods.includes(request.method)) {
    const response = errorResponse(405, "HTTP method not allowed for this route.");
    response.headers.set("Allow", allow);
    return response;
  }

  const key = apiKey?.trim();
  if (!key) return errorResponse(503, "The EarthMC proxy has no API key configured.");

  try {
    const isPost = request.method === "POST";
    const payload = isPost ? await readQuery(request) : undefined;
    if (payload instanceof Response) return payload;

    const signal = AbortSignal.timeout(15_000);
    function earthmc(endpoint, body) {
      const headers = new Headers({ Authorization: "Bearer " + key });
      if (body !== undefined) headers.set("Content-Type", "application/json");
      return fetchUpstream(upstreamBase + endpoint, {
        method: body === undefined ? "GET" : "POST",
        headers,
        body,
        redirect: "error",
        signal,
      });
    }

    const filterDetails = isPost && privateDetailRoutes.includes(route);
    // Filter private fields before applying a client template.
    const body = payload && JSON.stringify(filterDetails ? { query: payload.query } : payload);
    const upstream = await earthmc(route, body);
    if (!upstream.ok) {
      const response = errorResponse(upstream.status, "EarthMC rejected the request.");
      const retryAfter = upstream.headers.get("Retry-After");
      if (retryAfter) response.headers.set("Retry-After", retryAfter);
      return response;
    }

    if (filterDetails) {
      let records = await upstream.json();
      if (!Array.isArray(records)) throw new Error("EarthMC returned invalid lookup results.");
      if (route === "/players") {
        records = await filterPlayerDetails(records, earthmc);
      } else {
        for (const record of records) delete record.bankhistory;
      }
      return Response.json(applyTemplate(records, payload.template), {
        status: upstream.status,
        headers: corsHeaders,
      });
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return errorResponse(502, "The EarthMC proxy could not complete the request.");
  }
}
