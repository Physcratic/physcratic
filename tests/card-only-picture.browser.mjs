// The picture for the card only in real Chromium, against the real SimpleEditor with an in-memory draft (tests/simple-options-harness.tsx).
// A fake media route stands in for the private upload, so there is no database and no storage. In the steps (Details, More options)
// and in PDF mode, at 375 and 1440 in light and dark: the default (first picture, or none), upload, a required description,
// replace, an upload error, Remove back to the default, the picture never in the statement, axe, 44px targets and no sideways scroll.
// Run: node --import tsx tests/card-only-picture.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { barStatus, goStep, studioBar } from "./studio-steps.helpers.mjs";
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
const temp = await mkdtemp(join(tmpdir(), "physcratic-card-only-picture-"));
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
    res.end(`<!doctype html><html lang="en" class="${theme}"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Picture for the card only test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/bundle.js"></script></body></html>`);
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
    const card = page.locator('section[data-tour="studio-card-only-picture"]').locator("visible=true");
    await card.waitFor();
    return { context, page, card };
  }
  const cardImage = (page) => page.evaluate(() => window.__draft.content.cardImage ?? null);
  const draftParts = (page) => page.evaluate(() => {
    const d = window.__draft.content;
    return { blocks: JSON.stringify([d.context, d.sections]), attachments: d.attachments.map((a) => a.id) };
  });
  /** Every picture on the page that shows this file, and whether it is inside the picture for the card only. */
  const shownWith = (page, mediaId) => page.evaluate((id) => [...document.querySelectorAll("img")].filter((img) => img.getAttribute("src")?.includes(id) && img.getClientRects().length > 0)
    .map((img) => Boolean(img.closest('section[data-tour="studio-card-only-picture"]'))), mediaId);
  const file = { name: "card.png", mimeType: "image/png", buffer: png };
  async function axeClean(page, tag) {
    const violations = (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    assert.deepEqual(violations, [], `${tag}: axe`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no sideways scroll`);
    checks += 2;
  }
  async function targets44(card, tag) {
    for (const box of await card.getByRole("button").evaluateAll((els) => els.map((el) => el.getBoundingClientRect())))
      assert.ok(box.height >= 44 && box.width >= 44, `${tag}: a button is ${box.width} by ${box.height}`);
    const input = card.getByRole("textbox");
    if (await input.count()) assert.equal(await input.evaluate((el) => getComputedStyle(el).fontSize), "16px", `${tag}: the description input is 16px`);
    checks++;
  }

  for (const width of [375, 1440]) {
    for (const theme of ["light", "dark"]) {
      for (const pdf of [false, true]) {
        const tag = `${width} ${theme} ${pdf ? "PDF mode" : "steps"}`;
        // &blocks=1 has a described picture in the shared setup, so the card shows the first picture by default.
        const { context, page, card } = await open({ width, theme, pdf, query: "&blocks=1" });
        const before = await draftParts(page);
        await card.getByRole("heading", { name: "Picture for the card only", exact: true }).waitFor();
        assert.ok(await card.getByText("Your card shows the first picture of the problem.", { exact: true }).isVisible(), `${tag}: says the default`);
        assert.ok(await card.getByText("PNG, JPEG or WebP, at most 3 MB.", { exact: true }).isVisible(), `${tag}: limits`);
        assert.equal(await card.getByRole("textbox").count(), 0, `${tag}: no description before a picture`);
        assert.ok(await page.getByText("Shown on your problem card and at the top of the problem.", { exact: false }).first().isVisible(), `${tag}: Card picture help unchanged`);
        await targets44(card, `${tag} empty`);
        await axeClean(page, `${tag} empty`);
        checks += 4;

        // Upload: it is the card picture, and nothing in the statement changes.
        await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
        await card.getByRole("status").filter({ hasText: "Uploading…" }).waitFor();
        const alt = card.getByLabel("Describe the card picture (required)", { exact: true });
        await alt.waitFor();
        const first = await cardImage(page);
        assert.deepEqual(first && { alt: first.alt }, { alt: "" }, `${tag}: set with an empty description`);
        let now = await draftParts(page);
        assert.equal(now.blocks, before.blocks, `${tag}: no statement block added or changed`);
        assert.deepEqual(now.attachments, [...before.attachments, first.mediaId], `${tag}: one public statement-image reference added`);
        assert.ok(await page.getByText("Shown at the top of the problem. Your card shows the picture for the card only instead.", { exact: true }).isVisible(), `${tag}: Card picture help says the card uses this one`);
        assert.deepEqual(await shownWith(page, first.mediaId), [true], `${tag}: shown only in its own section`);
        await alt.fill("A cart on a hill");
        assert.equal((await cardImage(page)).alt, "A cart on a hill", `${tag}: description saved`);
        await card.getByAltText("A cart on a hill", { exact: true }).waitFor();
        await targets44(card, `${tag} uploaded`);
        await axeClean(page, `${tag} uploaded`);
        checks += 6;

        // Replace: a new file, the old description cleared, and Remove waits for the upload.
        await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
        await card.getByRole("status").filter({ hasText: "Uploading…" }).waitFor();
        assert.ok(await card.getByRole("button", { name: "Remove picture for the card only", exact: true }).isDisabled(), `${tag}: Remove waits for the upload`);
        await page.waitForFunction((was) => window.__draft.content.cardImage?.mediaId !== was, first.mediaId);
        const second = await cardImage(page);
        assert.equal(second.alt, "", `${tag}: the old description is cleared`);
        assert.equal(await alt.inputValue(), "", `${tag}: the description field is empty`);
        now = await draftParts(page);
        assert.deepEqual(now.attachments, [...before.attachments, second.mediaId], `${tag}: the old reference is gone`);
        assert.ok(await card.getByRole("button", { name: "Remove picture for the card only", exact: true }).isEnabled(), `${tag}: Remove is back`);
        checks += 5;
        await alt.fill("A second cart");

        // In the steps the statement is on Question. The picture for the card only is not there.
        if (!pdf) {
          await goStep(page, "Question");
          assert.deepEqual(await shownWith(page, second.mediaId), [], `${tag}: not in the Question step`);
          assert.equal(await page.getByAltText("A second cart", { exact: true }).locator("visible=true").count(), 0, `${tag}: no picture with its description`);
          await goStep(page, "Details");
          checks += 2;
        } else {
          assert.deepEqual(await shownWith(page, second.mediaId), [true], `${tag}: only in its own section in PDF mode`);
          checks++;
        }

        // An upload error is said in words and changes nothing.
        const kept = await cardImage(page);
        failNext = 1;
        await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
        await card.getByRole("alert").filter({ hasText: "Daily upload limit reached. Try again tomorrow." }).waitFor();
        assert.deepEqual(await cardImage(page), kept, `${tag}: a failed upload changes nothing`);
        await axeClean(page, `${tag} error`);
        checks++;

        // Remove: back to the default, and the document is as it was.
        await card.getByRole("button", { name: "Remove picture for the card only", exact: true }).click();
        await card.getByRole("button", { name: "Upload a picture for the card only", exact: true }).waitFor();
        await card.getByRole("status").filter({ hasText: "Removed. Your card shows the first picture of the problem again." }).waitFor();
        assert.equal(await cardImage(page), null, `${tag}: removed`);
        assert.deepEqual(await draftParts(page), before, `${tag}: the draft is exactly as before`);
        assert.ok(await page.getByText("Shown on your problem card and at the top of the problem.", { exact: false }).first().isVisible(), `${tag}: Card picture help back`);
        await axeClean(page, `${tag} removed`);
        checks += 4;
        await context.close();
      }
    }
  }

  // A problem with no picture says the card has none, and Remove says the card has no picture again.
  {
    const { context, page, card } = await open({ width: 375, theme: "light", pdf: false, query: "&context=1" });
    assert.ok(await card.getByText("Your card has no picture yet.", { exact: true }).isVisible(), "no picture: says so");
    await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
    await card.getByLabel("Describe the card picture (required)", { exact: true }).waitFor();
    await card.getByRole("button", { name: "Remove picture for the card only", exact: true }).click();
    await card.getByRole("status").filter({ hasText: "Removed. Your card has no picture." }).waitFor();
    checks += 2;
    await context.close();
  }

  // The Removed line and an old upload error never outlive a change of the card picture made elsewhere. `__replace` puts a
  // whole draft in place the way a reload of the server copy, a restored local copy or a resolved conflict does.
  for (const width of [375, 1440]) {
    const tag = `stale messages at ${width}`;
    const { context, page, card } = await open({ width, theme: "dark", pdf: false, query: "&blocks=1" });
    const status = card.locator("p[role=status], p[role=alert]").last();
    const replaceCard = (cardImage) => page.evaluate((next) => {
      const d = structuredClone(window.__draft);
      if (next) {
        d.content.cardImage = next;
        d.content.attachments = [...d.content.attachments.filter((a) => a.id !== next.mediaId), { id: next.mediaId, purpose: "statement-image" }];
      } else {
        delete d.content.cardImage;
        d.content.attachments = d.content.attachments.filter((a) => a.id !== window.__draft.content.cardImage?.mediaId);
      }
      window.__replace(d);
    }, cardImage);
    await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
    await card.getByLabel("Describe the card picture (required)", { exact: true }).waitFor();
    await card.getByRole("button", { name: "Remove picture for the card only", exact: true }).click();
    await card.getByRole("status").filter({ hasText: "Removed." }).waitFor();
    // A reloaded copy that has a card picture: the line goes.
    const loaded = { mediaId: crypto.randomUUID(), alt: "From the server" };
    await replaceCard(loaded);
    await card.getByLabel("Describe the card picture (required)", { exact: true }).waitFor();
    assert.equal(await card.getByText(/^Removed\./).count(), 0, `${tag}: the Removed line goes when a reload sets a picture`);
    // And when that copy is replaced by one without a picture, the old line does not come back.
    await replaceCard(null);
    await card.getByRole("button", { name: "Upload a picture for the card only", exact: true }).waitFor();
    assert.equal(await card.getByText(/^Removed\./).count(), 0, `${tag}: it does not come back`);
    assert.equal((await status.innerText()).trim(), "", `${tag}: the line is empty`);
    // An upload error: a later reload that changes the card picture takes it away too.
    failNext = 1;
    await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
    await card.getByRole("alert").filter({ hasText: "Daily upload limit reached. Try again tomorrow." }).waitFor();
    await replaceCard(loaded);
    await card.getByLabel("Describe the card picture (required)", { exact: true }).waitFor();
    assert.equal(await card.getByRole("alert").count(), 0, `${tag}: the old upload error goes when a reload sets a picture`);
    // A real upload still clears it and replaces the picture.
    await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
    await page.waitForFunction((was) => window.__draft.content.cardImage?.mediaId && window.__draft.content.cardImage.mediaId !== was, loaded.mediaId);
    assert.equal(await card.getByText(/^Removed\./).count(), 0, `${tag}: nothing stale after an upload`);
    await axeClean(page, tag);
    checks += 5;
    await context.close();
  }

  // Publish with an undescribed picture for the card only opens More options again and asks for the description, in words.
  for (const pdf of [false, true]) {
    const tag = pdf ? "publish, PDF mode" : "publish, steps";
    const { context, page, card } = await open({ width: 1440, theme: "dark", pdf, query: "&context=1&ready=1" });
    await card.getByLabel("Picture for the card only, file", { exact: true }).setInputFiles(file);
    const alt = card.getByLabel("Describe the card picture (required)", { exact: true });
    await alt.waitFor();
    await page.locator('[data-simple-field="o:problem"] > summary').locator("visible=true").click();
    if (pdf) await page.getByRole("button", { name: "Publish", exact: true }).click();
    else {
      // In the steps Publish waits until nothing is left, and the bar lists what is. Its item opens Details and More options.
      await goStep(page, "Review");
      const toggle = studioBar(page).getByRole("button", { name: await barStatus(page), exact: true });
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      await studioBar(page).getByRole("listitem").getByRole("button").filter({ hasText: "Details: Describe the card picture so everyone can follow it." }).click();
    }
    const message = card.getByText("Describe the card picture so everyone can follow it.", { exact: true });
    await message.waitFor();
    await page.waitForFunction(() => document.activeElement?.closest('section[data-tour="studio-card-only-picture"]') && document.activeElement.tagName === "INPUT" && document.activeElement.type !== "file");
    assert.ok(await page.locator('[data-simple-field="o:problem"]').locator("visible=true").evaluate((el) => el.open), `${tag}: More options opened again`);
    assert.ok(await message.isVisible(), `${tag}: the description is asked for`);
    assert.equal(await alt.getAttribute("aria-invalid"), "true", `${tag}: the field is marked invalid`);
    assert.ok((await alt.getAttribute("aria-describedby"))?.length, `${tag}: the message is tied to the field`);
    assert.equal(await page.evaluate(() => window.__published ?? 0), 0, `${tag}: nothing was published`);
    await alt.fill("A cart");
    await message.waitFor({ state: "detached" });
    checks += 7;
    await context.close();
  }

  assert.deepEqual(errors, [], "no page errors");
  assert.ok(uploads > 0);
  console.log(`PASS Picture for the card only: ${checks} checks. Default first picture or none, upload, a required description, replace, an upload error, Remove back to the default with the draft as before, never in the Question step, in the steps and in PDF mode at 375 and 1440 in light and dark with axe, 16px input and 44px targets, and Publish asks for the description.`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
