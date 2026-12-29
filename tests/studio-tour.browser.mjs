// The Studio tour in real Chromium, on the real Simple editor and tour with an in-memory draft (no API, no database).
// In the five steps and in PDF mode, at 375 and 1440: every card has a ring on a target that is on screen, no card points
// at nothing, the counter counts only the cards shown, the walk reaches the last card, and Back never lands on a skipped
// step. ?missing=1 adds a step whose target does not exist: it must be skipped and left out of the count. In the steps a
// target drawn 2.5 seconds late is still waited for, and every other card shows within a moment.
// Run: node --import tsx tests/studio-tour.browser.mjs   (CHROMIUM_PATH optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename, resolve } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-studio-tour-"));
let browser, server;
try {
  await build({
    entryPoints: ["tests/studio-tour-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": process.cwd(), "next/navigation": resolve("tests/studio-tour-next-navigation.ts") },
    define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/bundle.js" || path === "/style.css") {
      res.setHeader("Content-Type", path.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, basename(path))));
    }
    if (path.startsWith("/api/")) { res.writeHead(404); return res.end("{}"); }
    res.setHeader("Content-Type", "text/html");
    res.end('<!doctype html><html lang="en" class="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio tour test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  const errors = [];
  let checks = 0;
  const ok = (cond, msg) => { checks++; assert.ok(cond, msg); };

  const STEPS = ["The main question", "Part a", "Equations", "Type it like you say it", "An image", "Move and copy", "Final answer", "Answer preview", "The worked solution", "Where it's from", "Difficulty rating", "More options", "Publish"];
  const PDF = ["Your PDF", "Part a", "Equations", "Type it like you say it", "Final answer", "Answer preview", "Where it's from", "Difficulty rating", "More options", "Publish"];
  const LAST = { steps: "The bar at the bottom lists anything still missing. Press an item to fix it, then press Publish.", pdf: "Tick the rights box above, then press Publish." };

  for (const width of [375, 1440]) {
    for (const mode of ["steps", "pdf"]) {
      // missing: a step whose target does not exist. late: in the steps, the answer preview is drawn 2.5 seconds late.
      for (const variant of mode === "steps" ? ["", "missing", "late"] : ["", "missing"]) {
        const missing = variant === "missing";
        const late = variant === "late";
        const label = `${width} ${mode}${variant ? ` ${variant}` : ""}`;
        const context = await browser.newContext({ viewport: { width, height: width === 375 ? 800 : 900 } });
        const page = await context.newPage();
        page.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
        await page.goto(`${origin}/?${mode === "pdf" ? "pdf=1&" : ""}${missing ? "missing=1" : ""}`);
        await page.locator(`[data-tour-mode="${mode}"]`).waitFor();
        // Records any card that points at nothing, however briefly it shows.
        await page.evaluate(() => {
          window.__pointedAtNothing = 0;
          new MutationObserver(() => { if (document.querySelector("[data-tour-missing]")) window.__pointedAtNothing++; }).observe(document.body, { subtree: true, childList: true, attributes: true });
        });
        await page.evaluate(() => window.__startTour());
        const expected = mode === "pdf" ? PDF : STEPS;
        const card = page.locator("[data-tour-card]");
        const titles = [];
        for (let i = 0; i < 20; i++) {
          const began = Date.now();
          await card.waitFor({ timeout: 12000 });
          // The card is drawn once its target is found. Wait for the ring and the position.
          await page.waitForFunction(() => document.querySelector("[data-tour-ring]") && document.querySelector("[data-tour-card]")?.style.visibility !== "hidden", null, { timeout: 4000 });
          const info = await page.evaluate(() => {
            const c = document.querySelector("[data-tour-card]");
            const ring = document.querySelector("[data-tour-ring]").getBoundingClientRect();
            return {
              title: c.querySelector("p[id]").textContent,
              text: c.querySelectorAll("p[id]")[1].textContent,
              status: c.querySelector('[role="status"]').textContent,
              counter: c.querySelector("span.ml-auto").textContent,
              back: !!Array.from(c.querySelectorAll("button")).find((b) => b.textContent === "Back"),
              next: Array.from(c.querySelectorAll("button")).find((b) => /^(Next|Done)$/.test(b.textContent)).textContent,
              ring: { w: ring.width, h: ring.height, top: ring.top, bottom: ring.bottom },
              vh: innerHeight,
            };
          });
          titles.push(info.title);
          const n = titles.length;
          // A step left out by the mode is never counted. A step whose target is not on the page can only be left out of the
          // count once the tour has looked for it, so before it the total still includes it.
          const beforeSkip = missing && n <= expected.indexOf("Answer preview") + 1;
          const total = beforeSkip ? expected.length + 1 : expected.length;
          ok(info.counter === `${n} of ${total}`, `${label}: counter "${info.counter}" on card ${n}`);
          ok(info.status === `Step ${n} of ${total}: ${info.title}`, `${label}: status "${info.status}"`);
          ok(info.ring.w > 0 && info.ring.h > 0 && info.ring.bottom > 0 && info.ring.top < info.vh, `${label}: ${info.title} has a ring on screen`);
          ok(info.back === (n > 1), `${label}: Back only after the first card shown (${info.title})`);
          // A step outside the mode is skipped at once, so every card shows within a moment of Next, the first one too.
          // Only a missing target costs a wait: about 10 seconds in the steps, which wait for a slow page, and 1.5 in PDF mode.
          // A late target is waited for.
          const took = Date.now() - began;
          const afterMissing = missing && titles.at(-2) === "Answer preview";
          if (afterMissing) ok(mode === "pdf" ? took > 1200 && took < 2500 : took > 9000 && took < 11500, `${label}: ${info.title} after the missing step (${took}ms)`);
          else if (late && info.title === "Answer preview") ok(took > 2000 && took < 4000, `${label}: the late answer preview is waited for (${took}ms)`);
          else ok(took < (n === 1 ? 500 : 800), `${label}: ${info.title} shows at once (${took}ms)`);
          if (n === 2) {
            // Back from the second card lands on the first card shown, never on a skipped step.
            await card.getByRole("button", { name: "Back", exact: true }).click();
            await page.waitForFunction((t) => document.querySelector("[data-tour-card] p[id]")?.textContent === t && document.querySelector("[data-tour-ring]"), titles[0], { timeout: 4000 });
            ok((await card.locator("span.ml-auto").textContent()).startsWith("1 of "), `${label}: Back lands on card 1`);
            await card.getByRole("button", { name: "Next", exact: true }).click();
            await page.waitForFunction((t) => document.querySelector("[data-tour-card] p[id]")?.textContent === t && document.querySelector("[data-tour-ring]"), titles[1], { timeout: 4000 });
          }
          if (info.next === "Done") {
            ok(info.text === LAST[mode], `${label}: last card text "${info.text}"`);
            await card.getByRole("button", { name: "Done", exact: true }).click();
            break;
          }
          const before = info.title;
          // The answer preview disappears for 2.5 seconds as the tour moves to it, like a page that draws it late.
          if (late && info.title === "Final answer") await page.evaluate(() => {
            const style = Object.assign(document.createElement("style"), { textContent: '[data-tour="studio-try"]{display:none}' });
            document.head.append(style);
            setTimeout(() => style.remove(), 2500);
          });
          await card.getByRole("button", { name: "Next", exact: true }).click();
          await page.waitForFunction((t) => document.querySelector("[data-tour-card] p[id]")?.textContent !== t, before, { timeout: 4000, polling: 16 });
        }
        ok(JSON.stringify(titles) === JSON.stringify(expected), `${label}: walk ${titles.join(" > ")}`);
        ok((await card.count()) === 0, `${label}: Done closes it`);
        ok((await page.evaluate(() => window.__pointedAtNothing)) === 0, `${label}: no card ever pointed at nothing`);
        console.log(`${label}: ${titles.join(" > ")}`);
        await context.close();
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(`${checks} checks passed`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
