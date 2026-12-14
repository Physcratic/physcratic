// Centred equations in community content, in real Chromium against the real Studio text box, hints editor, Studio preview and
// community readers (tests/centred-equations-harness.tsx, no API, no database). At 375 and 1440, light and dark, with axe:
// a lone equation is centred with a gap above and below, an equation in a sentence stays inline, a long equation scrolls in its
// own box by keyboard and the page never scrolls sideways, the Studio preview matches the reader, and "Centre this equation"
// and "Keep with the text" work by keyboard with an announced pressed state and a 44 by 44 target.
// Run: node --import tsx tests/centred-equations.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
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
const temp = await mkdtemp(join(tmpdir(), "physcratic-centred-equations-"));

let browser, server;
try {
  await build({
    entryPoints: ["tests/centred-equations-harness.tsx"], bundle: true, platform: "browser", jsx: "automatic", outfile: join(temp, "app.js"),
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  const katexCss = require.resolve("katex/dist/katex.min.css");
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/app.js" || url.pathname === "/style.css") {
      res.setHeader("Content-Type", url.pathname.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, url.pathname.slice(1))));
    }
    if (url.pathname === "/katex.css") {
      res.setHeader("Content-Type", "text/css");
      // The fonts are not served here, so KaTeX falls back to the page font. Sizes and layout rules still apply.
      return res.end((await readFile(katexCss, "utf8")).replace(/@font-face\{[^}]*\}/g, ""));
    }
    if (url.pathname.startsWith("/api/")) { res.writeHead(404); return res.end("{}"); }
    const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en" class="${theme}"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Centred equations test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/katex.css"><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/app.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  const errors = [];
  let checks = 0;

  async function open(view, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500 });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${origin}/?view=${view}&theme=${theme}`);
    await page.locator("h1").waitFor();
    await page.waitForFunction(() => document.querySelectorAll(".katex").length > 0);
    return { context, page };
  }
  const noSideways = async (page, where) => {
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    assert.ok(scroll <= client, `${where}: the page does not scroll sideways (${scroll} > ${client})`);
  };
  const axe = async (page, where) => {
    // The Studio's equation chips are named by the spoken equation, which axe cannot match to the drawn maths. That is so on main
    // for every chip with an equation in it and is not changed here, so only that rule on the chips is left out.
    const result = await new AxeBuilder({ page }).analyze();
    result.violations = result.violations
      .map((v) => (v.id === "label-content-name-mismatch" ? { ...v, nodes: v.nodes.filter((n) => !n.target.join(" ").includes("[data-latex")) } : v))
      .filter((v) => v.nodes.length);
    assert.deepEqual(result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), [], `${where}: axe`);
  };
  /** Where each display equation sits in its box, and the gap to what is above and below it. */
  const displayGeometry = (page, scope) =>
    page.locator(`${scope} [data-math-preview="block"]`).evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        const math = el.querySelector(".katex-display > .katex > .katex-html") ?? el.querySelector(".katex");
        const m = math.getBoundingClientRect();
        // The text next to the equation, in its own block or in the block before or after, but never outside the blocks.
        const root = (el.closest("[data-text-block]") ?? el).parentElement;
        const near = (dir) => {
          for (let n = el; n && n !== root; n = n.parentElement) {
            const s = dir < 0 ? n.previousElementSibling : n.nextElementSibling;
            if (s) return s.getBoundingClientRect();
          }
          return undefined;
        };
        const prev = near(-1);
        const next = near(1);
        return {
          overflows: el.scrollWidth > el.clientWidth + 1,
          offset: Math.abs((m.left + m.right) / 2 - (box.left + box.right) / 2),
          above: prev ? m.top - prev.bottom : null,
          below: next ? next.top - m.bottom : null,
          size: parseFloat(getComputedStyle(el.querySelector(".katex")).fontSize),
          body: parseFloat(getComputedStyle(document.body).fontSize),
        };
      }),
    );

  const gaps = [];
  for (const width of [375, 1440]) {
    for (const theme of ["dark", "light"]) {
      const where = `${width} ${theme}`;
      // The readers: statement, an open hint and the worked solution.
      {
        const { context, page } = await open("reader", width, theme);
        await page.getByRole("button", { name: /Show hint 1 of 1/ }).click();
        await page.locator('#community-hints [data-math-preview="block"]').waitFor();
        for (const scope of ['[data-view="statement"]', "#community-hints", '[data-view="solution"]']) {
          const shapes = await displayGeometry(page, scope);
          assert.ok(shapes.length >= 1, `${where} ${scope}: a display equation`);
          for (const s of shapes) {
            if (!s.overflows) assert.ok(s.offset <= 2, `${where} ${scope}: the equation is centred (${s.offset}px off)`);
            // 24px from the text above and below, inside one block and between blocks alike (16 between blocks or lines,
            // plus the equation box's 8px padding). It was 28 between blocks.
            if (s.above !== null) assert.ok(Math.abs(s.above - 24) <= 0.5, `${where} ${scope}: a 24px gap above (${s.above})`);
            if (s.below !== null) assert.ok(Math.abs(s.below - 24) <= 0.5, `${where} ${scope}: a 24px gap below (${s.below})`);
            gaps.push(s.above, s.below);
            assert.ok(s.size >= s.body * 1.2 - 0.1, `${where}: the equation is larger than the text, like the originals`);
          }
        }
        // The equation in a sentence stays inline, in its paragraph.
        assert.equal(await page.locator('[data-view="statement"] p [data-math-preview="inline"]').count(), 1, `${where}: inline in a sentence`);
        // Screen readers still get MathML.
        assert.ok((await page.locator('[data-view="statement"] [data-math-preview="block"] math').count()) >= 2, `${where}: MathML kept`);
        // The long lone equation scrolls in its own box, which the keyboard can reach and scroll. The page does not move.
        const longBox = page.locator('[data-view="statement"] [data-math-preview="block"]').nth(1);
        assert.ok(await longBox.evaluate((el) => el.scrollWidth > el.clientWidth), `${where}: the long equation is wider than its box`);
        assert.equal(await longBox.getAttribute("tabindex"), "0");
        assert.equal(await longBox.getAttribute("aria-label"), "Mathematical expression");
        // By keyboard: from the heading, Tab reaches the first display equation and then the long one. Display equations keep
        // the tab stop community equation blocks have always had.
        await page.locator("h1").click();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        assert.ok(await longBox.evaluate((el) => el === document.activeElement), `${where}: Tab reaches the long equation`);
        const ring = await longBox.evaluate((el) => getComputedStyle(el).outlineStyle);
        assert.notEqual(ring, "none", `${where}: a visible focus ring`);
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction((el) => el.scrollLeft > 0, await longBox.elementHandle());
        await noSideways(page, `${where} reader`);
        await axe(page, `${where} reader`);
        if (width === 375 && theme === "light") await page.screenshot({ path: join(process.env.SCREENSHOT_DIR || temp, "centred-reader-375-light.png"), fullPage: true });
        if (width === 1440 && theme === "dark") await page.screenshot({ path: join(process.env.SCREENSHOT_DIR || temp, "centred-reader-1440-dark.png"), fullPage: true });
        await context.close();
        checks++;
      }
      // The editor: the control, its state, the keyboard, and the preview against the reader.
      {
        const { context, page } = await open("editor", width, theme);
        const preview = page.locator('[data-view="preview"]');
        const reader = page.locator('[data-view="reader"]');
        const shape = (loc) => loc.evaluate((el) => Array.from(el.querySelectorAll("[data-math-preview], p")).map((n) => n.tagName === "P" ? `p:${n.textContent.replace(/\s+/g, " ").trim().slice(0, 20)}` : n.getAttribute("data-math-preview")).join("|"));
        assert.equal(await shape(preview), await shape(reader), `${where}: the preview shows what the reader shows`);
        assert.equal(await preview.locator('[data-math-preview="block"]').count(), 1, `${where}: the lone equation is centred in the preview`);

        // Keyboard only: Tab from the text box to the lone equation, Enter opens it.
        const box = page.getByRole("textbox", { name: "Worked solution" });
        await box.focus();
        await page.keyboard.press("Tab");
        assert.match(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""), /^Equation /, `${where}: Tab reaches the equation`);
        await page.keyboard.press("Enter");
        // Enter on a focused equation opens it, as its name says, and adds no line break.
        const panel = page.getByRole("group", { name: "Type your equation" });
        const centre = panel.getByRole("button", { name: "Centre this equation" });
        const keep = panel.getByRole("button", { name: "Keep with the text" });
        await centre.waitFor();
        assert.equal(await panel.getByRole("group", { name: "Equation position" }).count(), 1);
        assert.equal(await centre.getAttribute("aria-pressed"), "true", `${where}: a lone equation starts centred`);
        assert.equal(await keep.getAttribute("aria-pressed"), "false");
        for (const button of [centre, keep]) {
          const b = await button.boundingBox();
          assert.ok(b.width >= 44 && b.height >= 44, `${where}: a 44 by 44 target (${b.width} by ${b.height})`);
          assert.equal(await button.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), 16, `${where}: 16px text`);
        }
        // The maths field takes the cursor once it has loaded. Then on to the control, as Tab from the field would.
        await page.locator('[role="group"] math-field').first().waitFor();
        await page.waitForFunction(() => document.activeElement?.tagName === "MATH-FIELD");
        await keep.focus();
        assert.notEqual(await keep.evaluate((el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow), "none" + "none", `${where}: visible focus`);
        await page.keyboard.press("Space");
        await page.waitForFunction(() => window.__spans[1]?.latex?.startsWith("\\textstyle"));
        assert.equal(await keep.getAttribute("aria-pressed"), "true", `${where}: Keep with the text is pressed`);
        assert.equal(await centre.getAttribute("aria-pressed"), "false");
        assert.equal(await preview.locator('[data-math-preview="block"]').count(), 0, `${where}: kept with the text in the preview`);
        assert.equal(await reader.locator('[data-math-preview="block"]').count(), 0, `${where}: kept with the text for readers`);
        await noSideways(page, `${where} editor`);
        await axe(page, `${where} editor, equation open`);
        await centre.focus();
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => window.__spans[1]?.latex === "Mg\\frac{L}{6}=mgx");
        assert.equal(await centre.getAttribute("aria-pressed"), "true");
        assert.equal(await preview.locator('[data-math-preview="block"]').count(), 1, `${where}: centred again`);
        await page.keyboard.press("Escape");
        await centre.waitFor({ state: "detached" });
        assert.equal(await page.evaluate(() => JSON.stringify(window.__spans)), JSON.stringify([{ kind: "text", text: "Taking moments about the pivot,\n" }, { kind: "math", latex: "Mg\\frac{L}{6}=mgx" }, { kind: "text", text: "\nso the distance is " }, { kind: "math", latex: "x=\\frac L6" }, { kind: "text", text: "." }]), `${where}: back to the stored text it started with`);

        // Kept with the text, closed and opened again: the mark is stored, the choice is shown, and an edit keeps it.
        const lone = box.locator("[data-math-id]").first();
        const openLone = async () => {
          await lone.focus();
          await page.keyboard.press("Enter");
          await centre.waitFor();
          await page.locator('[role="group"] math-field').first().waitFor();
          await page.waitForFunction(() => document.activeElement?.tagName === "MATH-FIELD");
        };
        await openLone();
        await keep.focus();
        await page.keyboard.press("Space");
        await page.waitForFunction(() => window.__spans[1]?.latex === "\\textstyle Mg\\frac{L}{6}=mgx");
        await page.keyboard.press("Escape");
        await centre.waitFor({ state: "detached" });
        assert.equal(await page.evaluate(() => window.__spans[1]?.latex), "\\textstyle Mg\\frac{L}{6}=mgx", `${where}: closing keeps the mark`);
        assert.equal(await reader.locator('[data-math-preview="block"]').count(), 0, `${where}: still kept with the text after closing`);
        await openLone();
        assert.equal(await keep.getAttribute("aria-pressed"), "true", `${where}: reopened, Keep with the text is still pressed`);
        assert.equal(await centre.getAttribute("aria-pressed"), "false");
        assert.equal(await page.locator('[role="group"] math-field').first().evaluate((el) => el.value), "Mg\\frac{L}{6}=mgx", `${where}: the field shows no mark`);
        await page.keyboard.press("End");
        await page.keyboard.type("+1");
        await page.waitForFunction(() => window.__spans[1]?.latex !== "\\textstyle Mg\\frac{L}{6}=mgx");
        await page.keyboard.press("Escape");
        await centre.waitFor({ state: "detached" });
        const edited = await page.evaluate(() => window.__spans[1]?.latex);
        assert.ok(edited.startsWith("\\textstyle ") && edited.endsWith("+1"), `${where}: an edit keeps the mark (${edited})`);
        assert.equal(await reader.locator('[data-math-preview="block"]').count(), 0, `${where}: the edited equation is still kept with the text`);

        // An equation in a sentence offers no position, only how to centre one.
        await box.locator("[data-math-id]").nth(1).click();
        await panel.getByText("To centre this equation, put it on its own line.", { exact: true }).waitFor();
        assert.equal(await panel.getByRole("group", { name: "Equation position" }).count(), 0, `${where}: no choice in a sentence`);
        await page.keyboard.press("Escape");

        // The hints editor offers the same choice for its lone equation.
        const hintKeep = page.getByRole("group", { name: "Hints" }).getByRole("button", { name: "Keep with the text" });
        await hintKeep.focus();
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => window.__hints[0].spans[1].latex === "\\textstyle \\tau_1=\\tau_2");
        assert.equal(await hintKeep.getAttribute("aria-pressed"), "true", `${where}: hint equation kept with the text`);
        // The author still edits the equation without the mark.
        assert.equal(await page.getByLabel("Hints inline equation 2", { exact: true }).inputValue(), "\\tau_1=\\tau_2");
        await noSideways(page, `${where} editor`);
        await axe(page, `${where} editor`);
        if (width === 375 && theme === "dark") await page.screenshot({ path: join(process.env.SCREENSHOT_DIR || temp, "centred-editor-375-dark.png"), fullPage: true });
        await context.close();
        checks++;
      }
    }
  }
  assert.deepEqual(errors, [], "no page errors");
  console.log(`centred equations: ${checks} views checked at 375 and 1440, light and dark. Gaps around display equations: ${Math.min(...gaps.filter((g) => g !== null))} to ${Math.max(...gaps.filter((g) => g !== null))}px`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
