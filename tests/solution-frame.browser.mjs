// One worked solution presentation on Arena, imported archive and community problems.
// The real readers and loaders run in a static harness, the server decides what each loader gets.
// Each state is checked at 375px and 1440px in light and dark, with axe and no horizontal overflow.
import axeSettle from "./axe-settle.cjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { catalogProblems } from "../lib/corpus-catalog.ts";
import { assessSolutionSource } from "../lib/corpus-readiness.ts";
import { importedProblemSchema } from "../lib/imported-corpus-schema.ts";
import { olympiadDefinitions } from "../lib/olympiad/keys.ts";
import { publicSolutionPolicy } from "../lib/authored-solution-policy.ts";
import { publicSolutionPath } from "../lib/authored-public-solution-contracts.ts";
import { statementPdfFixture } from "./author-media-fixtures.ts";

const require = createRequire(import.meta.url);
const tools = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS || "/tmp/physcratic-editor-test", "package.json"));
const { chromium } = tools("playwright");
const { default: AxeBuilder } = tools("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve("tsx"))("esbuild");

const record = async (problem) => importedProblemSchema.parse(JSON.parse(await readFile("public" + problem.importPath, "utf8")));
const imported = catalogProblems.filter((p) => p.importPath);
const nativeOk = imported.find((p) => p.id === olympiadDefinitions[0].problemId);
// No import in the current corpus lacks a derivation, so the empty case serves a copy whose solution page repeats the statement.
assert.equal(assessSolutionSource(await record(nativeOk)).status, "review-required");
const arenaId = "arena-mind-the-gap";
const problemId = "11111111-1111-4111-8111-111111111111", revisionId = "22222222-2222-4222-8222-222222222222";
const text = (id, value) => ({ id, kind: "text", spans: [{ kind: "text", text: value }] });
const longLabel = "Energy balance for the sliding block while friction acts along the whole incline";
assert.equal(longLabel.length, 80);
// One uploaded solution PDF for the whole problem, listed by the public read with its gated public path.
const pdfId = "99999999-9999-4999-8999-999999999999", pdfBytes = statementPdfFixture();
// blank: each part keeps one empty text block, as after typed working is deleted, and only the PDF has content.
const community = (empty, pdf = false, blank = false) => ({ problemId, revisionId, policy: publicSolutionPolicy, media: pdf ? [{ id: pdfId, purpose: "solution-pdf", mediaType: "application/pdf", url: publicSolutionPath(problemId, revisionId, pdfId) }] : [], parts: [
  { partId: "33333333-3333-4333-8333-333333333333", label: "a", hints: [], solution: empty ? [] : [text("44444444-4444-4444-8444-444444444444", blank ? "" : "Community derivation for part a.")] },
  { partId: "55555555-5555-4555-8555-555555555555", label: "b", hints: [], solution: empty ? [] : [text("66666666-6666-4666-8666-666666666666", blank ? "" : "Community derivation for part b.")] },
  // The longest label an author can give, 80 characters.
  { partId: "77777777-7777-4777-8777-777777777777", label: longLabel, hints: [], solution: empty ? [] : [text("88888888-8888-4888-8888-888888888888", blank ? "" : "Community derivation for the long part.")] },
] });

const temp = await mkdtemp(join(tmpdir(), "physcratic-solution-frame-"));
let browser, server, origin, failing = false, checks = 0;
const held = [], errors = [];
try {
  const built = await build({ entryPoints: ["tests/solution-frame-harness.tsx"], outdir: temp, entryNames: "bundle", chunkNames: "lazy-[name]-[hash]", bundle: true, splitting: true, metafile: true, format: "esm", platform: "browser", jsx: "automatic", alias: { "@": process.cwd(), "@/lib/auth-client": resolve("tests/practice-session-fixture.ts") }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent" });
  const assets = new Set(Object.keys(built.metafile.outputs).map((p) => "/" + basename(p)));
  execFileSync(process.execPath, [require.resolve("tailwindcss/lib/cli.js"), "-i", "app/globals.css", "-o", join(temp, "style.css")], { stdio: "pipe" });
  server = createServer(async (req, res) => {
    try {
      // The community loader asks for the real public path, so its state comes from the page that asked.
      const url = new URL(req.url, origin), state = url.searchParams.get("state") ?? (req.headers.referer ? new URL(req.headers.referer).searchParams.get("state") : null);
      res.setHeader("Cache-Control", "no-store");
      const json = (body, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
      const loader = url.pathname.startsWith("/fixture/") || url.pathname.startsWith("/api/authored-problems/");
      if (loader && state === "loading") { held.push(res); return; }
      if (loader && state === "retry" && failing) return json({ error: "synthetic unavailable" }, 503);
      if (url.pathname.startsWith("/fixture/corpus/arena/")) {
        const data = JSON.parse(await readFile("public" + url.pathname.slice("/fixture".length), "utf8"));
        return json(data);
      }
      if (url.pathname.startsWith("/fixture/corpus/")) {
        const data = JSON.parse(await readFile("public" + url.pathname.slice("/fixture".length), "utf8"));
        const empty = state === "empty" ? { ...data, solution: { ...data.statement, referencePdf: undefined }, sources: data.sources } : data;
        if (state === "empty") assert.equal(assessSolutionSource(importedProblemSchema.parse(empty)).status, "missing-derivation");
        return json(empty);
      }
      if (url.pathname === `/api/authored-problems/${problemId}/public-solution/media/${pdfId}`) { res.writeHead(200, { "Content-Type": "application/pdf" }); res.end(pdfBytes); return; }
      if (url.pathname.startsWith("/api/authored-problems/")) return json(community(state === "empty", state === "pdf" || state === "pdfonly", state === "pdfonly"));
      if (url.pathname.endsWith("/pdfjs-dist/build/pdf.worker.min.mjs")) { res.setHeader("Content-Type", "text/javascript"); res.end(await readFile(require.resolve("pdfjs-dist/build/pdf.worker.min.mjs"))); return; }
      if (assets.has(url.pathname) || url.pathname === "/style.css") { res.setHeader("Content-Type", url.pathname.endsWith(".css") ? "text/css" : "application/javascript"); res.end(await readFile(join(temp, basename(url.pathname)))); return; }
      if (url.pathname === "/katex.css") { res.setHeader("Content-Type", "text/css"); res.end(await readFile(require.resolve("katex/dist/katex.min.css"))); return; }
      if (url.pathname.startsWith("/fonts/")) { res.end(await readFile(join(require.resolve("katex/dist/katex.min.css"), "../fonts", basename(url.pathname)))); return; }
      // The English version of a Russian source problem fails to load, while the original still loads.
      if (state === "english" && url.pathname.startsWith("/corpus/translations/")) return json({ error: "synthetic unavailable" }, 503);
      if (url.pathname.startsWith("/corpus/") && !url.pathname.includes("..")) { res.setHeader("Content-Type", url.pathname.endsWith(".svg") ? "image/svg+xml" : "image/png"); res.end(await readFile("public" + url.pathname)); return; }
      if (url.pathname === "/api/auth/get-session") return json(null);
      if (url.pathname.startsWith("/api/")) return json({}, 404);
      const frame = { kind: url.searchParams.get("kind"), state, id: url.searchParams.get("id"), problemId, revisionId };
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><html lang="en" class="${url.searchParams.get("theme") === "dark" ? "dark" : ""}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Worked solution frame</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/bundle.css"><link rel="stylesheet" href="/katex.css"></head><body class="bg-background text-foreground"><div id="root"></div><script>window.__frame=${JSON.stringify(frame).replaceAll("<", "\\u003c")}</script><script type="module" src="/bundle.js"></script></body></html>`);
    } catch (e) { console.error(e); res.statusCode = 500; res.end("Synthetic harness error"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });

  const panel = (page) => page.getByRole("tabpanel");
  // The solution tab holds only the solution card.
  const card = (page) => panel(page);
  const openSolution = async (page) => { await page.getByRole("tab", { name: /Worked solution/ }).click(); };
  // What each kind shows in each state. Imported problems load statement and solution together, so their loading and retry are the page's own.
  // Arena has no empty state (its schema requires a solution) and only community problems have a flag that can make the solution unavailable.
  const cases = [
    ["arena", arenaId, "ok", async (page) => { await openSolution(page); await chip(card(page).getByRole("region", { name: "Part a", exact: true }), "a"); }],
    ["arena", arenaId, "loading", async (page) => { await openSolution(page); await card(page).getByRole("status").filter({ hasText: "Loading worked solution…" }).waitFor(); }],
    ["arena", arenaId, "retry", async (page) => { await openSolution(page); await retry(page); await card(page).getByRole("heading", { name: "Part a", exact: true }).waitFor(); }],
    ["imported", nativeOk.id, "ok", async (page) => { await openSolution(page); await card(page).getByText(/Contains spoilers/).waitFor(); }],
    ["imported", "apho-2006-t2", "english", async (page) => { const failed = page.getByRole("alert").filter({ hasText: "We couldn't load the English version" }); await failed.getByText("We couldn't load the English version", { exact: true }).waitFor(); await failed.getByRole("button", { name: "Retry English", exact: true }).waitFor(); await failed.getByRole("button", { name: "Read Russian original", exact: true }).waitFor(); assert.equal(await page.getByText("Could not load the English draft").count(), 0); }],
    ["imported", nativeOk.id, "loading", async (page) => { await page.getByRole("status").filter({ hasText: "Loading imported statement and solution…" }).waitFor(); }],
    ["imported", nativeOk.id, "retry", async (page) => { failing = true; await page.getByRole("button", { name: "Retry", exact: true }).waitFor(); const failed = page.getByRole("alert").filter({ hasText: "We couldn't load this problem" }); await failed.getByText("We couldn't load this problem", { exact: true }).waitFor(); await failed.getByText("Try again.", { exact: true }).waitFor(); failing = false; await page.getByRole("button", { name: "Retry", exact: true }).click(); await openSolution(page); await card(page).getByText(/Contains spoilers/).waitFor(); }],
    ["imported", nativeOk.id, "empty", async (page) => {
      await openSolution(page);
      await card(page).getByRole("status").filter({ hasText: "No worked solution has been supplied for this problem." }).waitFor();
      await card(page).getByRole("region", { name: "Source solution page", exact: true }).waitFor();
      assert.equal(await page.getByRole("tab", { name: "Source solution page" }).count(), 0, "the tab keeps one name on every kind");
      // The empty notice says it once. The card description does not repeat it.
      assert.equal(await card(page).getByText(/No derivation|not supplied|no worked solution/i).count(), 1, "the missing solution is said once");
    }],
    ["community", "", "ok", async (page) => {
      for (const p of ["a", "b"]) { const part = card(page).getByRole("region", { name: `Part ${p}`, exact: true }); await part.getByText(`Community derivation for part ${p}.`).waitFor(); await chip(part, p); }
      // The 80 character label stays inside its section: it wraps when the column is narrow and never scrolls sideways.
      const long = card(page).getByRole("region", { name: `Part ${longLabel}`, exact: true });
      await long.getByText("Community derivation for the long part.").waitFor();
      await chip(long, longLabel);
      const box = await long.evaluate((section) => {
        const label = section.querySelector("h3 span.rounded-md"), r = label.getBoundingClientRect(), s = section.getBoundingClientRect();
        return { lines: Math.round(r.height / parseFloat(getComputedStyle(label).lineHeight)), inside: r.left >= s.left && r.right <= s.right, scrolls: label.scrollWidth > label.clientWidth || section.scrollWidth > section.clientWidth };
      });
      assert.equal(box.inside, true, "the long label stays inside its section");
      assert.equal(box.scrolls, false, "the long label does not scroll sideways");
      if (page.viewportSize().width === 375) assert.ok(box.lines >= 2, `the long label wraps at 375px (${box.lines} line)`);
      longLines[page.viewportSize().width] = box.lines;
    }],
    ["community", "", "pdf", async (page) => {
      // The typed solution and the official solution PDF together. The link goes to the gated public path, never a storage URL.
      await card(page).getByRole("region", { name: "Part a", exact: true }).getByText("Community derivation for part a.").waitFor();
      const section = card(page).getByRole("region", { name: "Official solution (PDF)", exact: true });
      const link = section.getByRole("link", { name: "Open the official solution (PDF)", exact: true });
      assert.equal(await link.getAttribute("href"), publicSolutionPath(problemId, revisionId, pdfId));
      const box = await link.boundingBox();
      assert.ok(box.height >= 44 && box.width >= 44, `the PDF link is at least 44px (${box.width}x${box.height})`);
      await section.locator('[data-pdf-rendered="true"]').first().waitFor();
      await section.getByText("Synthetic statement page one", { exact: true }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Open or download Solution PDF 1", exact: true }).count(), 1, "the viewer keeps its own link");
    }],
    ["community", "", "pdfonly", async (page) => {
      // A PDF-only problem whose parts each keep one empty text block: no blank part heading reaches the student.
      await card(page).getByRole("region", { name: "Official solution (PDF)", exact: true }).getByRole("link", { name: "Open the official solution (PDF)", exact: true }).waitFor();
      for (const p of ["a", "b", longLabel]) assert.equal(await card(page).getByRole("region", { name: `Part ${p}`, exact: true }).count(), 0, `no blank Part ${p} section`);
      assert.equal(await card(page).getByRole("heading", { level: 3, name: /^Part / }).count(), 0, "no blank part heading");
      assert.equal(await card(page).getByText("No worked solution has been supplied for this problem.").count(), 0, "the PDF is the worked solution");
      await card(page).getByText(/Contains spoilers/).waitFor();
    }],
    ["community", "", "loading", async (page) => { await card(page).getByRole("status").filter({ hasText: "Loading worked solution…" }).waitFor(); }],
    ["community", "", "retry", async (page) => { await retry(page); await card(page).getByRole("region", { name: "Part a", exact: true }).waitFor(); }],
    ["community", "", "empty", async (page) => { await card(page).getByRole("status").filter({ hasText: "No worked solution has been supplied for this problem." }).waitFor(); }],
    ["community", "", "unavailable", async (page) => { await card(page).getByRole("status").filter({ hasText: "The worked solution is temporarily unavailable." }).waitFor(); }],
  ];
  // A part heading is a chip that shows the bare letter and is read as "Part a".
  async function chip(part, letter) {
    const label = part.getByRole("heading", { level: 3 }).locator("span.rounded-md.border");
    assert.equal(await label.locator('span[aria-hidden="true"]').innerText(), letter);
    assert.equal(await label.locator("span.sr-only").innerText(), `Part ${letter}`);
  }
  async function retry(page) {
    const button = card(page).getByRole("button", { name: "Retry worked solution", exact: true });
    await button.waitFor();
    await card(page).getByRole("alert").filter({ hasText: "Could not load the worked solution" }).waitFor();
    failing = false;
    await button.click();
  }
  // The part sections look the same on Arena and community problems: same border, radius, padding and background.
  const sectionLook = (page) => card(page).locator("section[aria-labelledby]").first().evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.borderRadius, s.paddingTop, s.paddingLeft, s.backgroundColor, s.rowGap].join(" "); });
  const looks = {}, longLines = {};
  for (const width of [375, 1440]) for (const theme of ["light", "dark"]) for (const [kind, id, state, check] of cases) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${kind} ${state}: ${e.message}`));
    failing = state === "retry";
    await page.goto(`${origin}/?kind=${kind}&id=${id}&state=${state}&theme=${theme}`);
    await check(page);
    // Old wording and the old community heading are gone everywhere.
    for (const old of ["Could not open the imported problem", "The local document failed to load. Please retry.", "Loading typeset problem…", "The worked solution could not be loaded. Please retry.", "for this revision", "Imported page, no derivation supplied"]) assert.equal(await page.getByText(old).count(), 0, `${kind} ${state}: no "${old}"`);
    assert.equal(await page.locator('h3.font-semibold', { hasText: /^Part / }).count(), 0, `${kind} ${state}: no plain Part heading`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${kind} ${state} ${width} ${theme}: no horizontal overflow`);
    const axe = await new AxeBuilder({ page }).analyze();
    // Known and outside this change: two wide display equations both name their scroll box "Equation, scrolls sideways" (math-formula.tsx).
    const known = (v) => v.id === "landmark-unique" && v.nodes.every((n) => String(n.target).includes(".math-formula"));
    assert.deepEqual(axe.violations.filter((v) => !known(v)).map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })), [], `${kind} ${state} ${width} ${theme}: axe`);
    if (state === "ok" && kind !== "imported") (looks[`${width} ${theme}`] ??= {})[kind] = await sectionLook(page);
    if (state === "empty" || state === "unavailable") (looks[`${width} ${theme} notice`] ??= {})[kind] = await card(page).getByRole("status").evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.borderRadius, s.paddingTop, s.fontSize, s.color].join(" "); });
    if (width === 375) await page.screenshot({ path: join(process.env.SOLUTION_FRAME_SCREENSHOTS || temp, `${kind}-${state}-${theme}.png`), fullPage: true });
    held.splice(0).forEach((r) => r.destroy());
    await context.close();
    checks++;
  }
  for (const [key, byKind] of Object.entries(looks)) assert.equal(new Set(Object.values(byKind)).size, 1, `${key}: one look on every kind ${JSON.stringify(byKind)}`);
  assert.deepEqual(errors, []);
  console.log(`PASS worked solution frame: ${checks} kind, state, width and theme combinations with axe and no overflow. Same part sections and notices on every kind. 80 character label: ${longLines[375]} lines at 375px, ${longLines[1440]} at 1440px, inside its section at both.`);
} finally {
  held.forEach((r) => r.destroy());
  await browser?.close();
  if (server) { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
  await rm(temp, { recursive: true, force: true });
}
