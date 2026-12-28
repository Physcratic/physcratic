// The Arena list keeps its page. Page 2 is opened, a problem on it is opened, and browser back, the problem page's back
// link and a reload all return to page 2 at the same scroll position. Page 1 has a clean URL with no ?page=1, a filter
// change starts again at page 1 and a page past the end is corrected. The collection API is a synthetic stand-in.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import arena from "../lib/arena/index.json" with { type: "json" };

const require = createRequire(import.meta.url);
const tools = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS || "/tmp/physcratic-editor-test", "package.json"));
const { chromium } = tools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");

const ids = arena.problems.map(p => p.id).sort();
assert.ok(ids.length > 48 && ids.length <= 72, "the fixture expects three pages of Arena problems");
const entry = id => ({ key: `arena:${id}`, kind: "arena", id, title: `Problem ${id}`, tags: [], summary: `Summary of ${id}.`, estimatedDifficulty: null, author: null });
function collection(url) {
  const q = (url.searchParams.get("q") ?? "").toLowerCase();
  const matching = ids.filter(id => id.toLowerCase().includes(q));
  const after = url.searchParams.get("after");
  const start = after ? matching.indexOf(after.slice("arena:".length)) + 1 : 0;
  const problems = matching.slice(start, start + 24);
  const more = start + 24 < matching.length;
  return { problems: problems.map(entry), nextCursor: more ? `arena:${problems.at(-1)}` : null, authoredUnavailable: false, attributionUnavailable: false };
}

const temp = await mkdtemp(join(tmpdir(), "arena-page-return-"));
let server, browser;
try {
  await build({ entryPoints: ["tests/arena-page-return-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic", alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent" });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  const requests = [];
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/auth/")) { res.setHeader("content-type", "application/json"); res.end("null"); return; }
    if (url.pathname === "/api/arena/collection") { requests.push(url.search); res.setHeader("content-type", "application/json"); res.end(JSON.stringify(collection(url))); return; }
    if (url.pathname === "/bundle.js" || url.pathname === "/style.css") {
      res.setHeader("content-type", url.pathname.endsWith(".js") ? "application/javascript" : "text/css");
      res.end(await readFile(join(temp, url.pathname.slice(1))));
      return;
    }
    // no-store keeps the pages out of the back-forward cache, so going back loads the list again from its URL.
    res.setHeader("content-type", "text/html");
    res.setHeader("cache-control", "no-store");
    res.end('<!doctype html><html lang="en" class="dark"><head><title>Arena page return</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 700 }, reducedMotion: "reduce" });
  await context.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));

  const cards = () => page.locator("[data-problem-card]");
  const firstCard = () => cards().first().getAttribute("data-problem-card");
  const showing = async (first, count) => {
    await page.waitForFunction(([key, n]) => {
      const all = document.querySelectorAll("[data-problem-card]");
      return all.length === n && all[0].getAttribute("data-problem-card") === key;
    }, [`arena:${first}`, count]);
  };
  const path = () => { const u = new URL(page.url()); return u.pathname + u.search; };

  // Page 1 has a clean URL.
  await page.goto(`${origin}/problems`);
  await showing(ids[0], 24);
  assert.equal(path(), "/problems");
  assert.equal(await page.getByText(/on this page|problems shown/).count(), 0, "no count line in the list");

  // Next and Previous write the page to the URL, and page 1 goes back to the clean URL.
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await showing(ids[24], 24);
  assert.equal(path(), "/problems?page=2");
  await page.getByRole("button", { name: "Previous page", exact: true }).click();
  await showing(ids[0], 24);
  assert.equal(path(), "/problems", "page 1 never carries ?page=1");
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await showing(ids[24], 24);

  // Open a problem from far down page 2.
  const target = ids[24 + 18];
  const link = page.locator(`[data-problem-card="arena:${target}"] a[href^="/dashboard/problems/"]`).first();
  await link.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(150);
  const scrolled = await page.evaluate(() => window.scrollY);
  const openedTop = await page.evaluate(key => document.querySelector(`[data-problem-card="${key}"]`).getBoundingClientRect().top, `arena:${target}`);
  assert.ok(scrolled > 1000, `the list is scrolled down (${scrolled})`);
  await link.evaluate(a => a.click()); // no auto-scroll, so the saved spot is the one measured above
  await page.waitForURL(`${origin}/dashboard/problems/${target}`);
  const back = page.getByRole("link", { name: "All problems", exact: true });
  await page.waitForFunction(() => document.querySelector("a")?.getAttribute("href") === "/problems?page=2");

  // The opened card is back at the same place in the window. Card heights can differ by a few pixels between loads, so
  // the card is the anchor rather than the raw page offset.
  const cardTop = () => page.evaluate(key => document.querySelector(`[data-problem-card="${key}"]`)?.getBoundingClientRect().top ?? null, `arena:${target}`);
  const returnedAt = async (label) => {
    assert.equal(path(), "/problems?page=2", `${label}: the URL keeps page 2`);
    await showing(ids[24], 24);
    await page.waitForFunction(() => window.scrollY > 1000, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(200);
    const top = await cardTop(), y = await page.evaluate(() => window.scrollY);
    assert.ok(y > 1000, `${label}: the list is scrolled down again (${y})`);
    assert.ok(top !== null && Math.abs(top - openedTop) <= 4, `${label}: the opened card is at ${top}, it was at ${openedTop}`);
  };

  // Browser back.
  await page.goBack();
  await returnedAt("browser back");

  // The problem page's back link.
  await page.goForward();
  await page.waitForURL(`${origin}/dashboard/problems/${target}`);
  await page.waitForFunction(() => document.querySelector("a")?.getAttribute("href") === "/problems?page=2");
  await back.click();
  await returnedAt("back link");

  // A reload keeps the page. A fresh visit starts at the top.
  await page.reload();
  assert.equal(path(), "/problems?page=2");
  await showing(ids[24], 24);

  // A shared link to page 3 opens page 3, and a page past the end shows the last page with a corrected URL.
  await page.goto(`${origin}/problems?page=3`);
  await showing(ids[48], ids.length - 48);
  assert.equal(await page.getByRole("button", { name: "Next page", exact: true }).isDisabled(), true);
  await page.goto(`${origin}/problems?page=9`);
  await showing(ids[48], ids.length - 48);
  assert.equal(path(), "/problems?page=3");
  await page.goto(`${origin}/problems?page=1`);
  await showing(ids[0], 24);

  // A filter change starts again at page 1, and the search stays in the URL.
  await page.goto(`${origin}/problems?page=2`);
  await showing(ids[24], 24);
  const term = ids[0].slice(0, 3);
  await page.getByLabel("Search", { exact: true }).fill(term);
  await page.waitForFunction(t => new URL(location.href).searchParams.get("q") === t, term);
  assert.equal(new URL(page.url()).searchParams.has("page"), false);
  await page.waitForFunction(t => [...document.querySelectorAll("[data-problem-card]")].every(c => c.getAttribute("data-problem-card").toLowerCase().includes(t.toLowerCase())), term);

  assert.deepEqual(errors, []);
  assert.ok(requests.length > 0);
  console.log("PASS Arena list keeps its page and scroll after browser back, the back link and a reload, page 1 has a clean URL.");
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
