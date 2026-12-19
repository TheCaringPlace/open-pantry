import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import Fastify from "fastify";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "vitest";
import { registerFrontend } from "@thecaringplace/open-pantry-api-common/http/frontend.js";

describe.each([
  { app: "Portal", basePath: "/" as const },
  { app: "Time Tracker", basePath: "/" as const },
])("$app frontend", ({ basePath }) => {
  let directory: string;
  let app: ReturnType<typeof Fastify>;

  afterEach(async () => {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  });

  it("redirects to its Vite base path, serves assets, and falls back to the SPA entry point", async () => {
    directory = await mkdtemp(join(tmpdir(), "pantry-frontend-test-"));
    await mkdir(join(directory, "assets"));
    await writeFile(join(directory, "index.html"), "<html>app entry</html>");
    await writeFile(join(directory, "assets", "app.js"), "console.log('app');");

    app = Fastify();
    registerFrontend(app, { basePath, directory });
    await app.ready();

    const root = await app.inject("/");
    if (basePath === "/") {
      assert.equal(root.statusCode, 200);
      assert.equal(root.body, "<html>app entry</html>");
    } else {
      assert.equal(root.statusCode, 302);
      assert.equal(root.headers.location, `${basePath}/`);
    }

    const robots = await app.inject("/robots.txt");
    assert.equal(robots.statusCode, 200);
    assert.equal(robots.headers["content-type"], "text/plain; charset=utf-8");
    assert.equal(robots.body, "User-agent: *\nDisallow: /\n");

    if (basePath !== "/") {
      const noSlash = await app.inject(basePath);
      assert.equal(noSlash.statusCode, 302);
      assert.equal(noSlash.headers.location, `${basePath}/`);
    }

    const entry = await app.inject(basePath === "/" ? "/" : `${basePath}/`);
    assert.equal(entry.statusCode, 200);
    assert.equal(entry.body, "<html>app entry</html>");
    assert.match(entry.headers["content-type"] ?? "", /text\/html/);
    assert.equal(entry.headers["cache-control"], "no-cache");

    const asset = await app.inject(
      basePath === "/" ? "/assets/app.js" : `${basePath}/assets/app.js`,
    );
    assert.equal(asset.statusCode, 200);
    assert.equal(asset.body, "console.log('app');");
    assert.match(asset.headers["content-type"] ?? "", /javascript/);
    assert.equal(asset.headers["cache-control"], "public, max-age=31536000, immutable");

    const route = await app.inject(
      basePath === "/" ? "/volunteers/clock" : `${basePath}/volunteers/clock`,
    );
    assert.equal(route.statusCode, 200);
    assert.equal(route.body, "<html>app entry</html>");

    if (basePath === "/") {
      const unknownApi = await app.inject("/api/not-a-route");
      assert.equal(unknownApi.statusCode, 404);
      assert.equal(unknownApi.headers["content-type"], "application/problem+json; charset=utf-8");
    }

    const missingAsset = await app.inject(
      basePath === "/" ? "/assets/missing.js" : `${basePath}/assets/missing.js`,
    );
    assert.equal(missingAsset.statusCode, 404);
  });
});
