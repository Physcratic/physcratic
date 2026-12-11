import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(resolve(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools(process.env.CHROMIUM_PATH ? "playwright-core" : "playwright");
const { outputFiles } = await createRequire(require.resolve("tsx"))("esbuild").build({
  entryPoints: ["tests/studio-contest-tools-harness.tsx"], bundle: true, write: false, outfile: "bundle.js", format: "esm",
  platform: "browser", jsx: "automatic", alias: { "@": process.cwd() },
  define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
});
const css = execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "app/globals.css"], { maxBuffer: 8_000_000 });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [width, organizer] of [[390, false], [1440, true]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    let user = "sheet-author", adminReads = 0;
    const writes = [];
    let saved;
    await page.route("**/*", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/bundle.js") return route.fulfill({ contentType: "text/javascript", body: outputFiles[0].text });
      if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (path === "/api/auth/get-session") return route.fulfill({ json: { session: { id: "synthetic", userId: user }, user: { id: user, emailVerified: true } } });
      if (path === "/api/contests/access") return route.fulfill({ json: { canManage: organizer } });
      if (path.startsWith("/api/contests/admin")) {
        if (route.request().method() !== "GET") {
          writes.push([route.request().method(), path]);
          assert.ok(organizer);
          const body = route.request().postDataJSON();
          const draft = body.draft || body;
          saved = { ...draft, startsAt: "2026-12-15T12:00:00Z", id: "mock-round", version: (saved?.version || 0) + 1, published: false };
          return route.fulfill({ json: { contest: saved } });
        }
        adminReads++;
        return route.fulfill({ json: { contests: saved ? [saved] : [], problems: [{ id: "mechanics", title: "Mechanics", topic: "Physics", points: 1 }] } });
      }
      if (path.startsWith("/api/")) throw Error("Unexpected API request " + path);
      return route.fulfill({ contentType: "text/html", body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>' });
    });
    await page.goto("http://localhost/dashboard/author?tool=contest");
    await page.getByLabel("Contest title").fill("Mechanics round");
    await page.getByLabel("Problem 1", { exact: true }).fill("Find the acceleration.");
    await page.getByRole("button", { name: "Add problem" }).press("Enter");
    await page.getByLabel("Problem 2", { exact: true }).fill("Find the period.");
    await page.getByRole("button", { name: "Move problem 2 up" }).press("Enter");
    await page.reload();
    assert.equal(await page.getByLabel("Problem 1", { exact: true }).inputValue(), "Find the period.");
    await page.getByRole("button", { name: "Remove problem 1" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    const popup = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Print or save as PDF" }).click();
    const paper = await popup;
    assert.equal(await paper.getByRole("heading", { level: 1 }).innerText(), "Mechanics round");
    assert.equal(await paper.getByRole("heading", { level: 2 }).count(), 2);
    await paper.close();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download contest sheet" }).click();
    const file = await download;
    assert.equal(file.suggestedFilename(), "Mechanics round.txt");
    assert.match(await readFile(await file.path(), "utf8"), /Problem 1\nFind the period\.\n\nProblem 2\nFind the acceleration\./);
    assert.equal(adminReads, 0);
    if (organizer) {
      await page.getByRole("button", { name: "Create or manage online contests" }).click();
      await page.getByLabel("Contest name", { exact: true }).waitFor();
      assert.equal(await page.getByLabel("Contest name", { exact: true }).inputValue(), "");
      await page.getByLabel("Contest name", { exact: true }).fill("Online mechanics");
      await page.getByRole("button", { name: "Hide online contests" }).click();
      await page.getByRole("button", { name: "Create or manage online contests" }).click();
      assert.equal(await page.getByLabel("Contest name", { exact: true }).inputValue(), "Online mechanics");
      assert.ok(adminReads > 0);
      await page.getByLabel("Description", { exact: true }).fill("A synthetic mechanics round.");
      await page.locator("#pick-mechanics").click();
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByRole("button", { name: "New draft", exact: true }).waitFor();
      await page.getByLabel("Contest name", { exact: true }).fill("Edited mechanics round");
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByText("Edited mechanics round", { exact: true }).first().waitFor();
      await page.getByRole("button", { name: /^(Publish|Review and publish)$/ }).first().click();
      await page.getByRole("button", { name: "Keep draft" }).click();
    } else {
      assert.equal(await page.getByRole("button", { name: "Create or manage online contests" }).count(), 0);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    user = "other-account";
    await page.reload();
    await page.getByRole("button", { name: "Reload Studio" }).waitFor();
    assert.equal(await page.getByLabel("Contest title").count(), 0);
    assert.deepEqual(writes, organizer ? [["POST", "/api/contests/admin"], ["PUT", "/api/contests/admin/mock-round"]] : []);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS sheet editing, tab recovery, download, account isolation and organizer access at ${width}px`);
  }
} finally { await browser.close(); }
