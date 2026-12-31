// Drag and drop, keyboard moves and equation copy in the Problem Studio block order list, in real Chromium against the real
// BlockOrder and RichMathText (tests/block-drag-harness.tsx, no API, no database). A mouse drag by the handle and a press and hold
// on a block, a drop between two lines that splits the text, an equation dragged out of a line, Escape and a drop away from the
// list cancelling, a finger holding a block then moving it while a quick swipe only scrolls, Move up and Move down from the
// keyboard with the new position announced, Ctrl+C and Ctrl+V on equations into another problem's text box and back, the Copy
// button in the equation panel, and Delete with its confirm. Contrast of every new part in all seven colour themes, light and
// dark, and 44px targets with no sideways scroll at 375. BLOCK_DRAG_SHOTS=dir saves screenshots of a drag in Christmas dark at
// 375 and 1280.
// Run: node --import tsx tests/block-drag.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, normalize } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-block-drag-"));
const katexDir = join(process.cwd(), "node_modules/katex/dist");
const shots = process.env.BLOCK_DRAG_SHOTS;

const COLOURS = ["ink", "paper", "sky", "dusk", "ocean", "sand", "christmas"];
const START = ["A cart rolls down a \uE000ramp\uE001 with $a = g\\sin\\theta$ here.\nConcepts and results used in this problem\nEnergy is conserved.", "<A cart on a ramp>", "[v^2 = 2gh]"];

