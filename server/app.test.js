import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHandler } from "./app.js";

test("serves the built app and keeps API and missing asset errors out of the SPA", async () => {
  const dir = mkdtempSync(join(tmpdir(), "earthmc-test-"));
  try {
    writeFileSync(join(dir, "index.html"), "<main>EarthMC</main>");
    writeFileSync(join(dir, "app.js"), "export default 1");
    const handle = createHandler(dir, "");
    const get = (path) => handle(new Request("http://localhost" + path));
    for (const path of ["/", "/towns?search=London", "/players/"]) {
      expect(await (await get(path)).text()).toBe("<main>EarthMC</main>");
    }
    expect(await (await get("/app.js")).text()).toBe("export default 1");
    expect((await get("/health")).status).toBe(200);
    expect((await get("/api/v4")).status).toBe(503);
    for (const path of ["/api/v4/shop", "/assets/missing.js", "/.env", "/server/proxy.js"]) {
      expect((await get(path)).status).toBe(404);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
