// The Card picture control in real Chromium, against the real SimpleEditor with an in-memory draft (tests/simple-options-harness.tsx).
// A fake media route stands in for the private upload, so there is no database and no storage. In the steps (Details, More options)
// and in PDF mode, at 375 and 1440 in light and dark: empty, uploading, uploaded with a description, Remove, an upload error,
// an existing setup picture shown as the card picture and never doubled, axe and no sideways scroll.
// Run: node --import tsx tests/card-picture.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { goStep } from "./studio-steps.helpers.mjs";
import axeSettle from "./axe-settle.cjs";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { default: AxeBuilder } = browserTools("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve("tsx"))("esbuild");

const problemId = "00000000-0000-4000-8000-000000000001";
// A 1 by 1 PNG.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
let failNext = 0;
let uploads = 0;
const temp = await mkdtemp(join(tmpdir(), "physcratic-card-picture-"));
let browser, server;
try {
  await build({
    entryPoints: ["tests/simple-options-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const path = url.pathname;
    if (path === "/bundle.js" || path === "/style.css") {
      res.setHeader("Content-Type", path.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, basename(path))));
    }
    // The upload: answers what the private media route answers, after a short wait so the uploading state can be seen.
    if (req.method === "POST" && path === `/api/authored-problems/drafts/${problemId}/media`) {
      for await (const chunk of req) void chunk;
      await new Promise((r) => setTimeout(r, 400));
      res.setHeader("Content-Type", "application/json");
      if (failNext > 0) {
        failNext--;
        res.writeHead(429);
        return res.end(JSON.stringify({ error: "Daily upload limit reached. Try again tomorrow." }));
      }
      uploads++;
      return res.end(JSON.stringify({ id: crypto.randomUUID(), problemId, purpose: "statement-image", filename: "card.png", mediaType: "image/png", bytes: png.length }));
    }
    if (req.method === "GET" && path.startsWith(`/api/authored-problems/${problemId}/media/`)) {
      res.setHeader("Content-Type", "image/png");
      return res.end(png);
    }
    if (path.startsWith("/api/")) { res.writeHead(404); return res.end("{}"); }
    const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en" class="${theme}"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Card picture test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  let checks = 0;
  const errors = [];

  /** Opens the editor in the steps (`pdf` false, on Details) or in PDF mode, with More options open. */
  async function open({ width, theme, pdf, query = "" }) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: width < 500 });
    await context.addInitScript(([k, v]) => sessionStorage.setItem(k, v), [`physcratic.studio.files.v1:browser-author:${problemId}`, pdf ? "files" : "text"]);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${origin}/?state=draft&theme=${theme}${query}`);
    await page.locator("#simple-title").waitFor({ state: "attached" });
    if (!pdf) await goStep(page, "Details");
    const summary = page.locator('[data-simple-field="o:problem"] > summary').locator("visible=true");
    if (!(await summary.evaluate((el) => el.parentElement.open))) await summary.click();
    const card = page.locator('section[data-tour="studio-card-picture"]').locator("visible=true");
    await card.waitFor();
    return { context, page, card };
  }
  const context0 = (page) => page.evaluate(() => window.__draft.content.context.map((b) => (b.kind === "image" ? { kind: b.kind, mediaId: b.mediaId, alt: b.alt } : { kind: b.kind })));
  const file = { name: "card.png", mimeType: "image/png", buffer: png };
  async function axeClean(page, tag) {
    const violations = (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    assert.deepEqual(violations, [], `${tag}: axe`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no sideways scroll`);
    checks += 2;
  }
  async function targets44(card, tag) {
    for (const box of await card.getByRole("button").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)))
      assert.ok(box >= 44, `${tag}: a Card picture button is ${box}px high`);
    checks++;
  }

  for (const width of [375, 1440]) {
    for (const theme of ["light", "dark"]) {
      for (const pdf of [false, true]) {
        const tag = `${width} ${theme} ${pdf ? "PDF mode" : "steps"}`;
        const { context, page, card } = await open({ width, theme, pdf, query: "&context=1" });
        // Empty: the upload button and the file limits, and the picture also shows on the problem.
        await card.getByRole("heading", { name: "Card picture", exact: true }).waitFor();
        assert.ok(await card.getByText("It also appears at the top of the problem.", { exact: false }).isVisible(), `${tag}: says it shows on the problem`);
        assert.ok(await card.getByText("PNG, JPEG or WebP, at most 3 MiB.", { exact: true }).isVisible(), `${tag}: limits`);
        assert.equal(await card.getByRole("textbox").count(), 0, `${tag}: no description before a picture`);
        await targets44(card, `${tag} empty`);
        await axeClean(page, `${tag} empty`);
        checks += 3;
        // Uploading, then uploaded: it goes first in the shared context, ahead of the main question text.
        await card.getByLabel("Card picture file", { exact: true }).setInputFiles(file);
        await card.getByRole("status").filter({ hasText: "Uploading…" }).waitFor();
        const alt = card.getByLabel("Describe the image (required)", { exact: true });
        await alt.waitFor();
        let blocks = await context0(page);
        assert.equal(blocks[0].kind, "image", `${tag}: the card picture is first`);
        assert.deepEqual(blocks.slice(1).map((b) => b.kind), ["text", "math", "text"], `${tag}: the rest of the shared setup is kept in order`);
        await alt.fill("A block on a ramp");
        assert.equal((await context0(page))[0].alt, "A block on a ramp", `${tag}: description saved on the block`);
        await card.getByAltText("A block on a ramp", { exact: true }).waitFor();
        await targets44(card, `${tag} uploaded`);
        await axeClean(page, `${tag} uploaded`);
        checks += 3;
        // A different picture replaces it in place, never a second one. Remove waits while the upload runs, and the new picture asks for a new description.
        const first = blocks[0].mediaId;
        await card.getByLabel("Card picture file", { exact: true }).setInputFiles(file);
        await card.getByRole("status").filter({ hasText: "Uploading…" }).waitFor();
        assert.ok(await card.getByRole("button", { name: "Remove card picture", exact: true }).isDisabled(), `${tag}: Remove waits for the upload`);
        await page.waitForFunction((was) => window.__draft.content.context[0]?.mediaId !== was, first);
        blocks = await context0(page);
        assert.equal(blocks.filter((b) => b.kind === "image").length, 1, `${tag}: one picture after a replacement`);
        assert.equal(blocks[0].alt, "", `${tag}: the old description is cleared`);
        assert.equal(await alt.inputValue(), "", `${tag}: the description field is empty`);
        assert.ok(await card.getByRole("button", { name: "Remove card picture", exact: true }).isEnabled(), `${tag}: Remove is back after the upload`);
        checks += 5;
        await alt.fill("A second block on a ramp");
        blocks = await context0(page);
        // An upload error is said and leaves the picture as it was.
        failNext = 1;
        await card.getByLabel("Card picture file", { exact: true }).setInputFiles(file);
        await card.getByRole("alert").filter({ hasText: "Daily upload limit reached. Try again tomorrow." }).waitFor();
        assert.deepEqual(await context0(page), blocks, `${tag}: a failed upload changes nothing`);
        await axeClean(page, `${tag} error`);
        checks += 2;
        // Remove goes back to empty and takes the block out.
        await card.getByRole("button", { name: "Remove card picture", exact: true }).click();
        await card.getByRole("button", { name: "Upload a card picture", exact: true }).waitFor();
        assert.deepEqual((await context0(page)).map((b) => b.kind), ["text", "math", "text"], `${tag}: removed`);
        checks++;
        if (pdf) {
          // PDF mode shows the picture only as the card picture. The typed statement keeps its text field and has no picture box.
          const typed = page.locator("details", { has: page.locator(":scope > summary", { hasText: "Optional typed statement" }) });
          assert.equal(await page.getByText("Optional typed statement and setup image", { exact: true }).count(), 0, `${tag}: old disclosure gone`);
          await typed.locator(":scope > summary").click();
          await typed.getByRole("textbox", { name: "Main question (optional)" }).waitFor();
          assert.equal(await page.getByLabel("Image for the main question", { exact: true }).count(), 0, `${tag}: no second picture box`);
          checks += 3;
        }
        await context.close();
      }
    }
  }

  // An existing setup picture already is the card picture. It is shown, replaced in place, and never doubled. In the steps the
  // Question step's picture box and the card picture are the same block.
  for (const pdf of [false, true]) {
    const tag = pdf ? "existing setup picture, PDF mode" : "existing setup picture, steps";
    const { context, page, card } = await open({ width: 1440, theme: "dark", pdf, query: "&blocks=1" });
    const alt = card.getByLabel("Describe the image (required)", { exact: true });
    assert.equal(await alt.inputValue(), "A ramp", `${tag}: shown as the card picture`);
    const before = await context0(page);
    assert.equal(before[1].kind, "image");
    await card.getByLabel("Card picture file", { exact: true }).setInputFiles(file);
    await page.waitForFunction((was) => window.__draft.content.context[1]?.mediaId !== was, before[1].mediaId);
    const after = await context0(page);
    assert.equal(after.filter((b) => b.kind === "image").length, 1, `${tag}: one picture`);
    assert.equal(after[1].kind, "image", `${tag}: kept its place after the text`);
    assert.equal(after[1].alt, "", `${tag}: the old description is cleared for the new picture`);
    assert.equal(await page.evaluate(() => window.__draft.content.context[1].caption), "", `${tag}: and its caption`);
    await alt.fill("A new ramp");
    checks += 5;
    if (!pdf) {
      await goStep(page, "Question");
      assert.equal(await page.locator('section[data-tour="studio-main"]').getByLabel("Describe the image", { exact: true }).inputValue(), "A new ramp", `${tag}: same block as the main question picture`);
      checks++;
    }
    await context.close();
  }

  // Publish in PDF mode with an undescribed card picture opens More options and focuses its description.
  {
    const { context, page, card } = await open({ width: 1440, theme: "dark", pdf: true, query: "&context=1&ready=1" });
    await card.getByLabel("Card picture file", { exact: true }).setInputFiles(file);
    await card.getByLabel("Describe the image (required)", { exact: true }).waitFor();
    await page.locator('[data-simple-field="o:problem"] > summary').click();
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.closest('section[data-tour="studio-card-picture"]') && document.activeElement.tagName === "INPUT");
    assert.ok(await card.getByText("Describe the image so everyone can follow it.", { exact: true }).isVisible(), "PDF publish: the description is asked for");
    checks += 2;
    await context.close();
  }

  assert.deepEqual(errors, [], "no page errors");
  assert.ok(uploads > 0);
  console.log(`PASS Card picture: ${checks} checks. Empty, uploading, uploaded with a description, replaced in place, an upload error and Remove, in the steps and in PDF mode at 375 and 1440 in light and dark with axe and 44px targets, an existing setup picture shown as the card picture and never doubled, and Publish in PDF mode focuses an undescribed card picture.`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
