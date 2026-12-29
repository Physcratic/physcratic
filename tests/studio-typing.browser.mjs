// Typing shortcuts in Studio, in real Chromium against the real SimpleEditor with an in-memory draft (no API, no database).
// 8a: $ in a text field ends the text and opens an equation after it, Escape or the right arrow at its end goes on into the
// text, Backspace in the new empty equation puts a real $ back. 8b: Backspace right after a conversion in the equation field
// turns it back into the letters typed, and that spot does not convert again. At 375 and 1440 in light and dark, with axe and
// the keyboard only, and with the maths field loading late. Brackets: an opening bracket puts its closing one in with the caret
// between, the closing one steps over it, Backspace between an empty pair takes both out, in the maths field and in its plain box
// while it loads. Space inside brackets keeps the caret inside them and still leaves a power. After ^ or _ everything typed
// stays in the exponent or subscript until the right arrow, like Desmos. Closing an equation puts the cursor
// back where it was before it opened, by mouse and by keyboard. The empty slot is the theme's text colour at low opacity, 3:1 on
// the field, selected or not, in all seven colour themes, light and dark.
// Each rule is also checked against a build with that rule broken, and must fail there.
// Run: node --import tsx tests/studio-typing.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
import { goStep } from "./studio-steps.helpers.mjs";
import axeSettle from "./axe-settle.cjs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { default: AxeBuilder } = browserTools("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-studio-typing-"));

// Each mutation breaks one rule in the source before it is bundled. The check for that rule must fail on it.
const MUTATIONS = {
  dollar: [["components/authoring/rich-math-text.tsx", 'if ((e.key === "$" && collapsedInBox()) || (e.altKey', 'if ((e.altKey'], ["components/authoring/rich-math-text.tsx", 'event.data !== "$"', "true"]],
  leave: [["components/authoring/rich-math-text.tsx", "live.position === live.lastOffset", "false"]],
  dollarBack: [["components/authoring/rich-math-text.tsx", "              dollarBack();", "              closeEditor(true);"]],
  hintDollar: [["components/authoring/editor-fields.tsx", "const at = dollarInsertedAt(withoutEmphasis(span.text), e.target.value);", "const at = -1;"]],
  hintLeave: [["components/authoring/editor-fields.tsx", "const next = textAfter(block.spans, si);", "const next = { spans: block.spans, index: si };"]],
  hintBack: [["components/authoring/editor-fields.tsx", "const back = undoDollar(block.spans, si);", "const back = { spans: block.spans, index: -1, caret: 0 };"]],
  keep: [["components/physics/math-answer-field.tsx", "                kept = keptAtCaret(convertible);", "                kept = null;"]],
  undo: [["components/physics/math-answer-field.tsx", "if (!back) return;", "return;"]],
  // A $ over a selection opens an equation again, in the question box and in a text block.
  selRich: [["components/authoring/rich-math-text.tsx", "      if (!collapsedInBox()) return;\n", ""], ["components/authoring/rich-math-text.tsx", '(e.key === "$" && collapsedInBox())', '(e.key === "$")']],
  selText: [["components/authoring/editor-fields.tsx", "                          onChange={(e) => {\n                            // A $ typed at a caret", "                          onKeyDown={(e) => { const el = e.currentTarget; if (e.key === \"$\" && el.selectionStart !== el.selectionEnd) { e.preventDefault(); openEquation(block, si, el.selectionStart); } }}\n                          onChange={(e) => {\n                            // A $ typed at a caret"]],
  // The guards that keep a second quick $ from making a second equation, or a maths dollar sign.
  doubleDollar: [["components/authoring/rich-math-text.tsx", "if (dollar && pending && !pending.dataset.latex?.trim()) return;", ""], ["components/authoring/rich-math-text.tsx", 'inField && e.key === "$" && editing?.chip === fresh.current', 'false && e.key === "$"']],
  // The composition guards: a $ while a word is being composed stays a $.
  composeRich: [["components/authoring/rich-math-text.tsx", ' || event.isComposing) return;', ") return;"]],
  composeText: [["components/authoring/editor-fields.tsx", " && !(e.nativeEvent as InputEvent).isComposing && openEquation(block, si, at)", " && openEquation(block, si, at)"]],
  // The maths field loads late (rules named late* run on a build that loads it as a separate, slow file). Focus waits for it
  // again, and the plain box it shows meanwhile loses the Backspace and right arrow rules.
  late: [["components/authoring/rich-math-text.tsx", "    document.getElementById(`${id}-equation`)?.focus();\n", ""]],
  lateBack: [["components/authoring/rich-math-text.tsx", "const box = e.target instanceof HTMLInputElement && e.target.id === `${id}-equation` ? e.target : null;", "const box = null as HTMLInputElement | null;"]],
  brackets: [["components/authoring/rich-math-text.tsx", "            pairBrackets\n", ""]],
  spaceInBrackets: [["components/physics/math-answer-field.tsx", "if (element.position !== at && leftBracket(element, depth)) element.position = at;", ""]],
  lateBrackets: [["components/physics/math-answer-field.tsx", "typeBracket(input.value, start, end, event.key)", "null"], ["components/physics/math-answer-field.tsx", "backspaceBracket(input.value, start, end)", "null"]],
  cursorBack: [["components/authoring/rich-math-text.tsx", "if (back?.range && back.range.startContainer.isConnected", "if (false && back?.range"]],
  cursorBackKey: [["components/authoring/rich-math-text.tsx", "if (backChip && backChip.isConnected) {", "if (false) {"]],
  // MathLive's smart superscript back on: the exponent ends after one character, so x^23 is x^{2}3.
  exponents: [["components/physics/math-answer-field.tsx", "        element.smartSuperscript = false;\n", ""]],
  slot: [["components/physics/math-answer-field.tsx", "        untheme = applyMathfieldTheme(element);\n", ""]],
  lateLeave: [["components/authoring/rich-math-text.tsx", "? box.selectionStart === box.value.length && box.selectionEnd === box.value.length", "? false"]],
};
/** Rules named late* run on a build that loads the maths field as a separate file, served after LATE_MS. */
const LATE_MS = 700;
const isLate = (name) => name.startsWith("late");

