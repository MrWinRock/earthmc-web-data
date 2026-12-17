import { expect, test } from "bun:test";
import { proxyEarthmc } from "./proxy.js";

const base = "https://proxy.example/api/v4";
const upstream = "https://api.earthmc.net/v4";
const owner = { uuid: "519bcead-f6ce-4918-81ae-26a33af69947", name: "Owner" };
const player = { uuid: "acc514ed-4ccc-46c7-a456-0c45557c3f3a", name: "Player" };
const key = "test-server-secret";

test("forwards public requests to EarthMC using only the server credential", async () => {
  const request = new Request(base + "/nearby?key=client-value", {
    method: "POST",
    headers: { Authorization: "Bearer client-key", Cookie: "session=private" },
    body: JSON.stringify({ query: [{ radius: 100 }], key: "client-key" }),
  });
  const response = await proxyEarthmc(request, key, async (url, init) => {
    expect(url).toBe(upstream + "/nearby");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer " + key);
    expect(headers.get("Cookie")).toBeNull();
    expect(JSON.parse(String(init?.body))).toEqual({ query: [{ radius: 100 }] });
    return Response.json([[]], { headers: { "Set-Cookie": "upstream=private" } });
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  expect(response.headers.get("Set-Cookie")).toBeNull();
  expect(await response.json()).toEqual([[]]);
});

test("rejects paths outside the app, unsupported methods, and missing configuration", async () => {
  const unexpectedFetch = async () => {
    throw new Error("The request must be rejected before contacting EarthMC");
  };
  const shop = await proxyEarthmc(new Request(base + "/shop", { method: "POST" }), key, unexpectedFetch);
  const nearby = await proxyEarthmc(new Request(base + "/nearby"), key, unexpectedFetch);
  const missing = await proxyEarthmc(new Request(base), "", unexpectedFetch);
  expect(shop.status).toBe(404);
  expect(nearby.status).toBe(405);
  expect(missing.status).toBe(503);
});

test("keeps private bank history out of town and nation responses", async () => {
  for (const path of ["/towns", "/nations"]) {
    const request = new Request(base + path, {
      method: "POST",
      body: JSON.stringify({ query: ["Example"] }),
    });
    const response = await proxyEarthmc(request, key, async () =>
      Response.json([{ name: "Example", stats: { balance: 5 }, bankhistory: ["private"] }]),
    );
    expect(await response.json()).toEqual([{ name: "Example", stats: { balance: 5 } }]);
  }
});

test("returns the key owner in player lookups only when they appear in the public list", async () => {
  for (const ownerIsPublic of [false, true]) {
    const request = new Request(base + "/players", {
      method: "POST",
      body: JSON.stringify({ query: [owner.name, player.name], template: { name: true } }),
    });
    const response = await proxyEarthmc(request, key, async (url, init) => {
      if (url === upstream + "/authtest") return Response.json({ authorized: owner.uuid });
      if (init?.method === "GET") return Response.json(ownerIsPublic ? [owner, player] : [player]);
      expect(JSON.parse(String(init?.body))).toEqual({ query: [owner.name, player.name] });
      return Response.json([owner, player]);
    });
    expect(await response.json()).toEqual(ownerIsPublic ? [{ name: owner.name }, { name: player.name }] : [{ name: player.name }]);
  }
});

test("does not return the upstream error body after sending a credential", async () => {
  const response = await proxyEarthmc(new Request(base), key, async () =>
    new Response(key, { status: 429, headers: { "Retry-After": "30" } }),
  );
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("30");
  expect(await response.text()).not.toContain(key);
});

test("rejects player details if the response is missing the UUID needed for the opt-out check", async () => {
  const request = new Request(base + "/players", {
    method: "POST",
    body: JSON.stringify({ query: ["Example"] }),
  });
  const response = await proxyEarthmc(request, key, async (url) =>
    url === upstream + "/authtest"
      ? Response.json({ authorized: owner.uuid })
      : Response.json([{ name: "unverified player" }]),
  );
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("unverified player");
});

test("allows cross-origin preflights from the published frontend", async () => {
  const request = new Request(base + "/players", {
    method: "OPTIONS",
    headers: { Origin: "https://example.github.io", "Access-Control-Request-Method": "POST" },
  });
  const response = await proxyEarthmc(request, undefined);
  expect(response.status).toBe(204);
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
});

test("preserves the existing health endpoint and API prefix", async () => {
  const health = await proxyEarthmc(new Request("https://proxy.example/health"), undefined);
  expect(await health.json()).toEqual({ status: "ok", message: "Proxy running" });

  const status = await proxyEarthmc(new Request("https://proxy.example/api/"), key, async (url) => {
    expect(url).toBe(upstream);
    return Response.json({ version: "1.21" });
  });
  expect(await status.json()).toEqual({ version: "1.21" });

  const lookup = await proxyEarthmc(new Request("https://proxy.example/api/nations", {
    method: "POST",
    body: JSON.stringify({ query: "Japan", template: { name: true, bankhistory: true } }),
  }), key, async (url, init) => {
    expect(url).toBe(upstream + "/nations");
    expect(JSON.parse(String(init?.body))).toEqual({ query: "Japan" });
    return Response.json([{ name: "Japan", stats: { balance: 5 }, bankhistory: ["private"] }]);
  });
  expect(await lookup.json()).toEqual([{ name: "Japan" }]);
});
