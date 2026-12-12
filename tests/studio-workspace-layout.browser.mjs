import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const tools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(resolve(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = tools(process.env.CHROMIUM_PATH ? "playwright-core" : "playwright");
const js = await createRequire(require.resolve("tsx"))("esbuild").build({
  entryPoints: ["tests/problem-authoring-harness.tsx"], bundle: true, write: false, outfile: "bundle.js", format: "esm",
  platform: "browser", jsx: "automatic", alias: { "@": process.cwd() },
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
});
const css = execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "app/globals.css"], { maxBuffer: 8_000_000 });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const drafts = ["draft", "published"].map((state, i) => ({
      problemId: String(i), title: i ? "Published mechanics problem" : "Pendulum draft", version: 1, updatedAt: "2026-12-01", state,
    }));
    let fail = true;
    await page.route("**/*", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/bundle.js") return route.fulfill({ contentType: "text/javascript", body: js.outputFiles.find(file => file.path.endsWith("bundle.js")).text });
      if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (path === "/api/authored-problems/drafts") return route.fulfill(fail ? { status: 503, json: {} } : { json: { drafts, nextCursor: null } });
      if (path.startsWith("/api/")) return route.fulfill({ json: { canManage: false } });
      return route.fulfill({ contentType: "text/html", body: '<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>' });
    });
    await page.addInitScript(() => localStorage.setItem("physcratic.tour.studio.v1", "seen"));
    await page.goto("http://localhost/dashboard/author");
    const retry = page.getByRole("button", { name: "Retry loading drafts" });
    await retry.waitFor();
    fail = false;
    await retry.press("Enter");
    const draft = page.getByRole("heading", { name: "Pendulum draft" });
    await draft.waitFor();
    const search = page.getByLabel("Find a saved problem");
    await search.fill("pendulum");
    assert.equal(await page.getByRole("heading", { name: "Published mechanics problem" }).count(), 0);
    await search.fill("");
    await page.getByRole("link", { name: /View published problem/ }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Start a three-part problem" }).getAttribute("href"), "/dashboard/author?new=parts");
    assert.equal(await page.getByRole("link", { name: "Create a contest sheet" }).getAttribute("href"), "/dashboard/author?tool=contest");
    const create = await page.getByRole("region", { name: "Start a problem" }).boundingBox();
    const library = await page.getByRole("region", { name: "Your problem library" }).boundingBox();
    assert.ok(width < 500 ? library.y >= create.y + create.height - 1 : library.x >= create.x + create.width - 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.ok(await page.getByRole("button", { name: "Delete Published mechanics problem" }).isDisabled());
    await page.getByRole("button", { name: "Recovery" }).press("Enter");
    await page.getByRole("button", { name: "Clean old unused uploads" }).waitFor();
    await page.getByRole("button", { name: "New problem", exact: true }).press("Enter");
    await page.getByRole("button", { name: "Back to drafts" }).press("Enter");
    await draft.waitFor();
    await page.goto("http://localhost/dashboard/author?new=parts");
    await page.getByRole("button", { name: "Back to drafts" }).waitFor();
    assert.equal(await page.locator('[data-simple-field^="q:"]').count(), 3);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS Studio layout, library retry, disclosures and editor round trip at ${width}px`);
  }
} finally { await browser.close(); }