async function bundle(name, edits, split = false) {
  const out = join(temp, `${name}.js`);
  const byFile = new Map();
  for (const [file, from, to] of edits) byFile.set(file, [...(byFile.get(file) ?? []), [from, to]]);
  await build({
    entryPoints: ["tests/simple-options-harness.tsx"], bundle: true, platform: "browser", jsx: "automatic",
    ...(split ? { outdir: join(temp, name), splitting: true, format: "esm", entryNames: "index", chunkNames: "chunk-[hash]" } : { outfile: out }),
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
    plugins: [{
      name: "mutate",
      setup(b) {
        b.onLoad({ filter: /\.(tsx|ts)$/ }, async (args) => {
          const rel = args.path.slice(process.cwd().length + 1);
          const changes = byFile.get(rel);
          if (!changes) return undefined;
          let source = await readFile(args.path, "utf8");
          for (const [from, to] of changes) {
            assert.equal(source.split(from).length, 2, `mutation ${name}: "${from}" is in ${rel} once`);
            source = source.replace(from, to);
          }
          return { contents: source, loader: "tsx" };
        });
      },
    }],
  });
}

let browser, server;
try {
  await bundle("real", []);
  await bundle("late-real", [], true);
  for (const [name, edits] of Object.entries(MUTATIONS)) await bundle(name, edits, isLate(name));
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    // A late build's maths field, served slowly the way a phone on a slow network gets it.
    if (/\/chunk-[^/]+\.js$/.test(url.pathname)) await new Promise((r) => setTimeout(r, LATE_MS));
    if (url.pathname.endsWith(".js") || url.pathname === "/style.css") {
      res.setHeader("Content-Type", url.pathname.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, url.pathname.slice(1))));
    }
    if (url.pathname.startsWith("/api/")) { res.writeHead(404); return res.end("{}"); }
    const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
    const colour = /^[a-z]+$/.test(url.searchParams.get("colour") ?? "") ? ` data-colour="${url.searchParams.get("colour")}"` : "";
    const name = url.searchParams.get("build") ?? "real";
    const script = isLate(name) ? `${name}/index.js" type="module` : `${name}.js`;
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en" class="${theme}"${colour}><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio typing test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/${script}"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  let checks = 0;
  const errors = [];

  async function open({ width = 1440, theme = "dark", build: name = "real", step = "Question", query = "", colour = "" } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: width < 500 });
    // A problem with a picture opens in the files view. This keeps the text view, which has the steps.
    await context.addInitScript(() => sessionStorage.setItem("physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"));
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${origin}/?state=draft&theme=${theme}&build=${name}${query}${colour ? `&colour=${colour}` : ""}`);
    await page.locator("#simple-title").waitFor({ state: "attached" });
    if (step !== "Question") await goStep(page, step);
    return { context, page };
  }
  const question = (page) => page.getByRole("textbox", { name: "What's the question?" }).first();
  const equation = (page) => page.locator('[role="group"] math-field').first();
  /** The saved spans of part a's question. */
  const spans = (page) => page.evaluate(() => window.__draft.content.sections[0].parts[0].blocks.find((b) => b.kind === "text")?.spans ?? []);
  const active = (page) => page.evaluate(() => ({ tag: document.activeElement?.tagName ?? "", span: document.activeElement?.getAttribute("data-span") ?? "", role: document.activeElement?.getAttribute("role") ?? "" }));
  const waitField = async (page) => {
    await equation(page).waitFor();
    await page.waitForFunction(() => document.activeElement?.tagName === "MATH-FIELD");
  };
  const mathValue = (page) => equation(page).evaluate((el) => el.value);
  /** Typed into the question box: "ab", the caret between a and b, then $. */
  async function startEquation(page, keys = "ab", left = 1) {
    await question(page).click();
    await page.keyboard.type(keys);
    for (let i = 0; i < left; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("$");
    await waitField(page);
  }

  /** The maths field's value and caret, with the caret's last place. */
  const caret = (page) => equation(page).evaluate((el) => ({ value: el.value, at: el.position, end: el.lastOffset }));
  /** A CSS colour as red, green, blue (0 to 255) and alpha. */
  const parseColour = (text) => {
    let m = /^rgba?\(([\d.]+),?\s*([\d.]+),?\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\)$/.exec(text);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    m = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/.exec(text);
    assert.ok(m, `a colour the test reads: ${text}`);
    return [Number(m[1]) * 255, Number(m[2]) * 255, Number(m[3]) * 255, m[4] === undefined ? 1 : Number(m[4])];
  };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  /** The empty slot as drawn: its colour, any tint behind it, the field's background, the text colour and its opacity. */
  const slotLook = (page) => equation(page).evaluate((el) => {
    const slot = [...el.shadowRoot.querySelectorAll("span")].find((s) => s.childElementCount === 0 && s.textContent === "\u25A2");
    if (!slot) return null;
    const look = getComputedStyle(slot);
    return { colour: look.color, tint: look.backgroundColor, opacity: Number(look.opacity), field: getComputedStyle(el).backgroundColor, text: getComputedStyle(el).color };
  });
  /** The slot keeps 3:1 on the field, selected (on its tint) or not, is never solid, and typed text stays the stronger mark. */
  async function checkSlot(page, where) {
    for (const state of ["selected", "not selected"]) {
      const look = await slotLook(page);
      assert.ok(look, `${where} ${state}: an empty slot is drawn`);
      const field = parseColour(look.field), colour = parseColour(look.colour), text = parseColour(look.text);
      assert.ok(look.opacity === 1 || colour[3] === 1, `${where} ${state}: one translucency, not two`);
      const alpha = colour[3] * look.opacity;
      assert.ok(alpha > 0.3 && alpha <= 0.6, `${where} ${state}: the slot is translucent (${alpha.toFixed(2)})`);
      // The slot follows the text colour, not a fixed white or blue.
      assert.ok(colour.slice(0, 3).every((v, i) => Math.abs(v - text[i]) < 2), `${where} ${state}: the slot is the text colour ${look.colour} vs ${look.text}`);
      const under = over(parseColour(look.tint), field);
      const drawn = over([colour[0], colour[1], colour[2], alpha], under);
      const r = ratio(drawn, under);
      assert.ok(r >= 3, `${where} ${state}: the slot keeps 3:1 (${r.toFixed(2)})`);
      assert.ok(ratio(text, field) / ratio(over([...text.slice(0, 3), alpha], field), field) >= 2, `${where} ${state}: typed text stays stronger than the slot (${JSON.stringify(look)})`);
      // Move into the numerator, which unselects the slot.
      if (state === "selected") await page.keyboard.press("ArrowUp");
    }
  }

  // Each rule as a check. It throws when the rule does not hold.
  const rules = {
    // ( puts ) in at once with the caret between. ) steps over it. The same for [ and {. Backspace between an empty pair takes both
    // out. In front of something, the pair goes in at the caret and does not take in what follows.
    async brackets(page) {
      await startEquation(page);
      await page.keyboard.type("(");
      assert.deepEqual(await caret(page), { value: "\\left(\\right)", at: 1, end: 2 }, "( makes a pair, the caret inside");
      await page.keyboard.type("x");
      await page.keyboard.type(")");
      assert.deepEqual(await caret(page), { value: "\\left(x\\right)", at: 3, end: 3 }, ") steps over the closing bracket");
      await page.keyboard.type("[");
      assert.deepEqual(await caret(page), { value: "\\left(x\\right)\\left\\lbrack\\right\\rbrack", at: 4, end: 5 }, "[ makes a pair");
      await page.keyboard.press("Backspace");
      assert.deepEqual(await caret(page), { value: "\\left(x\\right)", at: 3, end: 3 }, "Backspace takes out the empty pair");
      await page.keyboard.type("[]");
      assert.deepEqual(await caret(page), { value: "\\left(x\\right)\\left\\lbrack\\right\\rbrack", at: 5, end: 5 }, "] steps over");
      await page.keyboard.press("Backspace");
      assert.deepEqual(await caret(page), { value: "\\left(x\\right)", at: 3, end: 3 }, "Backspace right after an empty pair takes both out");
      await page.keyboard.type("{");
      await page.keyboard.type("y");
      await page.keyboard.type("}");
      assert.deepEqual(await caret(page), { value: "\\left(x\\right)\\left\\lbrace y\\right\\rbrace", at: 6, end: 6 }, "{ and } pair and step over");
      // In front of v the pair goes in at the caret: (v) would be MathLive's own rule, taking in v.
      await equation(page).evaluate((el) => { el.value = "v"; el.position = 0; });
      await page.keyboard.type("(");
      assert.deepEqual(await caret(page), { value: "\\left(\\right)v", at: 1, end: 3 }, "in front of v, an empty pair at the caret");
      await page.keyboard.press("Escape");
      assert.deepEqual(await spans(page), [{ kind: "text", text: "a" }, { kind: "math", latex: "()v" }, { kind: "text", text: "b" }], "the pair is saved, as plain brackets");
    },
    // Space inside brackets keeps the caret inside them, so what follows stays in the brackets and the closing one steps over.
    // Space still leaves a power.
    async spaceInBrackets(page) {
      await startEquation(page);
      await page.keyboard.type("g(n-1 n)", { delay: 40 });
      assert.deepEqual(await caret(page), { value: "g\\left(n-1n\\right)", at: 7, end: 7 }, `Space stays inside the brackets ${JSON.stringify(await caret(page))}`);
      await equation(page).evaluate((el) => { el.value = ""; });
      await page.keyboard.type("x^a b", { delay: 40 });
      assert.equal(await mathValue(page), "x^{a}b", "Space still leaves a power");
    },
    // Like Desmos: after ^ or _ everything typed stays in the exponent or subscript until the right arrow.
    async exponents(page) {
      await startEquation(page);
      const clear = () => equation(page).evaluate((el) => { el.value = ""; });
      await page.keyboard.type("x^23", { delay: 40 });
      assert.equal(await mathValue(page), "x^{23}", "x^23 keeps both digits in the exponent");
      await clear();
      await page.keyboard.type("x^2", { delay: 40 });
      await page.keyboard.press("ArrowRight");
      await page.keyboard.type("+1", { delay: 40 });
      assert.match(await mathValue(page), /^x\^\{?2\}?\+1$/, "the right arrow leaves the exponent, x^{2}+1");
      await clear();
      await page.keyboard.type("a_12", { delay: 40 });
      assert.equal(await mathValue(page), "a_{12}", "a_12 keeps both digits in the subscript");
    },
    // The same rules in the plain box that takes the keys while the maths field loads.
    async lateBrackets(page) {
      await question(page).click();
      await page.keyboard.press("$");
      const box = page.locator('input[id$="-equation"]');
      await box.waitFor();
      const state = () => box.evaluate((el) => ({ value: el.value, at: el.selectionStart }));
      await page.keyboard.type("(");
      assert.deepEqual(await state(), { value: "()", at: 1 }, "plain box: ( makes a pair");
      await page.keyboard.type("x)");
      assert.deepEqual(await state(), { value: "(x)", at: 3 }, "plain box: ) steps over");
      await page.keyboard.type("[");
      await page.keyboard.press("Backspace");
      assert.deepEqual(await state(), { value: "(x)", at: 3 }, "plain box: Backspace takes out the empty pair");
      assert.equal(await page.locator('[role="group"] math-field').count(), 0, "all of that while the maths field loads");
    },
    // Closing an equation puts the cursor back where it was before it opened. Here it was at the end of the text, and the author
    // clicked the equation in the middle to change it. Done, Escape and Remove equation all go back there. The right arrow at the
    // end of the equation still goes on into the text just after it.
    async cursorBack(page) {
      await startEquation(page);
      await page.keyboard.type("x");
      await page.keyboard.press("Escape");
      // Escape on a new equation leaves the cursor where the equation went in, just after it.
      await page.keyboard.type("1");
      await page.keyboard.press("End");
      const chip = question(page).locator("[data-math-id]").first();
      await chip.click();
      await waitField(page);
      await page.keyboard.press("End");
      await page.keyboard.type("+y");
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("2");
      assert.deepEqual(await spans(page), [{ kind: "text", text: "a" }, { kind: "math", latex: "x+y" }, { kind: "text", text: "1b2" }], `Done: the cursor is back at the end ${JSON.stringify(await spans(page))}`);
      await page.keyboard.press("ArrowLeft");
      await chip.click();
      await waitField(page);
      await page.keyboard.press("Escape");
      await page.keyboard.type("3");
      assert.deepEqual(await spans(page), [{ kind: "text", text: "a" }, { kind: "math", latex: "x+y" }, { kind: "text", text: "1b32" }], "Escape: the cursor is back where it was");
      await chip.click();
      await waitField(page);
      await page.keyboard.press("End");
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("4");
      assert.deepEqual(await spans(page), [{ kind: "text", text: "a" }, { kind: "math", latex: "x+y" }, { kind: "text", text: "41b32" }], "the right arrow at the end goes on just after the equation");
      await page.keyboard.press("End");
      await question(page).locator("[data-math-id]").first().click();
      await waitField(page);
      await page.getByRole("button", { name: "Remove equation", exact: true }).click();
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("5");
      assert.deepEqual(await spans(page), [{ kind: "text", text: "a41b325" }], "Remove equation: the cursor is back at the end");
    },
    // By keyboard the cursor was on the equation itself, so closing it puts the focus back on the same equation.
    async cursorBackKey(page) {
      await startEquation(page);
      await page.keyboard.type("x");
      await page.keyboard.press("Escape");
      const chip = question(page).locator("[data-math-id]").first();
      await chip.focus();
      await page.keyboard.press("Enter");
      await waitField(page);
      await page.keyboard.press("End");
      await page.keyboard.type("+1");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.activeElement?.dataset?.mathId !== undefined);
      assert.equal(await chip.evaluate((el) => el === document.activeElement), true, "the focus is back on the equation");
      assert.equal(await chip.getAttribute("data-latex"), "x+1", "the change is kept");
    },
    // The empty slot in an empty denominator follows the theme.
    async slot(page) {
      await startEquation(page);
      await page.keyboard.type("v=x/");
      await checkSlot(page, "slot");
    },
    // $ in the middle: a text, an equation, b. Focus in the equation, the status said, no $ anywhere.
    async dollar(page) {
      await startEquation(page);
      assert.equal((await active(page)).tag, "MATH-FIELD", "focus is in the equation field");
      await page.getByRole("status").filter({ hasText: "Equation field" }).first().waitFor();
      await page.keyboard.type("a=1/2");
      await page.keyboard.press("Escape");
      const saved = await spans(page);
      assert.deepEqual(saved, [{ kind: "text", text: "a" }, { kind: "math", latex: "a=\\frac12" }, { kind: "text", text: "b" }], `split around the caret ${JSON.stringify(saved)}`);
      assert.ok(!(await question(page).innerText()).includes("$"), "no $ is left in the text");
      // The chip's accessible name speaks the equation in reading order. Chromium computes it from the real DOM, so a denominator drawn first cannot lead.
      const chip = question(page).locator("[data-math-id]").first();
      const name = "Equation a equals one half. Press Enter to edit.";
      assert.equal(await chip.getAttribute("aria-label"), name);
      // getByRole matches on the name Chromium computes, so this fails if the name leads with the denominator.
      assert.equal(await question(page).getByRole("button", { name, exact: true }).count(), 1, "the computed accessible name");
    },
    // The right arrow at the end of the equation goes on into the text after it, and typing lands there.
    async leave(page) {
      await startEquation(page);
      await page.keyboard.type("v");
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("y");
      await question(page).blur();
      const saved = await spans(page);
      assert.deepEqual(saved, [{ kind: "text", text: "a" }, { kind: "math", latex: "v" }, { kind: "text", text: "yb" }], `typing goes after the equation ${JSON.stringify(saved)}`);
    },
    // Backspace in the new empty equation: a real $ at the caret, focus back in the text.
    async dollarBack(page) {
      await startEquation(page);
      await page.keyboard.press("Backspace");
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("5");
      await question(page).blur();
      const saved = await spans(page);
      assert.deepEqual(saved, [{ kind: "text", text: "a$5b" }], `a real $ came back at the caret ${JSON.stringify(saved)}`);
      assert.equal(await page.locator('[role="group"] math-field').count(), 0, "the equation is gone");
    },
    // The maths field loads late. Right after $ the cursor is in the new equation, and digits typed straight on, while it
    // loads and after, all go into it in order.
    async late(page) {
      await question(page).click();
      await page.keyboard.type("ab");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("$");
      const now = await page.evaluate(() => ({ id: document.activeElement?.id ?? "", tag: document.activeElement?.tagName ?? "" }));
      assert.ok(now.id.endsWith("-equation") && (now.tag === "INPUT" || now.tag === "MATH-FIELD"), `right after $ the cursor is in the equation ${JSON.stringify(now)}`);
      assert.equal(await page.locator('[role="group"] math-field').count(), 0, "the maths field is still loading");
      await page.getByRole("status").filter({ hasText: "Equation field" }).first().waitFor();
      // Typed for longer than the maths field takes to load, so the keys cross the moment it takes over.
      const digits = "1234567890".repeat(2);
      await page.keyboard.type(digits, { delay: 60 });
      await waitField(page);
      await page.keyboard.press("Escape");
      await question(page).blur();
      const saved = await spans(page);
      assert.deepEqual(saved, [{ kind: "text", text: "a" }, { kind: "math", latex: digits }, { kind: "text", text: "b" }], `no key lost while it loads ${JSON.stringify(saved)}`);
    },
    // Backspace straight after $, while it loads: a real $ at the caret.
    async lateBack(page) {
      await question(page).click();
      await page.keyboard.type("ab");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("$");
      await page.keyboard.press("Backspace");
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("5");
      await question(page).blur();
      const saved = await spans(page);
      assert.deepEqual(saved, [{ kind: "text", text: "a$5b" }], `a real $ came back while it loads ${JSON.stringify(saved)}`);
      assert.equal(await page.locator('[role="group"]').filter({ hasText: "Type your equation" }).count(), 0, "the equation is gone");
    },
    // The right arrow at the end, while it loads, goes on into the text.
    async lateLeave(page) {
      await question(page).click();
      await page.keyboard.type("ab");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("$");
      await page.keyboard.type("7");
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
      await page.keyboard.type("y");
      await question(page).blur();
      const saved = await spans(page);
      assert.deepEqual(saved, [{ kind: "text", text: "a" }, { kind: "math", latex: "7" }, { kind: "text", text: "yb" }], `the right arrow leaves while it loads ${JSON.stringify(saved)}`);
    },
    // The same in a hint: $ splits the text, Escape goes on, Backspace in a new empty one puts the $ back.
    async hintDollar(page) {
      const id = await hintId(page);
      const hint = page.locator(`textarea[data-span="${id}:0"]`);
      await hint.click();
      await hint.press("End");
      for (let i = 0; i < 2; i++) await hint.press("ArrowLeft");
      await page.keyboard.press("$");
      await page.waitForFunction((k) => document.activeElement?.getAttribute("data-span") === k, `${id}:1`);
      await page.getByRole("status").filter({ hasText: "Equation field" }).first().waitFor();
      await page.keyboard.type("h");
      const block = await page.evaluate((bid) => window.__draft.privateParts.flatMap((p) => p.hints).find((b) => b.id === bid).spans, id);
      assert.deepEqual(block, [{ kind: "text", text: "Hint" }, { kind: "math", latex: "h" }, { kind: "text", text: " a" }], `hint split ${JSON.stringify(block)}`);
    },
    async hintLeave(page) {
      await rules.hintDollar(page);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => /:2$/.test(document.activeElement?.getAttribute("data-span") ?? ""), null, { timeout: 2000 }).catch(() => {});
      const now = await active(page);
      assert.ok(now.tag === "TEXTAREA" && now.span.endsWith(":2"), `Escape goes to the text after the equation ${JSON.stringify(now)}`);
    },
    async hintBack(page) {
      const id = await hintId(page);
      const hint = page.locator(`textarea[data-span="${id}:0"]`);
      await hint.click();
      await hint.press("End");
      // A phone keyboard sends the text with no key press.
      await page.keyboard.insertText("$");
      await page.waitForFunction((k) => document.activeElement?.getAttribute("data-span") === k, `${id}:1`);
      await page.keyboard.press("Backspace");
      await page.waitForFunction((k) => document.activeElement?.getAttribute("data-span") === k, `${id}:0`);
      await page.keyboard.type("!");
      const block = await page.evaluate((bid) => window.__draft.privateParts.flatMap((p) => p.hints).find((b) => b.id === bid).spans, id);
      assert.deepEqual(block, [{ kind: "text", text: "Hint a$!" }], `hint $ came back ${JSON.stringify(block)}`);
    },
    // 8b: mu converts, Backspace gives back m and u, and they stay letters after the pause the field waits for names.
    async keep(page) {
      await startEquation(page, "", 0);
      await page.keyboard.type("mu");
      assert.equal(await mathValue(page), "\\mu", "mu converts");
      await page.keyboard.press("Backspace");
      await page.waitForTimeout(900);
      assert.equal(await mathValue(page), "mu", "Backspace gave back the letters, and they did not convert again");
    },
    // 8b: Backspace right after an arrow shortcut gives back the two keys typed.
    async undo(page) {
      await startEquation(page, "", 0);
      await page.keyboard.type("->");
      assert.equal(await mathValue(page), "\\to", "-> converts");
      await page.keyboard.press("Backspace");
      assert.equal(await mathValue(page), "->", "Backspace gave back -> as typed");
    },
    // A $ over a selection in the question and worked solution boxes types a $, opens no equation, and Ctrl+Z gives the text back.
    async selRich(page) {
      for (const [step, name] of [["Question", "What's the question?"], ["Worked solution", "Worked solution (required)"]]) {
        if (step !== "Question") await goStep(page, step);
        const box = page.getByRole("textbox", { name }).first();
        await box.click();
        await page.keyboard.type("abcd");
        await page.keyboard.press("Shift+ArrowLeft");
        await page.keyboard.press("Shift+ArrowLeft");
        await page.keyboard.press("$");
        await page.waitForTimeout(400);
        assert.equal(await page.locator('[role="group"] math-field').count(), 0, `${name}: no equation opens over a selection`);
        assert.equal((await box.innerText()).trim(), "ab$", `${name}: the $ replaced the selection`);
        await page.keyboard.press("Control+z");
        await page.waitForTimeout(200);
        assert.equal((await box.innerText()).trim(), "abcd", `${name}: Ctrl+Z gives the selected text back`);
        await box.blur();
      }
    },
    // The same in each kind of text block: extra question text, a hint, extra solution text and a section's shared text.
    async selText(page) {
      for (const [step, value] of [["Question", "Extra a"], ["Worked solution", "Hint a"], ["Worked solution", "Solution end"], ["Details", "Section text"]]) {
        await goStep(page, step);
        const key = await page.evaluate((v) => [...document.querySelectorAll("[data-studio-step]:not([hidden]) textarea[data-span]")].find((t) => t.value === v)?.getAttribute("data-span"), value);
        assert.ok(key, `${value}: the text block is on ${step}`);
        const field = page.locator(`textarea[data-span="${key}"]`);
        const groups = page.locator("details").filter({ has: field });
        for (let i = 0; i < (await groups.count()); i++) {
          const group = groups.nth(i);
          if (!(await group.evaluate((el) => el.open))) await group.locator("summary").first().click();
        }
        await field.click();
        await field.press("End");
        await field.press("Shift+ArrowLeft");
        await field.press("Shift+ArrowLeft");
        await page.keyboard.press("$");
        await page.waitForTimeout(300);
        const blockId = key.split(":")[0];
        assert.equal(await page.locator(`textarea[data-span^="${blockId}:"]`).count(), 1, `${value}: no equation opens over a selection`);
        assert.equal(await field.inputValue(), `${value.slice(0, -2)}$`, `${value}: the $ replaced the selection`);
        await page.keyboard.press("Control+z");
        await page.waitForTimeout(200);
        assert.equal(await field.inputValue(), value, `${value}: Ctrl+Z gives the selected text back`);
      }
    },
    // Two quick $ presses: one equation, and no $ left in the text or typed into the equation.
    async doubleDollar(page) {
      await question(page).click();
      await page.keyboard.type("ab");
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("$");
      await page.keyboard.press("$");
      await waitField(page);
      await page.waitForTimeout(300);
      await page.keyboard.press("$");
      await page.keyboard.press("Escape");
      await question(page).blur();
      assert.ok((await page.locator("[data-math-id]").count()) <= 1, "two quick presses make at most one equation");
      assert.ok(!(await question(page).innerText()).includes("$"), "two quick presses leave no $ in the text or the equation");
    },
    // A $ that arrives while a word is being composed (predictive text) stays a $ in the question box.
    async composeRich(page) {
      await question(page).click();
      await page.keyboard.type("ab");
      await question(page).evaluate((el) => el.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data: "$", isComposing: true, bubbles: true, cancelable: true })));
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.imeSetComposition", { text: "$", selectionStart: 1, selectionEnd: 1 });
      await cdp.send("Input.insertText", { text: "$" });
      await page.waitForTimeout(400);
      assert.equal(await page.locator('[role="group"] math-field').count(), 0, "a composed $ opens no equation");
      assert.ok((await question(page).innerText()).includes("ab$"), "a composed $ stays a $");
    },
    // The same in a hint.
    async composeText(page) {
      const id = await hintId(page);
      const field = page.locator(`textarea[data-span="${id}:0"]`);
      await field.click();
      await field.press("End");
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.imeSetComposition", { text: "$", selectionStart: 1, selectionEnd: 1 });
      await page.waitForTimeout(200);
      await cdp.send("Input.insertText", { text: "$" });
      await page.waitForTimeout(400);
      assert.equal(await page.locator(`textarea[data-span^="${id}:"]`).count(), 1, "a composed $ opens no equation in a hint");
      assert.equal(await field.inputValue(), "Hint a$", "a composed $ stays a $ in a hint");
    },
  };
  /** Part a's first hint, a text block with "Hint a". */
  const hintId = (page) => page.evaluate(() => window.__draft.privateParts.flatMap((p) => p.hints).find((b) => b.kind === "text").id);
  const hintsStep = { step: "Worked solution", query: "&blocks=2" };
  const openFor = async (name, options) => {
    const hint = name.startsWith("hint") || name === "composeText";
    const opened = await open({ ...(hint ? hintsStep : name === "selText" ? { query: "&blocks=2" } : {}), ...(isLate(name) ? { build: "late-real" } : {}), ...options });
    if (hint) {
      const id = await hintId(opened.page);
      const more = opened.page.locator("details").filter({ has: opened.page.locator(`textarea[data-span="${id}:0"]`) }).last();
      if (!(await more.evaluate((el) => el.open))) await more.locator("summary").first().click();
    }
    return opened;
  };

  // 1. Every rule at 375 and 1440, light and dark, keyboard only, with axe on the open equation.
  for (const width of [375, 1440]) {
    for (const theme of ["light", "dark"]) {
      const tag = `${width} ${theme}`;
      for (const [name, check] of Object.entries(rules)) {
        // The late-loading rules are about focus and keys, not colour, so they run once per width.
        if (isLate(name) && theme === "light") continue;
        const { context, page } = await openFor(name, { width, theme });
        await check(page);
        checks++;
        await context.close();
      }
      // axe with the equation open from $, and no sideways scroll.
      const { context, page } = await open({ width, theme });
      await startEquation(page);
      const violations = (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
      assert.deepEqual(violations, [], `${tag}: axe with the equation open`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no sideways scroll`);
      checks += 2;
      await context.close();
    }
  }

  // 2. More 8a cases at 1440 dark: $ at the start and the end, next to an equation, Escape, phone text.
  {
    const { context, page } = await open();
    await question(page).click();
    await page.keyboard.press("$");
    await waitField(page);
    await page.keyboard.type("F");
    await page.keyboard.press("Escape");
    await page.keyboard.type(" acts");
    await page.keyboard.press("$");
    await waitField(page);
    await page.keyboard.type("t");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "textbox");
    // Right after an equation, another $ makes a second equation beside it.
    await page.keyboard.press("$");
    await waitField(page);
    await page.keyboard.type("s");
    await page.keyboard.press("Escape");
    await question(page).blur();
    assert.deepEqual(await spans(page), [{ kind: "math", latex: "F" }, { kind: "text", text: " acts" }, { kind: "math", latex: "t" }, { kind: "math", latex: "s" }], "start, end and next to an equation");
    checks++;
    await context.close();
  }
  {
    // A phone keyboard: the $ arrives as text with no key press. 375 with touch.
    const { context, page } = await open({ width: 375 });
    await question(page).click();
    await page.keyboard.type("ab");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.insertText("$");
    await waitField(page);
    await page.keyboard.insertText("x");
    await page.keyboard.press("Escape");
    assert.deepEqual(await spans(page), [{ kind: "text", text: "a" }, { kind: "math", latex: "x" }, { kind: "text", text: "b" }], "phone text $ splits too");
    checks++;
    await context.close();
  }
  for (const width of [375, 1440]) {
    // The worked solution box is the same box as the question: with the maths field late, keys after $ go into the equation.
    const { context, page } = await open({ width, build: "late-real", step: "Worked solution" });
    const box = page.getByRole("textbox", { name: "Worked solution (required)" }).first();
    await box.click();
    await page.keyboard.type("so ");
    await page.keyboard.press("$");
    await page.keyboard.type("4321", { delay: 80 });
    await waitField(page);
    await page.keyboard.type("0");
    await page.keyboard.press("Escape");
    await box.blur();
    const latex = await box.evaluate((el) => [...el.querySelectorAll("[data-math-id]")].map((c) => c.dataset.latex));
    assert.deepEqual(latex, ["43210"], `${width}: worked solution keeps every key while it loads ${JSON.stringify(latex)}`);
    checks++;
    await context.close();
  }
  for (const width of [375, 1440]) {
    // In a hint, keys typed straight after $ go into the new equation.
    const { context, page } = await openFor("hintFast", { width });
    const id = await hintId(page);
    const hint = page.locator(`textarea[data-span="${id}:0"]`);
    await hint.click();
    await hint.press("End");
    // One burst, the way a fast typist or a phone sends it.
    await page.keyboard.type("$x^2");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-span") ?? ""), `${id}:1`, "the cursor is in the new equation");
    const block = await page.evaluate((bid) => window.__draft.privateParts.flatMap((p) => p.hints).find((b) => b.id === bid).spans, id);
    assert.deepEqual(block, [{ kind: "text", text: "Hint a" }, { kind: "math", latex: "x^2" }], `no key lost ${JSON.stringify(block)}`);
    checks++;
    await context.close();
  }
  {
    // Not in the title, the source or the tag fields.
    const { context, page } = await open();
    await goStep(page, "Details");
    await page.locator("#simple-title").fill("");
    await page.locator("#simple-title").pressSequentially("Cost $5");
    assert.equal(await page.locator("#simple-title").inputValue(), "Cost $5", "the title keeps its $");
    const fields = page.locator('[data-studio-step]:not([hidden]) input[type="text"], [data-studio-step]:not([hidden]) input:not([type]), [data-studio-step]:not([hidden]) textarea');
    const count = await fields.count();
    for (let i = 0; i < count; i++) {
      const field = fields.nth(i);
      if (!(await field.isVisible()) || !(await field.isEditable())) continue;
      await field.fill("");
      await field.pressSequentially("a$b");
      assert.equal(await field.inputValue(), "a$b", `a Details field keeps its $ (${await field.getAttribute("id")})`);
      await field.fill("");
      checks++;
    }
    assert.equal(await page.locator('[role="group"] math-field').count(), 0, "no equation opened from Details");
    await context.close();
  }

  // 3. More 8b cases at 1440 dark: another key or a caret move makes it final, arrows and comparisons undo too.
  {
    const { context, page } = await open();
    await startEquation(page, "", 0);
    const reset = async () => { await equation(page).evaluate((el) => { el.value = ""; }); };
    await page.keyboard.type("pi2");
    await page.keyboard.press("Backspace");
    assert.equal(await mathValue(page), "\\pi", "convert, another key, Backspace: the conversion stays");
    await reset();
    await page.keyboard.type("alpha");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Backspace");
    assert.equal(await mathValue(page), "", "convert, a caret move, Backspace: an ordinary Backspace");
    for (const [typed, converted] of [["->", "\\to"], ["<=", "\\le"], ["theta", "\\theta"], ["xx", "\\times"]]) {
      await reset();
      await page.keyboard.type(typed);
      assert.equal(await mathValue(page), converted, `${typed} converts`);
      await page.keyboard.press("Backspace");
      await page.waitForTimeout(700);
      assert.equal(await mathValue(page), typed, `${typed}: Backspace gives back what was typed`);
      checks++;
    }
    checks += 2;
    await context.close();
  }

  // 4. The empty slot in all seven colour themes, light and dark, whatever the system's own setting.
  for (const colour of ["ink", "paper", "sky", "dusk", "ocean", "sand", "christmas"]) {
    for (const theme of ["light", "dark"]) {
      const { context, page } = await open({ theme, colour });
      await page.emulateMedia({ colorScheme: theme === "light" ? "dark" : "light" });
      await startEquation(page);
      await page.keyboard.type("v=x/");
      await checkSlot(page, `${colour} ${theme}`);
      checks++;
      await context.close();
    }
  }

  // 5. Mutation checks: each rule must fail with that rule broken.
  for (const [name, check] of Object.entries(rules)) {
    const { context, page } = await openFor(name, { build: name });
    page.setDefaultTimeout(3000);
    let failed = false;
    try {
      await check(page);
    } catch {
      failed = true;
    }
    assert.ok(failed, `mutation ${name}: the check fails when the rule is broken`);
    checks++;
    await context.close();
  }

  assert.deepEqual(errors, [], "no page errors");
  console.log(`PASS Studio typing: ${checks} checks. $ splits text into an equation, Escape and the right arrow go on, Backspace puts a real $ back, in question text and hints, a $ over a selection stays a $ and Ctrl+Z restores the text in every text field, a composed $ stays a $, two quick presses make one equation, with the maths field loading late the cursor is in the equation right after $ and no key typed meanwhile is lost in the question, the worked solution or a hint, at 375 and 1440 in light and dark, keyboard and phone text, not in title or Details fields, axe clean, Backspace right after a conversion undoes it and the letters stay, another key or a caret move makes it final, and brackets pair, step over and come out together in the maths field and its plain box, Space stays inside brackets, x^23 and a_12 stay in the exponent and subscript until the right arrow, closing an equation puts the cursor back where it was by mouse and keyboard, the empty slot keeps 3:1 at low opacity in all seven themes light and dark, and every rule fails on its mutation.`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
