// Simple More options in real Chromium, against the real SimpleEditor with an in-memory draft (no API, no database).
// Checks the answer box never unmounts while it is typed in or cleared, the hand-graded choice, the default
// tolerances after switching modes, the locked symbol name and 16px text inside More options.
// Run: node --import tsx tests/simple-options.browser.mjs   (CHROMIUM_PATH optional)
import assert from "node:assert/strict";
import { autoConfirm, setConfirmMode, confirmsAsked } from "./confirm-sheet.mjs";
import { barStatus, goStep, studioBar } from "./studio-steps.helpers.mjs";
import axeSettle from "./axe-settle.cjs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { default: AxeBuilder } = browserTools("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-simple-options-"));
let browser, server;
try {
  await build({
    entryPoints: ["tests/simple-options-harness.tsx"], outfile: join(temp, "bundle.js"), bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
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
    res.end('<!doctype html><html lang="en" class="dark"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Simple options test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  let checks = 0;
  const errors = [];
  // The author's PDF choice for the harness problem in this tab. A session of [FILES_KEY, "files"] opens PDF mode.
  const FILES_KEY = "physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001";
  // The editor opens on Question. Most checks here are about the answer box and the part's More options, on Answer.
  async function open(state = "draft", { fixture = "", width = 1000, extra = "", session = null, step = "Answer" } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 1200 } });
    // The author's view choice in this tab, which wins over the mode the saved problem opens in.
    if (session) await context.addInitScript(([k, v]) => sessionStorage.setItem(k, v), session);
    const page = await context.newPage();
    page.on("pageerror", (e) => { errors.push(e.message); if (process.env.DEBUG_ERRORS) console.error(e.message.slice(0, 300)); });
    await autoConfirm(page);
    await page.goto(`${origin}/?state=${state}${fixture ? `&fixture=${fixture}` : ""}${extra}`);
    await (extra ? page.locator("#simple-title") : page.locator('math-field[id$="-a"]').first()).waitFor({ state: "attached" });
    // PDF mode has no steps.
    if (await page.getByRole("navigation", { name: "Steps" }).count()) await goStep(page, step);
    return { context, page };
  }
  const key = (page) => page.evaluate(() => window.__draft.privateParts[0].key);
  const boxFocused = (page) => page.evaluate(() => document.activeElement?.tagName === "MATH-FIELD");
  const moreOptions = async (page) => { const s = page.locator('[data-studio-step]:not([hidden]) summary[aria-label="More options"]'); if (!(await s.evaluate((el) => el.parentElement.open))) await s.click(); };
  const answerType = (page) => page.getByLabel("Answer type", { exact: true });
  // Trying to publish: with nothing left on the server, Publish on Review. Otherwise the bar's item for what is left,
  // which opens its step and focuses its field the way Publish used to.
  const publish = async (page, item) => {
    // The files view keeps its own Publish button.
    if (!(await studioBar(page).count())) return page.getByRole("button", { name: /^Publish/ }).last().click();
    const status = await barStatus(page);
    if (status === "Ready to publish") {
      await goStep(page, "Review");
      await page.getByRole("button", { name: /^Publish/ }).last().click();
      return;
    }
    const toggle = studioBar(page).getByRole("button", { name: status, exact: true });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    const items = studioBar(page).getByRole("listitem").getByRole("button");
    await (item ? items.filter({ hasText: item }) : items).first().click();
  };

  // 1. Clearing the box keeps the box, on a draft and on a published problem, and Publish asks for the answer.
  for (const state of ["draft", "published"]) {
    const { context, page } = await open(state);
    const box = await page.locator('math-field[id$="-a"]').elementHandle();
    await page.locator('math-field[id$="-a"]').click();
    await page.keyboard.type("9.8");
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.kind === "numeric");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    // A cleared box goes back to the default: an expression with no answer yet, never hand-grading.
    await page.waitForFunction(() => window.__draft.privateParts[0].key === null && window.__draft.content.sections[0].parts[0].answerMode === "expression");
    assert.equal(await box.evaluate((el) => el.isConnected), true, `${state}: the box stays mounted after it is cleared`);
    assert.equal(await boxFocused(page), true, `${state}: focus stays in the box`);
    assert.equal(await page.getByText("Students explain this part and nothing is checked automatically.").count(), 0);
    // Phase 9a: the explain button and its sentence are gone. The choice is in the answer type list.
    assert.equal(await page.getByRole("button", { name: "Students explain, no automatic check" }).count(), 0, `${state}: no explain button`);
    assert.equal(await page.getByText("Publish needs a final answer here.").count(), 0, `${state}: no sentence about it`);
    // The box was typed in, so Simple asks for the answer next to it.
    await page.getByRole("alert").filter({ hasText: "Add the final answer." }).waitFor();
    // Picking hand-grading in the list clears the message, and the inverse brings the box back with focus.
    await moreOptions(page);
    assert.equal(await answerType(page).inputValue(), "expression", `${state}: the list shows Expression`);
    await answerType(page).selectOption({ label: "Students explain, no automatic check" });
    await page.getByText("Students explain this part and nothing is checked automatically.").waitFor();
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.kind === "manual");
    assert.equal(await page.getByRole("alert").filter({ hasText: "Add the final answer." }).count(), 0, `${state}: marked parts publish`);
    await page.getByRole("button", { name: "Type a final answer instead" }).click();
    await page.locator('math-field[id$="-a"]').waitFor();
    await page.waitForFunction(() => document.activeElement?.tagName === "MATH-FIELD");
    await page.waitForFunction(() => window.__draft.privateParts[0].key === null, null, { timeout: 5000 });
    assert.equal(await answerType(page).inputValue(), "expression", `${state}: back to Expression`);
    checks++;
    await context.close();
  }

  // 1b. A cleared answer has no answer yet, so the server asks for it too: the bar counts it on Answer, and its item
  // opens Answer, shows the message and puts focus in the box.
  for (const state of ["draft", "published"]) {
    const { context, page } = await open(state, { extra: "&ready=1" });
    // A saved answer opens as a plain box until it is edited.
    const answerBox = page.locator('[data-simple-field^="a:"]').getByRole("textbox").first();
    await answerBox.fill("");
    await page.waitForFunction(() => window.__draft.privateParts[0].key === null);
    await goStep(page, "Details");
    await page.getByLabel(/I wrote this problem and I'm happy to share it on Physcratic/).check();
    for (let i = 0; i < 50 && (await barStatus(page)) !== "1 thing left"; i++) await page.waitForTimeout(100);
    assert.equal(await barStatus(page), "1 thing left", `${state}: the missing answer is counted`);
    await publish(page, "Answer");
    await page.getByRole("heading", { level: 2, name: "Answer", exact: true }).waitFor();
    await page.getByRole("alert").filter({ hasText: "Add the final answer." }).waitFor();
    await page.waitForFunction(() => Boolean(document.activeElement?.closest('[data-simple-field^="a:"]')), null, { timeout: 5000 });
    checks++;
    await context.close();
  }

  // 2. Expression picked in More options: the box keeps the answer while it is typed, with focus.
  {
    const { context, page } = await open();
    await moreOptions(page);
    // A new part is already an expression. Picking it again keeps the default, with no answer yet.
    assert.equal(await answerType(page).inputValue(), "expression", "a new part is an expression");
    await answerType(page).selectOption("expression");
    assert.deepEqual(await confirmsAsked(page), [], "nothing was configured, so no confirm");
    await page.waitForFunction(() => window.__draft.privateParts[0].key === null && window.__draft.content.sections[0].parts[0].answerMode === "expression");
    const box = await page.locator('math-field[id$="-a"]').elementHandle();
    await page.locator('math-field[id$="-a"]').click();
    for (const ch of "x+1") {
      await page.keyboard.type(ch);
      assert.equal(await box.evaluate((el) => el.isConnected), true, `box mounted after ${ch}`);
      assert.equal(await boxFocused(page), true, `focus kept after ${ch}`);
      assert.equal(await page.getByLabel("Expected expression").count(), 0, "the panel never takes over the expected expression");
    }
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.expected === "x+1");
    // The symbol name is locked, and add or remove is not offered.
    const symbol = page.getByLabel("Symbol", { exact: true });
    assert.equal(await symbol.getAttribute("readonly"), "");
    assert.equal(await page.getByRole("button", { name: /Add variable|Remove variable/ }).count(), 0);
    // Exactly one worked solution editor.
    assert.equal(await page.locator("p").filter({ hasText: /^Worked solution/ }).count(), 1);
    // Every piece of text inside More options is at least 16px.
    const small = await page.locator('[data-studio-step]:not([hidden]) summary[aria-label="More options"] + div').evaluate((root) => {
      const out = [];
      for (const el of root.querySelectorAll("*")) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName);
        if (own && el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 16) out.push(`${el.tagName} ${getComputedStyle(el).fontSize} ${el.textContent.trim().slice(0, 30)}`);
      }
      return out;
    });
    assert.deepEqual(small, []);
    checks++;
    await context.close();
  }

  // 3. Students explain, then Numeric, then 3e8 in the box: the box's default tolerances.
  {
    const { context, page } = await open();
    await moreOptions(page);
    await answerType(page).selectOption("manual");
    await page.getByText("Students explain this part and nothing is checked automatically.").waitFor();
    await answerType(page).selectOption("numeric");
    await page.locator('math-field[id$="-a"]').waitFor();
    await page.locator('math-field[id$="-a"]').click();
    await page.keyboard.type("3e8");
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.value === 3e8);
    const k = await key(page);
    assert.deepEqual({ absTol: k.absTol, relTol: k.relTol }, { absTol: 1e-9, relTol: 0.01 });
    checks++;
    await context.close();
  }

  // 4. Problem-level More options: closed by default, opens by itself for saved sections, Unpublish only when published.
  const whole = (page) => page.locator('summary[aria-label="More options for the whole problem"]');
  const isOpen = (page) => whole(page).evaluate((el) => el.parentElement.open);
  {
    const { context, page } = await open("draft", { step: "Details" });
    assert.equal(await isOpen(page), false, "closed on a new problem");
    assert.equal(await page.getByRole("navigation", { name: "Sections outline" }).count(), 0, "no outline with one section");
    await whole(page).click();
    assert.equal(await page.getByRole("button", { name: "Unpublish problem" }).count(), 0, "not published, no Unpublish");
    await page.getByRole("button", { name: "Add a section" }).click();
    await page.getByRole("navigation", { name: "Sections outline" }).waitFor();
    assert.equal(await page.evaluate(() => window.__draft.content.sections.length), 2);
    checks++;
    await context.close();
  }
  {
    const { context, page } = await open("published", { fixture: "saved", step: "Details" });
    assert.equal(await isOpen(page), true, "opens by itself with saved sections and a tag");
    assert.equal(await page.getByRole("navigation", { name: "Sections outline" }).count(), 1);
    await page.getByRole("button", { name: "Unpublish problem" }).click();
    assert.equal(await page.evaluate(() => window.__unpublished), 1);
    checks++;
    await context.close();
  }

  // 5. At 390px nothing inside the problem-level More options is a target under 44px or text under 16px, in every state it can be in.
  const optionsAlert = (page) => page.locator("#simple-options-problem-error");
  const focused = (page) => page.evaluate(() => ({ id: document.activeElement?.id, role: document.activeElement?.getAttribute("role"), text: document.activeElement?.textContent }));
  for (const [label, state, extra, attempt] of [
    ["draft", "draft", "", false],
    ["published", "published", "", false],
    ["published, an image with no description", "published", "&image=single&ready=1", true],
    ["draft, thirty-one method tags", "draft", "&tags=many&ready=1", true],
    ["draft, a repeated method tag", "draft", "&tags=repeat&ready=1", true],
    ["published, shared setup blocks", "published", "&context=1&ready=1", false],
  ]) {
    const { context, page } = await open(state, { fixture: "saved", width: 390, extra, step: "Details" });
    if (attempt) { await publish(page); await optionsAlert(page).waitFor(); }
    const found = await page.locator('summary[aria-label="More options for the whole problem"]').evaluate((summary) => {
      const root = summary.parentElement;
      const out = [];
      for (const el of root.querySelectorAll("*")) {
        if (!el.getClientRects().length) continue;
        const style = getComputedStyle(el);
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName) && el.type !== "checkbox" && el.type !== "radio";
        // An exponent or a subscript is smaller than its equation by design, so an equation is judged by its own base size.
        const base = el.closest(".katex") ?? el.closest("math");
        const size = parseFloat(getComputedStyle(base ?? el).fontSize);
        if (own && size < 16) out.push(`text ${size}px ${el.tagName} ${el.textContent.trim().slice(0, 30)}`);
        if (el.matches("a[href],button,select,textarea,input:not([type=hidden]),summary,[role=button]")) {
          const box = (el.matches("input[type=checkbox],input[type=radio]") ? el.closest("label") ?? el : el).getBoundingClientRect();
          if (box.height < 43.5) out.push(`target ${Math.round(box.height)}px ${el.tagName} ${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)}`);
          if (!el.textContent.trim() && el.tagName === "BUTTON" && box.width < 43.5) out.push(`narrow ${Math.round(box.width)}px ${el.getAttribute("aria-label")}`);
        }
      }
      return out;
    });
    assert.deepEqual(found, [], `${label}: small text or targets in More options`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: no sideways scroll`);
    checks++;
    await context.close();
  }

  // 6. A publish error that belongs inside More options opens it again, even after the author closed it, and focus lands on the error.
  {
    const { context, page } = await open("draft", { fixture: "saved", extra: "&image=undescribed&ready=1", step: "Details" });
    assert.equal(await isOpen(page), true, "saved content opens it");
    await whole(page).click();
    assert.equal(await isOpen(page), false, "the author can close it, even with saved content");
    await publish(page);
    await page.getByRole("alert").filter({ hasText: "Describe each image in the shared setup and sections" }).first().waitFor();
    assert.equal(await isOpen(page), true, "the error opened it");
    const first = await focused(page);
    assert.equal(first.id, "simple-options-problem-error", "focus is on the error, not the first field in More options");
    assert.equal(first.role, "alert", "the focused line is exposed as an alert");
    assert.match(first.text, /Describe each image in the shared setup and sections/);
    assert.equal(await page.getByRole("alert").filter({ hasText: "Describe each image in the shared setup" }).first().isVisible(), true);
    // A second Publish with it already open moves focus back to the error.
    await page.locator("#simple-title").focus();
    await publish(page);
    await page.waitForFunction(() => document.activeElement?.id === "simple-options-problem-error");
    assert.equal(await isOpen(page), true);
    assert.equal(await optionsAlert(page).count(), 1, "one error line, not one per attempt");
    checks++;
    await context.close();
  }

  // 7. Auto-open happens once per Publish attempt. Closing it and typing elsewhere never opens it again.
  {
    const { context, page } = await open("draft", { fixture: "saved", extra: "&tags=repeat&ready=1", step: "Details" });
    assert.equal(await isOpen(page), true, "saved sections and tags open it when the problem loads");
    await whole(page).click();
    await publish(page);
    await optionsAlert(page).waitFor();
    assert.equal(await isOpen(page), true, "Publish opened it");
    assert.equal((await focused(page)).id, "simple-options-problem-error");
    await whole(page).click();
    assert.equal(await isOpen(page), false);
    // Clearing the title hides the rights error under the title error. One letter brings it back. It must not open.
    await page.locator("#simple-title").fill("");
    await page.locator("#simple-title").pressSequentially("A");
    await page.waitForTimeout(400);
    assert.equal(await isOpen(page), false, "typing a title did not reopen it");
    assert.equal(await optionsAlert(page).isVisible(), false, "the error waits inside the closed section");
    await publish(page);
    await optionsAlert(page).waitFor();
    assert.equal(await isOpen(page), true, "the next Publish opens it again");
    checks++;
    await context.close();
  }

  // 8. One section holding an image with no description: the error names it and the field is there. PDF mode shows sections this way.
  {
    const { context, page } = await open("draft", { extra: "&image=single&ready=1", step: "Details", session: [FILES_KEY, "files"] });
    assert.equal(await isOpen(page), true, "a section with shared text opens it");
    assert.equal(await page.getByRole("navigation", { name: "Sections outline" }).count(), 0, "one section has no outline");
    await publish(page);
    await optionsAlert(page).waitFor();
    assert.equal((await focused(page)).id, "simple-options-problem-error");
    const alt = page.getByLabel("Section 1 context image 1 alt text", { exact: true });
    await alt.waitFor();
    await alt.fill("A ramp");
    await page.waitForFunction(() => window.__draft.content.sections[0].blocks[0].alt === "A ramp");
    await publish(page);
    await page.waitForTimeout(200);
    assert.equal(await optionsAlert(page).count(), 0, "described, so the error is gone");
    assert.equal(await page.getByRole("button", { name: "Delete section 1", exact: true }).count(), 0, "the only section cannot be deleted");
    checks++;
    await context.close();
  }

  // 8b. Reopening a saved problem, draft or published, opens it in the mode it was written in. Pictures and a solution PDF
  // belong to the steps too. Only a statement PDF opens PDF mode.
  for (const [extra, pdf] of [["&image=single", false], ["&blocks=1", false], ["&blocks=1&solutionpdf=1", false], ["&statementpdf=1", true], ["&blocks=1&statementpdf=1", true]]) {
    for (const state of ["draft", "published"]) {
      const { context, page } = await open(state, { extra, step: "Details" });
      const steps = await page.getByRole("navigation", { name: "Steps" }).count();
      assert.equal(steps > 0, !pdf, `${state}${extra}: ${pdf ? "PDF mode has no steps" : "the steps are shown"}`);
      const summary = page.locator('summary[aria-label="More options for the whole problem"]');
      if (!(await summary.evaluate((el) => el.parentElement.open))) await summary.click();
      assert.equal(await page.getByLabel("Upload PDFs instead", { exact: true }).isChecked(), pdf, `${state}${extra}: Upload PDFs instead`);
      checks++;
      await context.close();
    }
  }

  // 9. Each problem is shown once, with the real list of server messages passed in, not an empty one.
  for (const [name, extra, simple, server] of [
    ["a repeated method tag", "&tags=repeat", "Each method tag can only be used once, in More options.", "Duplicate tags"],
    ["thirty-one method tags", "&tags=many", "Check the method tags in More options.", "Too big"],
    ["a repeated topic", "&topics=repeat", "A topic is listed twice.", "Duplicate tags"],
    ["an image with no description", "&image=single", "Describe each image in the shared setup and sections, in More options.", "Every image requires descriptive alternative text"],
  ]) {
    // A section picture shows in PDF mode, which this problem was written in.
    const { context, page } = await open("draft", { extra: `${extra}&ready=1`, step: "Details", session: extra === "&image=single" ? [FILES_KEY, "files"] : null });
    await publish(page);
    await page.getByText(simple, { exact: false }).first().waitFor();
    assert.equal(await page.getByText(server, { exact: false }).count(), 0, `${name}: the server's wording is not shown beside Simple's`);
    checks++;
    await context.close();
  }

  // 10. The shared setup holds only what the main question does not. Editing it and closing leave the main question's block as it was.
  {
    const { context, page } = await open("draft", { fixture: "saved", extra: "&context=1&ready=1", step: "Details" });
    assert.equal(await isOpen(page), true, "extra shared setup opens it");
    const shared = page.locator('section[aria-labelledby="simple-setup-h"]');
    assert.equal(await shared.locator("textarea").count(), 2, "the equation and the second text block, not the main question");
    const before = await page.evaluate(() => structuredClone(window.__draft.content.context));
    await shared.getByLabel("Shared setup blocks text 2", { exact: true }).fill("Edited shared");
    await page.waitForFunction(() => window.__draft.content.context[2]?.spans?.[0]?.text === "Edited shared");
    await whole(page).click();
    await whole(page).click();
    const after = await page.evaluate(() => structuredClone(window.__draft.content.context));
    assert.deepEqual(after[0], before[0], "the main question's text block is identical");
    assert.deepEqual(after[1], before[1], "the equation is where it was");
    assert.equal(after.length, 3);
    checks++;
    await context.close();
  }

  // 11. The text this fix adds reaches 4.5:1 in the dark and the light theme, measured on the painted colours.
  {
    const { context, page } = await open("draft", { fixture: "saved", extra: "&topics=repeat&image=single&ready=1", step: "Details", session: [FILES_KEY, "files"] });
    await publish(page, /Describe each image/);
    await optionsAlert(page).waitFor();
    for (const theme of ["dark", "light"]) {
      await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
      const rows = await page.evaluate(() => {
        const paint = (css) => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); c.clearRect(0, 0, 1, 1); c.fillStyle = css; c.fillRect(0, 0, 1, 1); const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
        const back = (el) => { let under = [255, 255, 255]; const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(n); for (const n of chain) { const [r, g, b, a] = paint(getComputedStyle(n).backgroundColor); if (a > 0) under = under.map((u, i) => u * (1 - a) + [r, g, b][i] * a); } return under; };
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const ratio = (el) => { const [r, g, b] = paint(getComputedStyle(el).color); const a = lum([r, g, b]), c = lum(back(el)); return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); };
        const targets = { "the error for the whole problem": "#simple-options-problem-error", "the topic error": '[data-simple-field="topics"] [role=alert] span', "the shared setup hint": 'section[aria-labelledby="simple-setup-h"] > p', "the section hint": 'section[aria-labelledby="simple-sections-h"] > p' };
        return Object.entries(targets).map(([name, selector]) => { const el = document.querySelector(selector); return [name, el ? Math.round(ratio(el) * 100) / 100 : 0]; });
      });
      for (const [name, value] of rows) assert.ok(value >= 4.5, `${theme}: ${name} is ${value}:1`);
    }
    checks++;
    await context.close();
  }
  // 12. Every block type can be edited in Simple at 390px, in the groups under More options, and opening and closing them changes nothing.
  {
    const { context, page } = await open("draft", { width: 390, extra: "&blocks=1", session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"] });
    const draftNow = () => page.evaluate(() => structuredClone({ content: window.__draft.content, privateParts: window.__draft.privateParts }));
    const untouched = await draftNow();
    const kinds = (blocks) => blocks.map((b) => b.kind);
    const group = (name) => page.locator("details", { has: page.locator("summary", { hasText: name }) }).last();
    const closed = async (name) => (await group(name).evaluate((el) => el.open)) === false;
    // The part's More options is split across the steps: the question group on Question, the solution group on Worked solution.
    // Both groups are closed until opened, and each one is named for its part. On any one step no two More options labels are the same.
    const partOptions = () => page.locator('[data-studio-step]:not([hidden]) summary[aria-label^="More options for part a"]');
    assert.equal(await closed("More question blocks for part a"), true, "the question group starts closed");
    assert.equal(await closed("More worked solution blocks for part a"), true, "the solution group starts closed");
    assert.equal(await page.locator('[data-studio-step="question"] summary', { hasText: "More question blocks for part a" }).count(), 1, "the question group is on Question");
    assert.equal(await page.locator('[data-studio-step="worked-solution"] summary', { hasText: "More worked solution blocks for part a" }).count(), 1, "the solution group is on Worked solution");
    const perStep = await page.evaluate(() => [...document.querySelectorAll("[data-studio-step]")].map((step) => [...step.querySelectorAll("summary")].map((el) => el.textContent.trim()).filter((t) => t.startsWith("More options"))));
    for (const labels of perStep) assert.equal(new Set(labels).size, labels.length, `no two More options labels are the same on a step: ${labels.join(" | ")}`);
    await goStep(page, "Worked solution");
    await partOptions().click();
    await page.getByText("More worked solution blocks for part a (3)", { exact: true }).waitFor();
    await group("More worked solution blocks for part a").locator("summary").click();
    await goStep(page, "Question");
    await partOptions().click();
    await page.getByText("More question blocks for part a (3)", { exact: true }).waitFor();
    await group("More question blocks for part a").locator("summary").click();
    await page.getByText("More question blocks for part a (3)", { exact: true }).click();
    await page.getByText("More question blocks for part a (3)", { exact: true }).click();
    assert.deepEqual(await draftNow(), untouched, "opening and closing the groups changes no block");
    const question = group("More question blocks for part a");
    const solution = group("More worked solution blocks for part a");
    const partA = () => page.evaluate(() => window.__draft.content.sections[0].parts[0].blocks);
    const before = await partA();
    // Edit a text block, an equation and a picture of the question.
    await question.getByLabel("Part a question text 2", { exact: true }).fill("Edited extra a");
    await page.waitForFunction(() => window.__draft.content.sections[0].parts[0].blocks[3].spans[0].text === "Edited extra a");
    await question.getByLabel("Part a question image 3 alt text", { exact: true }).fill("Edited alt");
    await question.getByLabel("Part a question image 3 caption", { exact: true }).fill("Edited caption");
    await page.waitForFunction(() => { const b = window.__draft.content.sections[0].parts[0].blocks[4]; return b.alt === "Edited alt" && b.caption === "Edited caption"; });
    const equation = question.getByLabel("Part a question equation 1", { exact: true });
    await equation.waitFor();
    let now = await partA();
    assert.deepEqual(now[0], before[0], "the question text is identical");
    assert.deepEqual(now[1], before[1], "the first picture is identical");
    assert.deepEqual(now[2], before[2], "the equation is identical until it is edited");
    // Move the text block up, then remove the picture, then add a text block and an equation.
    await question.getByRole("button", { name: "Move Part a question block 2 up", exact: true }).click();
    now = await partA();
    assert.deepEqual(kinds(now), ["text", "image", "text", "math", "image"], "the text moved above the equation, the question's own blocks stayed");
    await question.getByRole("button", { name: "Move Part a question block 1 down", exact: true }).click();
    await question.getByRole("button", { name: "Delete Part a question block 3", exact: true }).click();
    now = await partA();
    assert.deepEqual(kinds(now), ["text", "image", "math", "text"], "the picture is gone");
    await question.getByRole("button", { name: /Add text to part a question/ }).click();
    await question.getByRole("button", { name: /Add equation to part a question/ }).click();
    now = await partA();
    assert.deepEqual(kinds(now), ["text", "image", "math", "text", "text", "math"], "a text block and an equation were added at the end");
    await page.getByText("More question blocks for part a (4)", { exact: true }).waitFor();
    // The worked solution: edit a caption, move and remove, and the first text is left alone.
    await goStep(page, "Worked solution");
    const solutionBefore = await page.evaluate(() => window.__draft.privateParts[0].solution);
    await solution.getByLabel("Part a more solution image 2 caption", { exact: true }).fill("New solution caption");
    await page.waitForFunction(() => window.__draft.privateParts[0].solution[2].caption === "New solution caption");
    await solution.getByRole("button", { name: "Move Part a more solution block 3 up", exact: true }).click();
    let sol = await page.evaluate(() => window.__draft.privateParts[0].solution);
    assert.deepEqual(sol.map((b) => b.kind), ["text", "math", "text", "image"], "the last text moved above the picture");
    assert.deepEqual(sol[0], solutionBefore[0], "the worked solution's own text is identical");
    await solution.getByRole("button", { name: "Delete Part a more solution block 1", exact: true }).click();
    sol = await page.evaluate(() => window.__draft.privateParts[0].solution);
    assert.equal(sol.length, 3);
    assert.deepEqual(sol[0], solutionBefore[0]);
    // The caption of the main picture and of the part's first picture, closed when empty and open when there is one. They are on Question.
    await goStep(page, "Question");
    const main = page.locator('section[data-tour="studio-main"]');
    assert.equal(await main.locator("details", { has: page.locator("summary", { hasText: "Caption" }) }).evaluate((el) => el.open), true, "a caption that exists is shown");
    await main.getByLabel("Caption for the main question", { exact: true }).fill("Figure 2");
    await page.waitForFunction(() => window.__draft.content.context[1].caption === "Figure 2");
    const ctx = await page.evaluate(() => window.__draft.content.context);
    assert.deepEqual(kinds(ctx), ["text", "image", "math"], "the main picture's other fields are kept");
    // 44px targets and 16px text in the part's More options on every step it is on, no sideways scroll.
    const found = [];
    for (const name of ["Question", "Answer", "Worked solution"]) {
      await goStep(page, name);
      if (!(await partOptions().evaluate((el) => el.parentElement.open))) await partOptions().click();
      found.push(...(await partOptions().evaluate((summary) => {
      const out = [];
      for (const el of summary.parentElement.querySelectorAll("*")) {
        if (!el.getClientRects().length) continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName) && el.type !== "checkbox" && el.type !== "radio";
        const base = el.closest(".katex") ?? el.closest("math");
        const size = parseFloat(getComputedStyle(base ?? el).fontSize);
        if (own && size < 16) out.push(`text ${size}px ${el.tagName} ${el.textContent.trim().slice(0, 30)}`);
        if (el.matches("button,select,textarea,input:not([type=hidden]),summary")) {
          const box = el.getBoundingClientRect();
          if (box.height < 43.5) out.push(`target ${Math.round(box.height)}px ${el.tagName} ${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)}`);
        }
      }
      return out;
    })).map((line) => `${name}: ${line}`));
    }
    assert.deepEqual(found, [], "small text or targets in the part's More options");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no sideways scroll");
    checks++;
    await context.close();
  }

  // 12b. In the files view the question's extra text and equations are under its pictures, and no picture has two editors.
  {
    const { context, page } = await open("draft", { width: 390, extra: "&blocks=1", session: [FILES_KEY, "files"] });
    const untouched = await page.evaluate(() => structuredClone(window.__draft.content));
    await page.getByText("More question blocks for part a (2)", { exact: true }).click();
    await page.getByLabel("Part a question text 2", { exact: true }).fill("Edited in files view");
    await page.waitForFunction(() => window.__draft.content.sections[0].parts[0].blocks[3].spans[0].text === "Edited in files view");
    const after = await page.evaluate(() => window.__draft.content.sections[0].parts[0].blocks);
    for (const i of [0, 1, 2, 4]) assert.deepEqual(after[i], untouched.sections[0].parts[0].blocks[i], `block ${i} is identical`);
    // One editor for each picture: the description of every picture is in exactly one box, and the group has no upload.
    const alts = await page.evaluate(() => ["Diagram a", "Extra picture a"].map((alt) => [...document.querySelectorAll("input")].filter((el) => el.value === alt && el.getClientRects().length).length));
    assert.deepEqual(alts, [1, 1], "each picture has one description box");
    const group = page.locator("details", { has: page.locator("summary", { hasText: "More question blocks for part a" }) }).last();
    assert.equal(await group.locator('input[type="file"]').count(), 0, "the group cannot add a picture");
    assert.equal(await group.getByText(/Image \d/).count(), 0, "the group lists no picture");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no sideways scroll");
    checks++;
    await context.close();
  }

  // 12c. A step that would put an extra text block above the question's text is disabled, and the question stays the question.
  {
    const { context, page } = await open("draft", { width: 390, extra: "&blocks=1&order=1", session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"], step: "Question" });
    await page.locator('[data-studio-step]:not([hidden]) summary[aria-label^="More options for part a"]').click();
    const group = page.locator("details", { has: page.locator("summary", { hasText: "More question blocks for part a" }) }).last();
    await group.locator("summary").click();
    assert.equal(await group.getByRole("button", { name: "Move Part a question block 2 up", exact: true }).isDisabled(), true, "the extra text cannot go above the question");
    assert.equal(await group.getByRole("button", { name: "Move Part a question block 1 down", exact: true }).isDisabled(), true, "and the equation cannot go below it");
    const read = () => page.evaluate(() => window.__draft.content.sections[0].parts[0].blocks.map((b) => b.spans?.[0]?.text ?? b.latex));
    assert.deepEqual(await read(), ["x=1", "QUESTION", "extra text"]);
    // Removing the equation above the question does not put the extra text in front of it.
    await group.getByRole("button", { name: "Delete Part a question block 1", exact: true }).click();
    assert.deepEqual(await read(), ["QUESTION", "extra text"], "the question is still first");
    checks++;
    await context.close();
  }

  // 12d. Opening a draft that has every block type, in either view, and saving it with and without an edit leaves the saved content equal to the original.
  for (const [view, session] of [["text view", ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"]], ["files view", [FILES_KEY, "files"]]]) {
    const { context, page } = await open("draft", { width: 390, extra: "&blocks=2", session });
    await page.waitForTimeout(600);
    const same = async (what) => {
      const [saved, original] = await page.evaluate(() => [window.__saved(), window.__original]);
      assert.deepEqual(saved, original, `${view}: ${what}`);
    };
    await same("opened and saved");
    await page.evaluate(() => window.__noopEdit());
    await same("after an edit that changes nothing");
    if (view === "text view") await page.locator('[data-studio-step]:not([hidden]) summary[aria-label^="More options for part a"]').click();
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    await page.waitForTimeout(300);
    await same("with every group open");
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = false; }));
    await page.evaluate(() => window.__noopEdit());
    await same("with every group closed again");
    checks++;
    await context.close();
  }

  // 12e. The More options summary on each step counts the extra blocks that step holds, for several parts and for one,
  // and says nothing when there are none.
  {
    const { context, page } = await open("draft", { width: 390, extra: "&blocks=1", session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"], step: "Question" });
    const on = (step, name) => page.locator(`[data-studio-step="${step}"] summary[aria-label="${name}"]`);
    await on("question", "More options for part a (3 more blocks)").waitFor();
    await on("worked-solution", "More options for part a (3 more blocks)").waitFor({ state: "attached" });
    await on("answer", "More options for part a").waitFor({ state: "attached" });
    for (const step of ["question", "answer", "worked-solution"]) await on(step, "More options for part b").waitFor({ state: "attached" });
    assert.equal(await on("question", "More options for part a (3 more blocks)").innerText(), "More options for part a (3 more blocks)", "the visible words are the name");
    await context.close();
    const one = await open("draft", { width: 390, extra: "&blocks=1&single=1", session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"] });
    await one.page.locator('[data-studio-step="question"] summary[aria-label="More options (3 more blocks)"]').waitFor({ state: "attached" });
    await one.page.locator('[data-studio-step="worked-solution"] summary[aria-label="More options (3 more blocks)"]').waitFor({ state: "attached" });
    await one.context.close();
    const none = await open("draft", { width: 390 });
    await none.page.locator('[data-studio-step]:not([hidden]) summary[aria-label="More options"]').waitFor();
    await none.context.close();
    checks++;
  }

  // 12f. While the problem is not saved yet, the groups cannot upload a picture, and the caption fields have one name each.
  {
    const { context, page } = await open("draft", { width: 390, extra: "&blocks=1&provisional=1", session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"] });
    await page.locator('[data-studio-step]:not([hidden]) summary[aria-label^="More options for part a"]').click();
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    const files = page.locator('details:has(> summary:text-matches("More (question|worked solution) blocks")) input[type="file"]');
    const n = await files.count();
    assert.ok(n >= 2, `the groups have upload controls (${n})`);
    for (let i = 0; i < n; i++) assert.equal(await files.nth(i).isDisabled(), true, `upload ${i} is disabled while the problem is not saved`);
    await context.close();
    const saved = await open("draft", { width: 390, extra: "&blocks=1", session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "text"] });
    await saved.page.locator('[data-studio-step]:not([hidden]) summary[aria-label^="More options for part a"]').click();
    await saved.page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    const enabled = saved.page.locator('details:has(> summary:text-matches("More (question|worked solution) blocks")) input[type="file"]');
    assert.equal(await enabled.first().isDisabled(), false, "and enabled once it is");
    // Every caption input in the whole problem, on every step and in every group, has its own name.
    const names = await saved.page.evaluate(() => [...document.querySelectorAll("[data-studio-step] input")].map((el) => el.getAttribute("aria-label") || (el.labels?.[0]?.textContent ?? "")).filter((t) => /^Caption/.test(t)));
    assert.equal(new Set(names).size, names.length, `each caption input has its own name: ${names.join(" | ")}`);
    assert.ok(names.includes("Caption for the main question") && names.includes("Caption for part a"));
    await saved.context.close();
    checks++;
  }

  // 13. The only section can be given a title and shared text without adding a second section first.
  {
    const { context, page } = await open("draft", { width: 390, step: "Details" });
    await page.locator('summary[aria-label="More options for the whole problem"]').click();
    assert.equal(await page.getByLabel("Section 1 title", { exact: true }).count(), 0, "the empty only section shows no fields");
    await page.getByRole("button", { name: "Give the section a title or shared text", exact: true }).click();
    await page.getByLabel("Section 1 title", { exact: true }).fill("Setup");
    await page.waitForFunction(() => window.__draft.content.sections[0].title === "Setup");
    await page.getByRole("button", { name: /Add text to section 1 context/ }).click();
    await page.waitForFunction(() => window.__draft.content.sections[0].blocks.length === 1);
    checks++;
    await context.close();
  }
  // 14. The rights are the tick only. Saved wording of the author's own is plain text, publishes as saved, and is swapped for the
  // tick through the confirm sheet. Opening such a draft changes nothing in it. At 375 and 1440, with axe.
  const axe = async (page, label, include) => {
    const builder = new AxeBuilder({ page });
    if (include) builder.include(include);
    const violations = (await builder.analyze()).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
    assert.deepEqual(violations, [], `${label}: axe`);
  };
  const noWordingControl = async (page, label) => {
    await page.locator('summary[aria-label="More options for the whole problem"]').evaluate((el) => { el.parentElement.open = true; });
    for (const name of ["Rights declaration", "Content provenance", "Source / permission reference"]) assert.equal(await page.getByLabel(name).count(), 0, `${label}: no ${name}`);
    assert.equal(await page.getByText("Source and rights in your own words").count(), 0, `${label}: no own wording section`);
  };
  for (const width of [375, 1440]) {
    {
      const { context, page } = await open("draft", { width, extra: "&ready=1", step: "Details" });
      await noWordingControl(page, `${width} new`);
      const tick = page.getByRole("checkbox", { name: "I wrote this problem and I'm happy to share it on Physcratic." });
      await tick.check();
      await page.waitForFunction(() => window.__draft.content.provenance.rightsDeclaration === "I wrote this problem and I'm happy to share it on Physcratic.");
      await axe(page, `${width} new`);
      checks++;
      await context.close();
    }
    // The adapted case at both widths. The original one differs only in its wording and tick, so it runs once.
    for (const [fixture, extra, wording, source] of [["saved", "&ready=1", "The school gave written permission.", "Email, 2 November"], ...(width === 1440 ? [["", "&ready=1&provenance=own", "Bob wrote this for the club.", null]] : [])]) {
      const { context, page } = await open("draft", { width, fixture, extra, step: "Details" });
      const label = `${width} ${source ? "adapted" : "original"} with saved wording`;
      assert.deepEqual(await page.evaluate(() => window.__draft.content), await page.evaluate(() => window.__original.content), `${label}: opening it changed nothing`);
      assert.equal(await page.getByRole("checkbox", { name: /share/ }).count(), 0, `${label}: no tick over the saved wording`);
      const shown = page.getByText(wording, { exact: true });
      assert.equal(await shown.evaluate((el) => el.tagName), "P", `${label}: the wording is plain text`);
      assert.equal(await page.locator(`textarea, input`).evaluateAll((els, w) => els.some((el) => el.value === w), wording), false, `${label}: and cannot be edited`);
      assert.equal(await page.getByRole("radiogroup").count(), 0, `${label}: where it is from stays as saved`);
      if (source) assert.equal(await page.locator('[data-simple-field="source"]').inputValue(), source, `${label}: the source stays editable`);
      await noWordingControl(page, label);
      await axe(page, label);
      // It publishes as it is: nothing is left in the bar.
      assert.equal(await barStatus(page), "Ready to publish", `${label}: it still publishes`);
      // Cancel keeps it.
      await setConfirmMode(page, "cancel");
      await page.getByRole("button", { name: "Use the tick box instead", exact: true }).click();
      await page.waitForFunction(() => window.__confirmAsked.length === 1);
      assert.equal(await shown.count(), 1, `${label}: Cancel keeps the wording`);
      await setConfirmMode(page, "accept");
      await page.getByRole("button", { name: "Use the tick box instead", exact: true }).click();
      const tick = page.getByRole("checkbox", { name: source ? "I have permission to share this adapted problem on Physcratic." : "I wrote this problem and I'm happy to share it on Physcratic." });
      await tick.waitFor();
      assert.equal(await tick.isChecked(), false, `${label}: the tick starts off`);
      assert.deepEqual((await confirmsAsked(page)).map((c) => c.title), ["Use the tick box instead?", "Use the tick box instead?"]);
      const provenance = await page.evaluate(() => window.__draft.content.provenance);
      assert.deepEqual(provenance, { kind: source ? "authorized" : "original", source: source ?? "", rightsDeclaration: "" }, `${label}: only the wording went`);
      assert.equal(await page.getByRole("radiogroup").count(), 1, `${label}: the choice is back`);
      await tick.check();
      await page.waitForFunction(() => window.__draft.content.provenance.rightsDeclaration !== "");
      checks++;
      await context.close();
    }
    {
      // An expression's values to leave out: the field's name, and the example line under it as its description.
      const { context, page } = await open("draft", { width });
      await page.locator('math-field[id$="-a"]').click();
      await page.keyboard.type("1/x");
      await page.waitForFunction(() => window.__draft.privateParts[0].key?.kind === "expression");
      await moreOptions(page);
      const leaveOut = page.getByLabel("Values to leave out", { exact: true });
      assert.equal(await leaveOut.isVisible(), true, `${width}: the field is there`);
      assert.equal(await leaveOut.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent), "One per line, for example x != 0", `${width}: the example is its description`);
      assert.equal(await page.getByText("Domain exclusions").count(), 0, `${width}: the old name is gone`);
      await leaveOut.fill("x != 0");
      await page.waitForFunction(() => window.__draft.privateParts[0].key?.exclusions?.[0] === "x != 0");
      // The part's More options, where the field is. The answer box above has its own suites.
      await axe(page, `${width} values to leave out`, '[data-studio-step]:not([hidden]) details:has(summary[aria-label="More options"])');
      checks++;
      await context.close();
    }
    {
      // Saved wording with an adapted problem and no source: the source is still asked for, next to its field.
      const { context, page } = await open("draft", { width, extra: "&ready=1&provenance=nosource", step: "Details" });
      assert.equal(await barStatus(page), "1 thing left", `${width}: the missing source blocks Publish`);
      await publish(page);
      await page.getByRole("alert").filter({ hasText: "Say where it's from." }).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-simple-field")), "source", `${width}: focus on the source field`);
      await page.locator('[data-simple-field="source"]').fill("Jeff's notes");
      await page.waitForFunction(() => window.__draft.content.provenance.source === "Jeff's notes");
      assert.equal(await barStatus(page), "Ready to publish", `${width}: with a source it publishes with the saved wording`);
      checks++;
      await context.close();
    }
  }

  // 15. Sub-parts: a(i) and a(ii) go under part a, indented, Add part names b, and removing part a asks first and takes its sub-parts.
  for (const width of [375, 1440]) {
    const { context, page } = await open("draft", { width, step: "Question" });
    const step = page.locator("[data-studio-step]:not([hidden])");
    const labels = () => page.evaluate(() => window.__draft.content.sections.flatMap((s) => s.parts.map((p) => p.label)));
    await step.getByRole("button", { name: "Add sub-part a(i)", exact: true }).click();
    await step.getByRole("button", { name: "Add sub-part a(ii)", exact: true }).click();
    await page.getByRole("button", { name: "Add part b", exact: true }).click();
    assert.deepEqual(await labels(), ["a", "a(i)", "a(ii)", "b"], `${width}: sub-parts follow their parent and Add part skips them`);
    assert.equal(await step.getByRole("button", { name: /^Add sub-part .*\)\(/ }).count(), 0, `${width}: a sub-part has no Add sub-part`);
    const left = (name) => step.getByRole("region", { name, exact: true }).evaluate((el) => el.getBoundingClientRect().left);
    assert.ok((await left("Part a(i)")) > (await left("Part a")), `${width}: a(i) is indented under a`);
    assert.equal(await left("Part b"), await left("Part a"), `${width}: b is not indented`);
    await axe(page, `${width} sub-parts`, "[data-studio-step]:not([hidden])");
    await setConfirmMode(page, "cancel");
    await step.getByRole("button", { name: "Remove part a", exact: true }).click();
    await page.waitForFunction(() => window.__confirmMode === "cancel");
    assert.deepEqual((await confirmsAsked(page)).map((c) => c.title).at(-1), "Remove part a, its sub-parts and their answers?", `${width}: the confirm names the sub-parts`);
    assert.deepEqual(await labels(), ["a", "a(i)", "a(ii)", "b"], `${width}: cancel keeps everything`);
    await setConfirmMode(page, "accept");
    await step.getByRole("button", { name: "Remove part a", exact: true }).click();
    await page.waitForFunction(() => window.__draft.content.sections[0].parts.length === 1);
    assert.deepEqual(await labels(), ["b"], `${width}: part a went with its sub-parts`);
    checks++;
    await context.close();
  }

  // 16. A lead-in: part a has sub-parts, so it has no answer box, answer settings or units, and Publish asks nothing for it.
  // Removing its sub-parts makes it a normal part that asks for its answer again. At 375 and 1440, dark and light, with axe and 44px.
  const leadInLine = "No answer needed here. Each sub-part below has its own answer.";
  for (const width of [375, 1440]) {
    for (const theme of ["dark", "light"]) {
      const { context, page } = await open("draft", { width, extra: "&leadin=1", step: "Answer" });
      await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
      const label = `${width} ${theme} lead-in`;
      const step = page.locator("[data-studio-step]:not([hidden])");
      const partA = step.getByRole("region", { name: "Part a", exact: true });
      await partA.getByText(leadInLine, { exact: true }).waitFor();
      assert.equal(await partA.locator("math-field, input, select, textarea").count(), 0, `${label}: no answer box, units or answer settings`);
      assert.equal(await partA.locator('summary[aria-label^="More options"]').count(), 0, `${label}: no answer settings`);
      assert.equal(await partA.getByText("Test an answer").count(), 0, `${label}: nothing to test`);
      for (const sub of ["a(i)", "a(ii)"]) {
        const region = step.getByRole("region", { name: `Part ${sub}`, exact: true });
        assert.equal(await region.getByText(leadInLine).count(), 0, `${label}: ${sub} has no lead-in line`);
        assert.equal(await region.locator('[data-simple-field^="a:"]').getByRole("textbox").count() + await region.locator('math-field[id$="-a"]').count() > 0, true, `${label}: ${sub} has its answer box`);
      }
      assert.equal(await barStatus(page), "Ready to publish", `${label}: nothing is left`);
      assert.equal(await page.evaluate(() => window.__savedPublishes()), true, `${label}: the server publishes the draft as it is saved`);
      await axe(page, label, "[data-studio-step]:not([hidden])");
      const small = await step.evaluate((root) => [...root.querySelectorAll("button,select,textarea,input:not([type=hidden]),summary")].filter((el) => el.getClientRects().length && el.getBoundingClientRect().height < 43.5).map((el) => (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)));
      assert.deepEqual(small, [], `${label}: 44px targets`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: no sideways scroll`);
      await goStep(page, "Worked solution");
      await step.getByRole("region", { name: "Part a", exact: true }).getByText("Worked solution (optional)", { exact: true }).waitFor();
      await publish(page);
      await page.waitForFunction(() => window.__published === 1);
      assert.equal(await page.getByRole("alert").filter({ hasText: "Add the final answer." }).count(), 0, `${label}: Publish asks for no answer`);
      if (width === 1440 && theme === "dark") {
        // Without its sub-parts, part a is a normal part again and asks for its answer.
        await goStep(page, "Question");
        for (const sub of ["a(ii)", "a(i)"]) await step.getByRole("button", { name: `Remove part ${sub}`, exact: true }).click();
        await page.waitForFunction(() => window.__draft.content.sections[0].parts.length === 1);
        await goStep(page, "Answer");
        assert.equal(await page.getByText(leadInLine).count(), 0, "no lead-in line without sub-parts");
        await page.locator('math-field[id$="-a"]').first().waitFor();
        assert.notEqual(await barStatus(page), "Ready to publish", "the answer is asked for again");
        await publish(page);
        await page.getByRole("alert").filter({ hasText: "Add the final answer." }).waitFor();
      }
      checks++;
      await context.close();
    }
  }

  const until = async (check, label) => { for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 100)); } throw Error(`Timed out: ${label}`); };
  // Lets React render and run its effects a few times, so a reset that should not happen would have happened by now.
  const settle = async (page) => { for (let i = 0; i < 5; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null)))); await page.waitForTimeout(300); };
  // 17. A typed answer keeps its box when sub-parts are added, with a line saying how to make the part an introduction.
  // Clearing the answer makes it a lead-in. One rule with the student page: a part with sub-parts is a lead-in only when its answer is empty or manual.
  for (const width of [375, 1440]) {
    const { context, page } = await open("draft", { width });
    const step = page.locator("[data-studio-step]:not([hidden])");
    await page.locator('math-field[id$="-a"]').first().click();
    await page.keyboard.type("9.8");
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.kind === "numeric");
    await goStep(page, "Question");
    await step.getByRole("button", { name: "Add sub-part a(i)", exact: true }).click();
    await goStep(page, "Answer");
    const partA = step.getByRole("region", { name: "Part a", exact: true });
    await partA.getByText("Clear this answer to make part a an introduction to its sub-parts.", { exact: true }).waitFor();
    assert.equal(await partA.locator('math-field[id$="-a"]').count(), 1, `${width}: part a keeps its answer box`);
    assert.equal(await partA.getByText(leadInLine).count(), 0, `${width}: not a lead-in`);
    assert.equal(await partA.locator('summary[aria-label^="More options"]').count(), 1, `${width}: its answer settings stay`);
    await axe(page, `${width} typed parent`, "[data-studio-step]:not([hidden])");
    await partA.locator('math-field[id$="-a"]').click();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Backspace");
    await partA.getByText(leadInLine, { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__draft.privateParts[0].key), null, `${width}: the cleared answer is no key`);
    assert.equal(await partA.getByText(/^Clear this answer/).count(), 0, `${width}: the note goes with the box`);
    checks++;
    await context.close();
  }

  // 18. After a save in this session gives the lead-in its manual key, removing its sub-parts makes the bar ask for the final answer again.
  {
    const { context, page } = await open("draft", { width: 1440, extra: "&leadin=1", step: "Answer" });
    assert.equal(await barStatus(page), "Ready to publish");
    await page.evaluate(() => window.__save());
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.kind === "manual");
    await goStep(page, "Question");
    const step = page.locator("[data-studio-step]:not([hidden])");
    for (const sub of ["a(ii)", "a(i)"]) await step.getByRole("button", { name: `Remove part ${sub}`, exact: true }).click();
    await page.waitForFunction(() => window.__draft.content.sections[0].parts.length === 1 && window.__draft.privateParts[0].key === null);
    await until(async () => (await barStatus(page)) !== "Ready to publish", "the bar asks for the final answer");
    await publish(page);
    await page.getByRole("alert").filter({ hasText: "Add the final answer." }).waitFor();
    checks++;
    await context.close();
  }

  // 18b. A manual key the draft loaded with is the author's, perhaps marked hand-graded on another device. Removing the sub-parts keeps it.
  {
    const { context, page } = await open("draft", { width: 1440, extra: "&leadin=1&leadkey=manual", step: "Question" });
    const step = page.locator("[data-studio-step]:not([hidden])");
    for (const sub of ["a(ii)", "a(i)"]) await step.getByRole("button", { name: `Remove part ${sub}`, exact: true }).click();
    await page.waitForFunction(() => window.__draft.content.sections[0].parts.length === 1);
    await settle(page);
    assert.deepEqual(await page.evaluate(() => window.__draft.privateParts[0].key), { kind: "manual" }, "the loaded manual key stays");
    checks++;
    await context.close();
  }

  // 18c. A restore that puts back a draft without a(i) and a(ii) keeps the manual key, even one this session's save wrote.
  {
    const { context, page } = await open("draft", { width: 1440, extra: "&leadin=1", step: "Question" });
    await page.evaluate(() => window.__save());
    await page.waitForFunction(() => window.__draft.privateParts[0].key?.kind === "manual");
    await page.evaluate(() => {
      const next = structuredClone(window.__draft);
      const keep = next.content.sections[0].parts[0].id;
      next.content.sections[0].parts = next.content.sections[0].parts.slice(0, 1);
      next.privateParts = next.privateParts.filter((p) => p.partId === keep);
      window.__replace(next);
    });
    await page.waitForFunction(() => window.__draft.content.sections[0].parts.length === 1);
    await settle(page);
    assert.deepEqual(await page.evaluate(() => window.__draft.privateParts[0].key), { kind: "manual" }, "the restored manual key stays");
    checks++;
    await context.close();
  }

  // 19. PDF mode: a lead-in's hints and worked solution stay editable, so an undescribed hint image can be fixed, and Publish focuses it.
  // At 1440 with a solution PDF uploaded, at 375 without one. The PDF upload control and the lead-in's section are both on the page.
  for (const width of [375, 1440]) {
    const { context, page } = await open("draft", { width, extra: `&leadin=1&hintimage=1${width === 1440 ? "&solutionpdf=1" : ""}`, session: ["physcratic.studio.files.v1:browser-author:00000000-0000-4000-8000-000000000001", "files"] });
    const a = await page.evaluate(() => window.__draft.content.sections[0].parts[0].id);
    const field = page.locator(`[data-simple-field="o:${a}"]`);
    await field.waitFor();
    assert.equal(await page.getByRole("group", { name: "PDF attachments" }).count(), 1, `${width}: the PDF upload control is there`);
    assert.equal(await page.getByRole("alert").filter({ hasText: /worked solution/ }).count(), 0, `${width}: no worked solution is asked for`);
    assert.equal(await field.getByText(/Answer type/).count(), 0, `${width}: no answer settings for the lead-in`);
    await publish(page);
    await until(() => page.evaluate((id) => !!document.activeElement?.closest(`[data-simple-field="o:${id}"]`) || document.activeElement?.closest("[data-simple-field]")?.getAttribute("data-simple-field") === `o:${id}`, a), "Publish focuses the lead-in's hints");
    await field.getByText("Describe each image in the hints.", { exact: true }).waitFor();
    const alt = field.getByLabel("Hints image 1 alt text", { exact: true });
    await alt.fill("A spring");
    await until(() => page.evaluate((id) => !!window.__draft.privateParts.find((p) => p.partId === id).hints[0].alt, a), "the description is saved");
    // The harness has no real image, so the image preview shows its unavailable line. That line is not part of this change.
    const audit = await new AxeBuilder({ page }).include(`[data-simple-field="o:${a}"]`).exclude("figure").analyze();
    assert.deepEqual(audit.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), [], `${width} PDF lead-in: axe`);
    checks++;
    await context.close();
  }

  assert.deepEqual(errors, []);
  console.log(`Simple options browser checks passed: ${checks}`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