let browser, server;
try {
  await build({
    entryPoints: ["tests/block-drag-harness.tsx"], bundle: true, platform: "browser", jsx: "automatic", outfile: join(temp, "app.js"),
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  // The real SimpleEditor with an in-memory draft, from tests/simple-options-harness.tsx.
  await build({
    entryPoints: ["tests/simple-options-harness.tsx"], bundle: true, platform: "browser", jsx: "automatic", outfile: join(temp, "editor.js"),
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/app.js" || url.pathname === "/editor.js" || url.pathname === "/style.css") {
      res.setHeader("Content-Type", url.pathname.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, url.pathname.slice(1))));
    }
    if (url.pathname.startsWith("/katex/")) {
      const file = normalize(join(katexDir, url.pathname.slice("/katex/".length)));
      if (!file.startsWith(katexDir)) { res.writeHead(404); return res.end(); }
      res.setHeader("Content-Type", file.endsWith(".css") ? "text/css" : file.endsWith(".woff2") ? "font/woff2" : "application/octet-stream");
      try { return res.end(await readFile(file)); } catch { res.writeHead(404); return res.end(); }
    }
    if (url.pathname.startsWith("/api/")) { res.writeHead(404); return res.end("{}"); }
    const scheme = url.searchParams.get("scheme") === "light" ? "" : "dark";
    const colour = url.searchParams.get("colour") || "christmas";
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en" class="${scheme}" data-colour="${colour}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Block order test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/katex/katex.min.css"><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/${url.pathname === "/editor" ? "editor" : "app"}.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  const errors = [];
  let checks = 0;
  const ok = (value, message) => { assert.ok(value, message); checks++; };
  const same = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
  if (shots) await mkdir(shots, { recursive: true });

  const words = (page) => page.evaluate(() => window.__blocks.map((b) => (b.kind === "text" ? b.spans.map((s) => (s.kind === "text" ? s.text : `$${s.latex}$`)).join("") : b.kind === "image" ? `<${b.alt}>` : `[${b.latex}]`)));
  const status = (page) => page.locator("[data-block-order] [role=status]").textContent();
  const row = (page, n) => page.locator("[data-block-order] ol > li").nth(n);
  const handle = (page, n) => row(page, n).locator("button[aria-label^='Actions for']").first();
  const centre = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  /** The height between two lines of the first text, where a drop splits it. */
  const between = async (page, n, line) => {
    const a = await row(page, n).locator(`[data-line="${line}"]`).boundingBox();
    const b = await row(page, n).locator("[data-line]").nth(1 + (await row(page, n).locator("[data-line]").evaluateAll((els, k) => els.findIndex((e) => e.dataset.line === String(k)), line))).boundingBox();
    return (a.y + a.height + b.y) / 2;
  };
  const reset = async (page) => { const round = await page.evaluate(() => window.__reset()); await page.locator(`main[data-round="${round}"] [data-block-order] ol > li`).first().waitFor(); };

  async function open(width, extra = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, ...extra });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${origin}/?colour=christmas&scheme=dark`);
    await page.locator("[data-block-order]").waitFor();
    return { context, page };
  }

  for (const width of [375, 1280]) {
    const { context, page } = await open(width);
    const where = `${width}`;
    same(await words(page), START, `${where}: starts as stored`);
    // One handle per block, and no Move up, Move down or Split until a handle is opened.
    same(await page.locator("[data-block-order] button[aria-label^='Actions for']").count(), 3, `${where}: one handle per block`);
    same(await page.locator("[data-block-order] [data-act]").count(), 0, `${where}: no action buttons shown until asked`);
    same(await page.getByRole("button", { name: /^Split/ }).count(), 0, `${where}: no Split button`);

    // 1. Mouse drag by the picture's handle to between the first two lines of the text: the chip follows, a line shows, the text splits.
    const pic = await centre(handle(page, 1));
    const gap = await between(page, 0, 0);
    await page.mouse.move(pic.x, pic.y);
    await page.mouse.down();
    await page.mouse.move(pic.x + 20, gap + 30, { steps: 6 });
    await page.mouse.move(pic.x + 24, gap, { steps: 6 });
    ok(await page.locator("[data-drag-chip]").isVisible(), `${where}: the block becomes a chip that follows the pointer`);
    same((await page.locator("[data-drag-chip]").textContent()).trim(), "Image, A cart on a ramp", `${where}: the chip names the block`);
    const chip = await page.locator("[data-drag-chip]").boundingBox();
    ok(chip.width < 260 && chip.height < 60, `${where}: the chip is small (${Math.round(chip.width)}x${Math.round(chip.height)})`);
    ok(await page.locator("[data-drop-line]").isVisible(), `${where}: a line shows where it lands`);
    const line = await page.locator("[data-drop-line]").boundingBox();
    ok(Math.abs(line.y + line.height / 2 - gap) < 6, `${where}: the line is between the two lines of text`);
    ok((await row(page, 1).getAttribute("class")).includes("opacity-50"), `${where}: the block's place is marked while it is lifted`);
    if (shots) {
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(shots, `drag-christmas-dark-${width}.png`) });
    }
    await page.mouse.up();
    same(await words(page), [
      "A cart rolls down a \uE000ramp\uE001 with $a = g\\sin\\theta$ here.",
      "<A cart on a ramp>",
      "Concepts and results used in this problem\nEnergy is conserved.",
      "[v^2 = 2gh]",
    ], `${where}: a drop between two lines splits the text and puts the picture there`);
    same(await page.locator("[data-drag-chip], [data-drop-line]").count(), 0, `${where}: the chip and line are gone`);
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent);
    same(await status(page), "Image moved to position 2 of 4, before Text, Concepts and results used in this problem Energ…", `${where}: the move is announced`);
    if (shots) await page.screenshot({ path: join(shots, `dropped-christmas-dark-${width}.png`) });
    // The student preview follows.
    const preview = await page.locator('[data-view="preview"]').innerText();
    ok(preview.indexOf("here.") < preview.indexOf("Concepts and results"), `${where}: the preview shows the new order`);

    // 2. Press and hold the equation block itself: it lifts before moving, and drops above everything.
    await reset(page);
    const eq = await centre(row(page, 2));
    await page.mouse.move(eq.x, eq.y);
    await page.mouse.down();
    await page.waitForTimeout(450);
    ok(await page.locator("[data-drag-chip]").isVisible(), `${where}: holding a block lifts it`);
    const top = (await row(page, 0).boundingBox()).y;
    await page.mouse.move(eq.x, top - 4, { steps: 10 });
    await page.mouse.up();
    same(await words(page), [START[2], START[0], START[1]], `${where}: the equation drops above the question`);

    // 3. Escape cancels.
    await reset(page);
    const p2 = await centre(handle(page, 1));
    await page.mouse.move(p2.x, p2.y);
    await page.mouse.down();
    await page.mouse.move(p2.x, top + 2, { steps: 8 });
    await page.keyboard.press("Escape");
    same(await page.locator("[data-drag-chip]").count(), 0, `${where}: Escape drops the chip`);
    await page.mouse.up();
    same(await words(page), START, `${where}: Escape cancels the move`);
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent === "Move cancelled.");
    checks++;

    // 4. Letting go away from the list cancels.
    await page.mouse.move(p2.x, p2.y);
    await page.mouse.down();
    await page.mouse.move(p2.x, p2.y + 60, { steps: 4 });
    const far = (await page.locator('[data-editor="other"]').boundingBox()).y + 60;
    await page.mouse.move(p2.x, far, { steps: 8 });
    same(await page.locator("[data-drop-line]").count(), 0, `${where}: no line away from the list`);
    await page.mouse.up();
    same(await words(page), START, `${where}: a drop away from the list cancels`);

    // 5. An equation inside a line drags out to the end, as its own block.
    const inline = row(page, 0).getByRole("button", { name: /^Equation a equals/ });
    const from = await centre(inline);
    const bottom = await row(page, 2).boundingBox();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y + 40, { steps: 5 });
    same((await page.locator("[data-drag-chip]").textContent()).trim(), "Equation, a = g\\sin\\theta", `${where}: the chip is the equation`);
    await page.mouse.move(from.x, bottom.y + bottom.height + 2, { steps: 10 });
    await page.mouse.up();
    same(await words(page), [
      "A cart rolls down a \uE000ramp\uE001 with  here.\nConcepts and results used in this problem\nEnergy is conserved.",
      "<A cart on a ramp>",
      "[v^2 = 2gh]",
      "[a = g\\sin\\theta]",
    ], `${where}: the equation comes out of the text and lands at the end`);

    // 6. Sizes: every handle and equation is a 44px target, and nothing scrolls sideways, with a menu open.
    await reset(page);
    await row(page, 0).getByRole("button", { name: /^Equation a equals/ }).click();
    await page.getByRole("group", { name: /^Actions for Equation/ }).waitFor();
    const sizes = await page.locator("[data-block-order] button").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), e.getAttribute("aria-label") || e.textContent.trim()]; }));
    for (const [w, h, name] of sizes) ok(w >= 44 && h >= 44, `${where}: ${name} is at least 44px (${w}x${h})`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${where}: no sideways scroll`);
    if (shots) await page.screenshot({ path: join(shots, `equation-menu-christmas-dark-${width}.png`) });
    await context.close();
  }

  // 7. Touch: a finger that holds a block still lifts it and moves it. A quick swipe only scrolls.
  {
    const { context, page } = await open(375, { hasTouch: true, isMobile: true });
    const cdp = await context.newCDPSession(page);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    const pic = await centre(row(page, 1).locator("span.break-words"));
    const gap = await between(page, 0, 1);
    await touch("touchStart", pic.x, pic.y);
    await page.waitForTimeout(500);
    ok(await page.locator("[data-drag-chip]").isVisible(), "touch: holding a block lifts it");
    for (let i = 1; i <= 10; i++) await touch("touchMove", pic.x, pic.y + ((gap - pic.y) * i) / 10);
    ok(await page.locator("[data-drop-line]").isVisible(), "touch: a line shows under the finger");
    await touch("touchEnd");
    same(await words(page), [
      "A cart rolls down a \uE000ramp\uE001 with $a = g\\sin\\theta$ here.\nConcepts and results used in this problem",
      "<A cart on a ramp>",
      "Energy is conserved.",
      "[v^2 = 2gh]",
    ], "touch: the picture goes between the last two lines");
    await reset(page);
    const eq = await centre(row(page, 2));
    await touch("touchStart", eq.x, eq.y);
    for (let i = 1; i <= 6; i++) await touch("touchMove", eq.x, eq.y - i * 25);
    await touch("touchEnd");
    same(await page.locator("[data-drag-chip]").count(), 0, "touch: a quick swipe lifts nothing");
    same(await words(page), START, "touch: a quick swipe moves nothing");
    await context.close();
  }

  // 8. Keyboard: a handle opens its menu on focus, Move up steps through the lines of the text, each move is announced and the focus
  // stays with the block. Alt+arrows move too, and Escape closes the menu.
  {
    const { context, page } = await open(1280);
    await page.locator("h1").click();
    await page.keyboard.press("Tab");
    ok(/^Actions for Text, A cart rolls down a ramp with .*, position 1 of 3$/.test(await page.evaluate(() => document.activeElement.getAttribute("aria-label"))), "keyboard: Tab reaches the first handle");
    await page.getByRole("group", { name: /^Actions for Text/ }).waitFor({ timeout: 2000 });
    ok(await page.getByRole("group", { name: /^Actions for Text/ }).isVisible(), "keyboard: the menu opens on focus");
    same(await page.getByRole("group", { name: /^Actions for Text/ }).getByRole("button").allInnerTexts(), ["Move up", "Move down", "Copy", "Delete"], "keyboard: the menu has four actions");
    ok(await page.getByRole("button", { name: "Move up" }).isDisabled(), "keyboard: the first block cannot move up");
    await page.keyboard.press("Tab");
    same(await page.evaluate(() => document.activeElement.textContent), "Move down", "keyboard: Tab goes into the menu");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Escape");
    ok(!(await page.getByRole("group", { name: /^Actions for Text/ }).isVisible()), "keyboard: Escape closes the menu");
    // Escape puts the focus back on the handle in the next animation frame. Moving on before that frame lets it take the focus back
    // from the picture's handle below and close its menu. Frame callbacks run in the order asked for, so this one runs after it.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())));
    same(await page.evaluate(() => document.activeElement.getAttribute("aria-label")?.startsWith("Actions for Text")), true, "keyboard: and leaves the focus on the handle");

    await handle(page, 1).focus();
    const menu = page.getByRole("group", { name: "Actions for Image, A cart on a ramp" });
    await menu.waitFor({ timeout: 2000 });
    ok(await menu.isVisible(), "keyboard: the picture's menu opens on focus");
    same(await menu.getByRole("button").allInnerTexts(), ["Move up", "Move down", "Delete"], "keyboard: a picture has no Copy");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    same(await words(page), [
      "A cart rolls down a \uE000ramp\uE001 with $a = g\\sin\\theta$ here.\nConcepts and results used in this problem",
      "<A cart on a ramp>",
      "Energy is conserved.",
      "[v^2 = 2gh]",
    ], "keyboard: Move up puts the picture between the last two lines");
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent?.startsWith("Image moved"));
    same(await status(page), "Image moved to position 2 of 4, before Text, Energy is conserved.", "keyboard: the new position is announced");
    same(await page.evaluate(() => [document.activeElement.textContent, document.activeElement.closest("[data-menu-for]")?.querySelector("button")?.getAttribute("aria-label")]), ["Move up", "Actions for Image, A cart on a ramp, position 2 of 4"], "keyboard: the focus stays on Move up of the moved picture");
    await page.keyboard.press("Enter");
    same(await words(page), [
      "A cart rolls down a \uE000ramp\uE001 with $a = g\\sin\\theta$ here.",
      "<A cart on a ramp>",
      "Concepts and results used in this problem",
      "Energy is conserved.",
      "[v^2 = 2gh]",
    ], "keyboard: and again between the first two lines");
    await page.keyboard.press("Alt+ArrowDown");
    same((await words(page))[2], "<A cart on a ramp>", "keyboard: Alt+ArrowDown moves it down one place");
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent?.includes("position 3 of 5"));
    checks++;

    // An equation in a line moves out by keyboard too.
    await reset(page);
    await page.keyboard.press("Shift");
    await row(page, 0).getByRole("button", { name: /^Equation a equals/ }).focus();
    await page.getByRole("group", { name: /^Actions for Equation a equals/ }).waitFor({ timeout: 2000 });
    ok(await page.getByRole("group", { name: /^Actions for Equation a equals/ }).isVisible(), "keyboard: an equation in a line opens its menu on focus");
    await page.getByRole("group", { name: /^Actions for Equation a equals/ }).getByRole("button", { name: "Move down" }).click();
    same(await words(page), [
      "A cart rolls down a \uE000ramp\uE001 with  here.",
      "[a = g\\sin\\theta]",
      "Concepts and results used in this problem\nEnergy is conserved.",
      "<A cart on a ramp>",
      "[v^2 = 2gh]",
    ], "keyboard: Move down takes the equation out below its line");
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent?.startsWith("Equation moved"));
    same(await status(page), "Equation moved to position 2 of 5, before Text, Concepts and results used in this problem Energ…", "keyboard: announced");

    // 9. Copy and paste. Ctrl+C on an equation in the list, Ctrl+V into another problem's text box keeps the LaTeX.
    await reset(page);
    await page.keyboard.press("Shift");
    await row(page, 0).getByRole("button", { name: /^Equation a equals/ }).focus();
    await page.keyboard.press("Control+c");
    same(await page.evaluate(() => navigator.clipboard.readText()), "$a = g\\sin\\theta$", "copy: Ctrl+C on an equation in the list copies its LaTeX");
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent?.startsWith("Equation copied"));
    checks++;
    const other = page.locator('[data-editor="other"] [role=textbox]');
    await other.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Control+v");
    await other.blur();
    same(await page.evaluate(() => window.__other), [{ kind: "text", text: "Another problem: " }, { kind: "math", latex: "a = g\\sin\\theta" }], "copy: Ctrl+V in another problem's text box makes the same equation");
    // The Copy item in the menu copies an equation block.
    await handle(page, 2).click();
    await page.getByRole("group", { name: /^Actions for Equation, v\^2/ }).getByRole("button", { name: "Copy" }).click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()) === "$v^2 = 2gh$");
    checks++;
    // Back the other way: Ctrl+C on the equation in the text box, Ctrl+V on a handle in the list adds it after that block.
    await page.keyboard.press("Shift");
    await page.locator('[data-editor="other"] [data-math-id]').focus();
    await page.keyboard.press("Control+c");
    same(await page.evaluate(() => navigator.clipboard.readText()), "$a = g\\sin\\theta$", "copy: Ctrl+C on an equation in a text box copies its LaTeX");
    await handle(page, 1).focus();
    await page.keyboard.press("Control+v");
    same(await words(page), [START[0], START[1], "[a = g\\sin\\theta]", START[2]], "paste: Ctrl+V on a block adds the equation after it");
    await page.waitForFunction(() => document.querySelector("[data-block-order] [role=status]")?.textContent?.startsWith("Pasted equation, now position 3 of 4"));
    checks++;
    // The equation panel has a Copy equation button.
    await page.locator('[data-editor="other"] [data-math-id]').click();
    await page.getByRole("button", { name: "Copy equation" }).click();
    same(await page.evaluate(() => navigator.clipboard.readText()), "$a = g\\sin\\theta$", "copy: Copy equation in the equation panel");
    await page.getByRole("button", { name: "Done" }).click();
    // A selection with an equation in it copies as text with the equation between dollar signs.
    await other.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+c");
    same(await page.evaluate(() => navigator.clipboard.readText()), "Another problem: $a = g\\sin\\theta$", "copy: a selection keeps its equations");

    // 10. Delete asks first when the block has content, then removes it and the focus goes to the next block.
    await handle(page, 2).click();
    await page.getByRole("group", { name: /^Actions for Equation, a = g/ }).getByRole("button", { name: "Delete" }).click();
    await page.getByRole("alertdialog").waitFor();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    same(await words(page), START, "delete: the pasted equation is gone after the confirm");
    await context.close();
  }

  // 11. The real SimpleEditor: a drag in part a's order list changes the draft it saves, and the saved draft still parses.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${origin}/editor?state=draft&blocks=1&colour=christmas&scheme=dark`);
    const order = page.locator("section[data-block-order]").filter({ has: page.getByRole("heading", { name: "Order of part a" }) });
    await order.waitFor();
    const part = () => page.evaluate(() => window.__draft.content.sections[0].parts[0].blocks.map((b) => (b.kind === "text" ? b.spans.map((s) => s.text ?? s.latex).join("") : b.kind === "image" ? `<${b.alt}>` : `[${b.latex}]`)));
    same(await part(), ["Question a", "<Diagram a>", "[x=1]", "Extra a", "<Extra picture a>"], "editor: part a as stored");
    const rows = order.locator("ol > li");
    same(await rows.count(), 5, "editor: one row per block");
    await order.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const from = await centre(rows.nth(4).locator("button[aria-label^='Actions for']"));
    const to = await rows.nth(2).boundingBox();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, to.y + 10, { steps: 6 });
    await page.mouse.move(from.x + 10, to.y - 4, { steps: 6 });
    await page.mouse.up();
    same(await part(), ["Question a", "<Diagram a>", "<Extra picture a>", "[x=1]", "Extra a"], "editor: the second picture drops between the first picture and the equation");
    ok(await page.evaluate(() => Boolean(window.__saved())), "editor: the draft still saves through the strict schema");
    // A text dragged above the question text would become the question, so no line shows there and nothing moves.
    await order.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const extra = await centre(rows.nth(4).locator("button[aria-label^='Actions for']"));
    const first = await rows.nth(0).boundingBox();
    await page.mouse.move(extra.x, extra.y);
    await page.mouse.down();
    await page.mouse.move(extra.x + 10, first.y - 2, { steps: 10 });
    same(await page.locator("[data-drop-line]").count(), 0, "editor: no line where a move is refused");
    await page.mouse.up();
    same((await part())[0], "Question a", "editor: the question text stays first");
    await context.close();
  }

  // 12. Contrast: the hint, block text, handles, menu buttons, equations, the chip and the line, in all seven themes light and dark.
  {
    const context = await browser.newContext({ viewport: { width: 375, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    let lowest = Infinity;
    let lowestLine = Infinity;
    for (const colour of COLOURS) {
      for (const scheme of ["light", "dark"]) {
        await page.goto(`${origin}/?colour=${colour}&scheme=${scheme}`);
        await page.locator("[data-block-order]").waitFor();
        await handle(page, 2).click();
        const pic = await centre(handle(page, 1));
        await page.mouse.move(pic.x, pic.y);
        await page.mouse.down();
        await page.mouse.move(pic.x + 30, (await row(page, 0).boundingBox()).y + 2, { steps: 6 });
        await page.locator("[data-drop-line]").waitFor();
        const found = await page.evaluate(() => {
          const parse = (v) => { const m = v.match(/[\d.]+/g); return m ? { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] } : { r: 0, g: 0, b: 0, a: 0 }; };
          const over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
          const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
          const backdrop = (el) => { const chain = []; for (let n = el; n; n = n.parentElement) chain.push(n); let base = { r: 255, g: 255, b: 255, a: 1 }; for (const n of chain.reverse()) { const bg = parse(getComputedStyle(n).backgroundColor); if (bg.a > 0) base = over(bg, base); } return base; };
          const out = [];
          const roots = [...document.querySelectorAll("[data-block-order], [data-drag-chip]")];
          for (const root of roots) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const el = node.parentElement;
              if (!node.data.trim() || el.closest(".sr-only") || el.closest("button:disabled")) continue;
              const style = getComputedStyle(el);
              const fg = over(parse(style.color), backdrop(el));
              out.push({ text: node.data.trim().slice(0, 30), ratio: ratio(fg, backdrop(el)) });
            }
            for (const icon of root.querySelectorAll("button:not(:disabled) svg")) {
              out.push({ text: `icon in ${icon.closest("button").getAttribute("aria-label") || icon.closest("button").textContent.trim()}`.slice(0, 40), ratio: ratio(over(parse(getComputedStyle(icon).color), backdrop(icon.parentElement)), backdrop(icon.parentElement)), large: true });
            }
          }
          const line = document.querySelector("[data-drop-line]");
          const lineRatio = ratio(parse(getComputedStyle(line).backgroundColor), backdrop(line.parentElement));
          return { out, lineRatio };
        });
        await page.mouse.up();
        for (const { text, ratio, large } of found.out) {
          ok(ratio >= (large ? 3 : 4.5), `contrast ${colour} ${scheme}: "${text}" is ${ratio.toFixed(2)}:1`);
          if (!large) lowest = Math.min(lowest, ratio);
        }
        ok(found.lineRatio >= 3, `contrast ${colour} ${scheme}: the drop line is ${found.lineRatio.toFixed(2)}:1 on the page`);
        lowestLine = Math.min(lowestLine, found.lineRatio);
      }
    }
    console.log(`lowest text ${lowest.toFixed(2)}:1, lowest drop line ${lowestLine.toFixed(2)}:1`);
    await context.close();
  }

  same(errors, [], "no page errors");
  console.log(`block drag: ${checks} checks passed`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
