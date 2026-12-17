import { serve } from "bun";
import { join } from "node:path";
import { createHandler } from "./app.js";
import { proxyEarthmc } from "./proxy.js";

const apiOnly = process.argv.includes("--api-only");
const key = process.env.API_KEY?.trim();
if (!key) throw new Error("Set API_KEY in the server environment or root .env file.");

const server = serve({
  hostname: apiOnly ? "127.0.0.1" : process.env.HOST || "127.0.0.1",
  port: apiOnly ? 3000 : Number(process.env.PORT || 3000),
  fetch: apiOnly
    ? (request) => proxyEarthmc(request, key)
    : createHandler(join(import.meta.dir, "../dist"), key),
});

console.log("EarthMC listening on " + server.url.origin);
