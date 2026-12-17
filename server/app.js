import { file, Glob } from "bun";
import { join } from "node:path";
import { proxyEarthmc } from "./proxy.js";

export function createHandler(dist, apiKey) {
  // Only serve files from the build. Request paths never become filesystem paths.
  const assets = new Map();
  for (const name of new Glob("**/*").scanSync({ cwd: dist, onlyFiles: true })) {
    assets.set("/" + name.replaceAll("\\", "/"), file(join(dist, name)));
  }
  const index = assets.get("/index.html");
  if (!index) throw new Error("Missing dist/index.html. Run bun run build first.");

  return function handle(request) {
    const path = new URL(request.url).pathname;
    if (path === "/health" || path === "/api" || path.startsWith("/api/")) {
      return proxyEarthmc(request, apiKey);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const asset = assets.get(path);
    if (asset) return new Response(asset);
    if (path.startsWith("/assets/") || path.includes(".")) {
      return new Response("Not found", { status: 404 });
    }
    return new Response(index);
  };
}
