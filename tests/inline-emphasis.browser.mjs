// Bold and italic survive save, preview and publish, in real Chromium against the real Studio editors, the Studio preview and the
// published readers (tests/inline-emphasis-harness.tsx, no API, no database). The author types into the statement, a hint and
// the worked solution with Ctrl+B and Ctrl+I. The saved draft keeps the marks, the preview and the published statement, hints and
// worked solution, and the worked solution opened after an attempt, show <strong> and <em> with no stray characters, opening the saved draft shows them in the editor again, and a
// problem written before this reads exactly as it did. At 375 light and 1440 dark.
// Run: node --import tsx tests/inline-emphasis.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const temp = await mkdtemp(join(tmpdir(), "physcratic-inline-emphasis-"));

const marks = /[\uE000-\uE003]/u;
const expected = "Plain bold words and slanted words then both here, a*b*c end.";

let browser, server;
try {
  await build({
    entryPoints: ["tests/inline-emphasis-harness.tsx"], bundle: true, platform: "browser", jsx: "automatic", outfile: join(temp, "app.js"),
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
  });
  execFileSync("node_modules/.bin/tailwindcss", ["-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/app.js" || url.pathname === "/style.css") {
      res.setHeader("Content-Type", url.pathname.endsWith("js") ? "application/javascript" : "text/css");
      return res.end(await readFile(join(temp, url.pathname.slice(1))));
    }
    if (url.pathname.startsWith("/api/")) { res.writeHead(404); return res.end("{}"); }
    const theme = url.searchParams.get("theme") === "light" ? "light" : "dark";
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en" class="${theme}"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Emphasis test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"></head><body class="bg-background text-foreground"><div id="root"></div><script src="/app.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ["--no-sandbox"] });
  const errors = [];
  let checks = 0;

  /** The bold and italic texts inside a container, by how each piece of text is drawn, the way the author sees it. */
  async function emphasis(locator) {
    return locator.evaluate((root) => {
      const runs = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement.closest(".katex, [data-math-id]")) continue;
        const style = getComputedStyle(node.parentElement);
        const bold = Number(style.fontWeight) >= 600;
        const italic = style.fontStyle === "italic";
        const last = runs.at(-1);
        if (last && last.bold === bold && last.italic === italic) last.text += node.data;
        else runs.push({ text: node.data, bold, italic });
      }
      return {
        bold: runs.filter((r) => r.bold).map((r) => r.text),
        italic: runs.filter((r) => r.italic).map((r) => r.text),
        tags: Array.from(root.querySelectorAll("strong, em")).length,
        text: root.textContent,
      };
    });
  }
  function assertShown(found, where) {
    assert.ok(found.bold.includes("bold words"), `${where}: "bold words" is bold, found ${JSON.stringify(found.bold)}`);
    assert.ok(found.italic.includes("slanted words"), `${where}: "slanted words" is italic, found ${JSON.stringify(found.italic)}`);
    assert.ok(found.bold.some((t) => t.includes("both")) && found.italic.some((t) => t.includes("both")), `${where}: "both" is bold and italic`);
    assert.ok(!found.bold.concat(found.italic).some((t) => t.includes("Plain") || t.includes("a*b*c")), `${where}: plain words stay plain`);
    assert.ok(!marks.test(found.text), `${where}: no mark characters are shown`);
    checks += 5;
  }

  /** Types the same sentence into an editor with Ctrl+B and Ctrl+I, as an author would. */
  async function write(page, editor) {
    const box = page.locator(`[data-editor="${editor}"] [role="textbox"]`).first();
    await box.click();
    await page.keyboard.type("Plain ");
    await page.keyboard.press("Control+b");
    await page.keyboard.type("bold words");
    await page.keyboard.press("Control+b");
    await page.keyboard.type(" and ");
    await page.keyboard.press("Control+i");
    await page.keyboard.type("slanted words");
    await page.keyboard.press("Control+i");
    await page.keyboard.type(" then ");
    await page.keyboard.press("Control+b");
    await page.keyboard.press("Control+i");
    await page.keyboard.type("both");
    await page.keyboard.press("Control+i");
    await page.keyboard.press("Control+b");
    await page.keyboard.type(" here, a*b*c end.");
    await box.blur();
    return box;
  }

  for (const [width, theme] of [[375, "light"], [1440, "dark"]]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500 });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    // Viewing the worked solution asks first, as it makes later attempts assisted.
    page.on("dialog", (d) => d.accept());
    await page.goto(`${origin}/?view=studio&theme=${theme}`);
    await page.locator("h1").waitFor();
    const where = `${width} ${theme}`;

    // 1. The statement and worked solution boxes show bold and italic while the author writes.
    for (const editor of ["statement", "solution"]) {
      const box = await write(page, editor);
      assertShown(await emphasis(box), `${where} ${editor} editor`);
      assert.equal((await box.textContent()).trim(), expected, `${where} ${editor} editor text`);
      checks++;
    }
    // The hint box is plain text. It shows the words with no mark characters, and typing at the end keeps the bold and italic.
    const hint = page.locator('[data-editor="hints"] textarea').first();
    assert.equal(await hint.inputValue(), "Plain bold words and slanted words then both here, a*b*c");
    await hint.click();
    await hint.press("End");
    await page.keyboard.type(" end.");
    assert.equal(await hint.inputValue(), expected, `${where} hint box text`);
    checks += 2;

    // 2. Save keeps the marks in every place, through the strict draft schema.
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const saved = await page.evaluate(() => window.__saved);
    const texts = [saved.content.context, saved.privateParts[0].hints, saved.privateParts[0].solution]
      .map((blocks) => blocks.flatMap((b) => b.spans).map((s) => s.text).join(""));
    for (const [i, text] of texts.entries()) {
      assert.ok(marks.test(text), `${where} saved ${["statement", "hints", "solution"][i]} keeps bold and italic: ${JSON.stringify(text)}`);
      assert.equal(text.replace(/[\uE000-\uE003]/gu, ""), expected, `${where} saved text is the same words`);
      checks += 2;
    }

    // 3. The Studio preview shows them in the statement, the hint and the worked solution.
    const preview = page.locator('[data-view="preview"] p');
    assert.equal(await preview.count(), 3);
    for (let i = 0; i < 3; i++) assertShown(await emphasis(preview.nth(i)), `${where} preview ${i}`);

    // 4. The published page shows them too.
    assertShown(await emphasis(page.locator('[data-view="published-statement"]')), `${where} published statement`);
    await page.locator('[data-view="published-hints"]').getByRole("button").first().click();
    assertShown(await emphasis(page.locator('[data-view="published-hints"] li').first()), `${where} published hint`);
    assertShown(await emphasis(page.locator('[data-view="published-solution"]')), `${where} published worked solution`);
    await page.locator('[data-view="revealed-solution"]').getByRole("button", { name: "View worked solution" }).click();
    const revealed = page.getByRole("group", { name: "Approved worked solution" });
    await revealed.waitFor();
    assertShown(await emphasis(revealed), `${where} worked solution opened after an attempt`);

    // 5. Opening the saved draft shows them in the editor again, and saving it again changes nothing.
    await page.getByRole("button", { name: "Open saved draft" }).click();
    for (const editor of ["statement", "solution"]) {
      assertShown(await emphasis(page.locator(`[data-editor="${editor}"] [role="textbox"]`).first()), `${where} reopened ${editor} editor`);
    }
    assert.equal(await page.locator('[data-editor="hints"] textarea').first().inputValue(), expected, `${where} reopened hint box`);
    checks++;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.__saved), saved, `${where} saving the reopened draft stores the same document`);
    checks++;
    await context.close();
  }

  // 6. A problem written before this reads exactly as it did: no bold, no italic, every character as typed.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(`${origin}/?view=legacy`);
  await page.locator("h1").waitFor();
  await page.locator('[data-view="published-hints"]').getByRole("button").first().click();
  await page.locator('[data-view="revealed-solution"]').getByRole("button", { name: "View worked solution" }).click();
  await page.getByRole("group", { name: "Approved worked solution" }).waitFor();
  const legacy = await emphasis(page.locator("main"));
  assert.deepEqual([legacy.italic, legacy.tags], [[], 0], "an older problem has no italic and no <strong> or <em>");
  for (const selector of ['[data-view="preview"] p', '[data-view="published-statement"] p', '[data-view="published-hints"] li p:not([id])', '[data-view="published-solution"] p', '[role="group"][aria-label="Approved worked solution"] p']) {
    for (const p of await page.locator(selector).all()) assert.deepEqual((await emphasis(p)).bold, [], `older text is not bold: ${selector}`);
  }
  checks += 2;
  for (const text of ["A mass m*g hangs at 2*L*3 from _the_ pivot, **not** moving. Cost $5 and 3 * 4 = 12.", "Use *torque* here.", "So x = L/6, done __twice__."]) {
    assert.ok(legacy.text.includes(text), `older text shown as typed: ${text}`);
    checks++;
  }
  const spansHtml = await page.locator('[data-view="published-statement"] p').first().innerHTML();
  assert.ok(!/<(strong|em)\b/.test(spansHtml), "older published statement has the same markup");
  checks += 2;
  await context.close();

  assert.deepEqual(errors, [], "no page errors");
  console.log(`inline emphasis: ${checks} checks passed`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
