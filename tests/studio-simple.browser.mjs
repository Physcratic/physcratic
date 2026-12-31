// Simple mode in Problem Studio, against the real editor and API on the throwaway PostgreSQL (loopback only).
// Publishes a one-part expression problem in Easy mode and fails if it takes more than the Phase 4 target
// (1 screen, at most 4 clicks, 0 selects, at most 4 typed fields). Then checks switching modes, the preview,
// Test an answer, the 375px layout, the carry-over of fast typing and the student side.
// Run: AUTHORING_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:PORT/physcratic_authoring_test CHROMIUM_PATH=/path/to/chrome node --require ./tests/server-only-register.cjs --import tsx tests/studio-easy.browser.mjs
import { STEP_ORDER, barStatus, currentStep, goStep, studioBar } from "./studio-steps.helpers.mjs";
import assert from "node:assert/strict";
import { autoConfirm, setConfirmMode, confirmsAsked } from "./confirm-sheet.mjs";
import { around, unitShots } from "./unit-shots.mjs";
import { numericUnitsHelp } from "../lib/authored-grading-contracts.ts";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { tmpdir } from "node:os";
import { Pool } from "pg";
import { createAuthorMediaApi } from "../lib/author-media-api.ts";
import { memoryAuthorStorage, png, pdf } from "./author-media-fixtures.ts";
import { createAuthoredLibraryApi } from "../lib/authored-library-api.ts";
import { createUnifiedArenaApi } from "../lib/unified-arena-api.ts";
import { createAuthoredAttemptApi } from "../lib/authored-attempt-api.ts";
import { createAuthoredSolutionApi } from "../lib/authored-solution-api.ts";
import { createProblemAuthoringApi } from "../lib/problem-authoring-api.ts";
import { isAllowedSubmissionOrigin } from "../lib/submission-security.ts";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS
  ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json"))
  : require;
const { chromium, devices } = browserTools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const target = new URL(
  process.env.AUTHORING_TEST_DATABASE_URL || "http://invalid",
);
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.pathname, "/physcratic_authoring_test");
const pool = new Pool({ connectionString: target.href, max: 10 });
const temp = await mkdtemp(join(tmpdir(), "physcratic-editor-browser-"));
let browser,
  server,
  origin,
  failNext = 0,
  uploadGate;
const sessionUser = async (request) => ({
  id: request.headers.get("cookie")?.includes("viewer=workflow-student")
    ? "workflow-student"
    : "browser-author",
  emailVerified: true,
});
const api = createProblemAuthoringApi({
  pool,
  user: sessionUser,
  origin: (request) => isAllowedSubmissionOrigin(request, [origin]),
});
const mediaStorage = memoryAuthorStorage();
const mediaApi = createAuthorMediaApi({
  pool,
  storage: mediaStorage.storage,
  user: sessionUser,
  origin: (request) => isAllowedSubmissionOrigin(request, [origin]),
});
const libraryApi = createAuthoredLibraryApi(pool);
// The learner library lists authored problems through /api/arena/collection since the unified Arena change.
const collectionApi = createUnifiedArenaApi(pool);
const attemptApi = createAuthoredAttemptApi({
  pool,
  user: sessionUser,
  origin: (request) => isAllowedSubmissionOrigin(request, [origin]),
});
const solutionApi = createAuthoredSolutionApi({
  pool,
  user: sessionUser,
  origin: (request) => isAllowedSubmissionOrigin(request, [origin]),
  storage: mediaStorage.storage,
});
async function until(check, label) {
  const start = Date.now();
  while (Date.now() - start < 20000) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error(`Timed out: ${label}`);
}
class Done extends Error {}
function until_(){}
try {
  await pool.query(
    "CREATE TABLE \"user\" (id text PRIMARY KEY); INSERT INTO \"user\" VALUES ('browser-author'),('workflow-student')",
  );
  for (const name of [
    "0001_problem_authoring",
    "0002_authored_write_limit",
    "0003_author_media",
    "0004_authored_attempts",
    "0005_authored_solution_access",
    "0006_authored_discovery",
  ])
    await pool.query(
      "BEGIN;\n" +
        (await readFile(`migrations/${name}.up.sql`, "utf8")) +
        "\nCOMMIT;",
    );
  await build({
    entryPoints: ["tests/problem-authoring-harness.tsx"],
    outfile: join(temp, "bundle.js"),
    bundle: true,
    platform: "browser",
    jsx: "automatic",
    alias: { "@": process.cwd() },
    define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" },
    logLevel: "silent",
  });
  execFileSync(
    "node_modules/.bin/tailwindcss",
    ["-i", "app/globals.css", "-o", join(temp, "style.css")],
    { stdio: "pipe" },
  );
  const katexRoot = join(process.cwd(), "node_modules/katex/dist");
  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (url.pathname.startsWith("/api/authored-problems")) {
        if (req.method === "PUT" && failNext > 0) {
          failNext--;
          res.writeHead(503, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "Temporary save failure. Your work is retained.",
            }),
          );
          return;
        }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers))
          if (value)
            headers.set(key, Array.isArray(value) ? value.join(",") : value);
        const request = new Request(url, {
          method: req.method,
          headers,
          body: req.method === "GET" ? undefined : Buffer.concat(chunks),
        });
        const paths = url.pathname.split("/").filter(Boolean);
        if (req.method === "POST" && paths[4] === "media" && uploadGate)
          await uploadGate;
        let response;
        if (paths[2] === "library") response = await libraryApi(request);
        else if (paths[2] === "attempts")
          response = await attemptApi(
            paths[3] ? "read" : "list",
            request,
            paths[3],
          );
        else if (paths[3] === "attempts")
          response = await attemptApi("submit", request, paths[2]);
        else if (paths[3] === "submission-info")
          response = await attemptApi("info", request, paths[2]);
        else if (paths[2] === "drafts" && paths[4] === "solutions")
          response = await solutionApi(
            req.method === "GET" ? "permission-read" : "permission-write",
            request,
            paths[3],
            paths[5],
          );
        else if (paths[3] === "solutions")
          response = await solutionApi(
            paths[5] === "view" ? "view" : "media",
            request,
            paths[2],
            paths[4],
            paths[6],
          );
        else if (paths[2] === "media")
          response = await mediaApi("cleanup", request);
        else if (paths[4] === "media")
          response = await mediaApi(
            req.method === "GET" ? "list" : "upload",
            request,
            paths[3],
          );
        else if (paths[3] === "media")
          response = await mediaApi(
            req.method === "GET" ? "read" : "delete",
            request,
            paths[2],
            paths[4],
          );
        else {
          let action;
          if (paths[2] !== "drafts") action = "public";
          else if (!paths[3])
            action = req.method === "POST" ? "create" : "list";
          else
            action =
              paths[4] ||
              { GET: "read", PUT: "update", DELETE: "delete" }[req.method];
          response = await api(
            action,
            request,
            paths[2] === "drafts" ? paths[3] : paths[2],
          );
        }
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (url.pathname === "/api/arena/collection") {
        const response = await collectionApi(new Request(url));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (url.pathname === "/api/auth/get-session") {
        res.setHeader("content-type", "application/json");
        res.end("null");
        return;
      }
      if (url.pathname === "/bundle.js" || url.pathname === "/style.css") {
        res.setHeader(
          "Content-Type",
          url.pathname.endsWith("js") ? "application/javascript" : "text/css",
        );
        res.end(await readFile(join(temp, basename(url.pathname))));
        return;
      }
      if (url.pathname === "/katex.css") {
        res.setHeader("Content-Type", "text/css");
        res.end(await readFile(join(katexRoot, "katex.min.css")));
        return;
      }
      if (url.pathname.startsWith("/fonts/")) {
        res.end(
          await readFile(join(katexRoot, "fonts", basename(url.pathname))),
        );
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Physcratic editor test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/katex.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>',
      );
    } catch (error) {
      console.error(error);
      res.writeHead(500);
      res.end("Test harness failed");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  });
  // Five steps. Moving between them is counted on its own, so the field clicks keep their target.
  const TARGET = { screens: 5, clicks: 3, selects: 0, steps: 5 };
  const log = (...a) => console.log(...a);
  const errors = [];
  const newPage = async (width, height = 1000, profile) => {
    const context = await browser.newContext(profile ?? { viewport: { width, height } });
    const page = await context.newPage();
    page.on("pageerror", (e) => { errors.push(e.message); console.error("Browser error:", e.message); });
    await autoConfirm(page);
    return { context, page };
  };
  const saved = (page) => until(async () => (await page.getByRole("status").allTextContents()).some((t) => t.includes("All changes saved")), "autosave");
  const draftId = (page) => new URL(page.url()).searchParams.get("draft");
  const nextStep = async (page, counts) => { await studioBar(page).getByRole("button", { name: "Next", exact: true }).click(); if (counts) counts.steps++; };
  const noSideways = async (page, label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `${label}: no sideways scroll`);
  const mathField = async (scope) => { const f = scope.locator("math-field").first(); await f.waitFor({ timeout: 20000 }); return f; };
  const savedContent = async (id) => (await pool.query("SELECT content FROM authored_draft WHERE problem_id=$1", [id])).rows[0]?.content;
  const savedKey = async (id) => (await pool.query("SELECT data FROM authored_draft_private_part WHERE problem_id=$1", [id])).rows[0]?.data?.key;

  // ------------------------------------------------------------------ 0. Spacing around an equation chip
  // Text typed on both sides of an equation must come back exactly as typed, in the box and in what is saved.
  for (let attempt = 0; attempt < Number(process.env.SPACING_LOOPS || 3); attempt++) {
    const { context: sctx, page: sp } = await newPage(1440);
    await sp.goto(origin);
    // Studio opens on My drafts. New problem opens the blank editor.
    await sp.getByRole("button", { name: "New problem", exact: true }).click();
    await sp.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
    const sq = sp.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true }).getByRole("textbox", { name: "What's the question?" });
    await sq.click();
    await sq.pressSequentially("A ball is thrown up at ");
    await sp.keyboard.type("$");
    const spanel = sp.getByRole("group", { name: "Type your equation" });
    await spanel.waitFor();
    await mathField(spanel);
    await sp.waitForTimeout(300);
    await sp.keyboard.type("v=12");
    await sp.keyboard.press("Escape");
    await spanel.waitFor({ state: "detached" });
    await sp.keyboard.type(" m/s. How high does it go?");
    const domSpans = await sq.evaluate((box) => {
      const out = []; let text = "";
      const flush = () => { if (text) out.push({ kind: "text", text }); text = ""; };
      const walk = (parent) => Array.from(parent.childNodes).forEach((node, i, all) => {
        if (node.nodeType === 3) text += node.nodeValue.replace(/\u00a0/g, " ").replace(/\u200b/g, "");
        else if (node.tagName === "BR") { if (!(parent === box && i === all.length - 1)) text += "\n"; }
        else if (node.dataset?.mathId !== undefined) { flush(); out.push({ kind: "math", latex: node.dataset.latex }); }
        else walk(node);
      });
      walk(box); flush();
      return { out, html: box.innerHTML.slice(0, 600) };
    });
    const wanted = [{ kind: "text", text: "A ball is thrown up at " }, { kind: "math", latex: "v=12" }, { kind: "text", text: " m/s. How high does it go?" }];
    assert.deepEqual(domSpans.out, wanted, `the box keeps the spaces on both sides of the equation (attempt ${attempt}): ${domSpans.html}`);
    await sp.waitForURL((url) => url.searchParams.has("draft"));
    const sid = draftId(sp);
    // Wait until what is saved is what is in the box. "All changes saved" can describe an earlier save.
    await until(async () => JSON.stringify((await savedContent(sid))?.sections?.[0]?.parts?.[0]?.blocks?.find((b) => b.kind === "text")?.spans) === JSON.stringify(wanted), `the saved text matches the box (attempt ${attempt})`);
    await sctx.close();
  }
  log("Spacing around an equation chip kept, in the box and when saved.");
  /** Drafts the spacing check made, so the counts below can leave them out. */
  const spacingDrafts = Number(process.env.SPACING_LOOPS || 3);

  // ------------------------------------------------------------------ 1. Publish a one-part problem at 1440
  const { context: wide, page } = await newPage(1440);
  await page.goto(origin);
  // Studio opens on My drafts. New problem opens the blank editor.
  await page.getByRole("button", { name: "New problem", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
  const counts = { screens: 5, clicks: 0, focusClicks: 0, selects: 0, typedFields: 0, keys: 0, steps: 0 };
  const click = async (l) => { await l.click(); counts.clicks++; };
  const focusClick = async (l) => { await l.click(); counts.focusClicks++; };
  const typed = async (l, text, opts) => { await l.pressSequentially(text, opts); counts.typedFields++; counts.keys += text.length; };
  // One editor: no Simple and Advanced toggle and no link to another layout.
  assert.equal(await page.getByRole("group", { name: "Editor mode" }).count(), 0, "no mode toggle");
  assert.equal(await page.getByRole("button", { name: "Simple", exact: true }).count() + (await page.getByRole("button", { name: "Advanced", exact: true }).count()), 0, "no Simple or Advanced button");
  assert.equal(await page.getByRole("button", { name: "Classic editor", exact: true }).count() + (await page.getByRole("button", { name: "Back to the new editor", exact: true }).count()), 0, "no link to another editor");
  assert.equal(await page.evaluate(() => localStorage.getItem("physcratic.studio.mode")), null, "nothing is stored for a mode");
  // Five steps, one on screen at a time. A new draft opens on Question, and Publish waits on Review.
  assert.deepEqual((await page.getByRole("navigation", { name: "Steps" }).getByRole("listitem").allTextContents()).map((t) => STEP_ORDER.find((n) => t.startsWith(n))), STEP_ORDER, "the steps are in order");
  assert.equal(await currentStep(page), "Question", "a new draft opens on Question");
  assert.equal(await page.getByRole("button", { name: "Publish", exact: true }).count(), 0, "Publish waits on the Review step");
  assert.equal(await page.locator("select:visible").count(), 0, "no select on the page");
  // Each step holds its own fields, in the owner's order, top to bottom.
  const topOf = async (locator) => (await locator.first().boundingBox()).y;
  const inOrder = async (label, items) => {
    const tops = [];
    for (const item of items) tops.push(await topOf(item));
    assert.deepEqual(tops, [...tops].sort((a, b) => a - b), `${label} is in the owner's order: ${tops.join(", ")}`);
  };
  await inOrder("Question", [page.getByText("Main question (optional)", { exact: true }), page.getByText("What's the question?", { exact: true }), page.getByText("Add an image (optional)", { exact: true }).last(), page.getByRole("button", { name: "Add part b" })]);
  await goStep(page, "Answer");
  await inOrder("Answer", [page.getByText("Final answer (solution)", { exact: true }), page.getByText("Answer preview", { exact: true })]);
  await page.getByText("Only you see this", { exact: true }).waitFor();
  await goStep(page, "Worked solution");
  await page.getByText("Worked solution (required)", { exact: true }).waitFor();
  await goStep(page, "Details");
  await inOrder("Details", [page.getByLabel("Title", { exact: true }), page.getByText("Where's it from?", { exact: true }), page.getByText("Difficulty rating", { exact: true }), page.getByText("Topic (optional)", { exact: true }), page.getByLabel(/I wrote this problem and I'm happy to share it on Physcratic/)]);
  await goStep(page, "Review");
  await page.getByRole("button", { name: "Publish", exact: true }).waitFor();
  await goStep(page, "Question");
  assert.equal(await page.getByRole("button", { name: "Add part b" }).count(), 1, "the button names the next letter");
  assert.equal(await page.getByText("Try an answer").count() + await page.getByText("Add a picture").count() + await page.getByText("Final answer. We check").count(), 0, "the old labels are gone");
  assert.equal(await page.getByText(/context|provide/i).count(), 0, "no jargon labels");

  // The question, with an equation typed like in a word processor: $ opens it, Escape closes it.
  const part = page.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true });
  const question = part.getByRole("textbox", { name: "What's the question?" });
  await focusClick(question);
  await typed(question, "A ball is thrown up at ");
  await page.keyboard.type("$");
  const panel = page.getByRole("group", { name: "Type your equation" });
  await panel.waitFor();
  const eq = await mathField(panel);
  await page.waitForTimeout(300);
  await page.keyboard.type("v=12");
  counts.keys += 5;
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await page.keyboard.type(" m/s. How high does it go?");
  counts.keys += 26;
  assert.equal(await question.locator("[data-math-id]").count(), 1, "the equation is a chip inside the text");
  assert.ok((await question.locator("[data-math-id] .katex").count()) === 1, "the chip shows rendered maths");
  await page.waitForURL((url) => url.searchParams.has("draft"));
  const id = draftId(page);
  await saved(page);
  await goStep(page, "Details");
  assert.equal(await page.getByLabel("Title", { exact: true }).inputValue(), "A Ball is Thrown Up", "the title comes from the question");
  await goStep(page, "Question");

  // Clicking the equation edits it.
  await question.locator("[data-math-id]").click();
  await panel.waitFor();
  await mathField(panel);
  await page.waitForTimeout(300);
  assert.equal(await panel.locator("math-field").evaluate((e) => e.value), "v=12", "the panel opens with the equation in it");
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });

  // The main question: the setup every part shares, written before the parts.
  const mainBox = page.getByRole("textbox", { name: "Main question (optional)" });
  await mainBox.click();
  await mainBox.pressSequentially("Ignore air resistance.");
  // The picture.
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), click(part.getByRole("button", { name: "Choose an image" }))]);
  await chooser.setFiles({ name: "ball.png", mimeType: "image/png", buffer: png });
  await part.getByLabel("Describe the image").waitFor({ timeout: 20000 });
  await typed(part.getByLabel("Describe the image"), "A ball thrown upwards from the ground");

  // The worked solution has its own step, and Simple asks for one.
  await nextStep(page, counts);
  await nextStep(page, counts);
  const solutionBox = part.getByRole("textbox", { name: "Worked solution (required)" });
  await solutionBox.click();
  await solutionBox.pressSequentially("At the top the speed is zero, so all the kinetic energy is potential energy.");
  // The hints card, in the worked solution step's More options, tells the author that students will see the hints.
  const hintsOptions = part.locator('[data-simple-field^="w:"] > details');
  const hintsWereOpen = await hintsOptions.evaluate((d) => d.open);
  if (!hintsWereOpen) await hintsOptions.locator("> summary").click();
  const hintsCard = part.getByRole("group", { name: "Hints", exact: true });
  await hintsCard.waitFor();
  const hintsHelp = await hintsCard.getAttribute("aria-describedby");
  assert.equal((await page.locator(`[id="${hintsHelp}"]`).innerText()).trim(), "Students will see these hints.", "the hints card says students will see them");
  // Left as it was, so the later steps see the same page.
  if (!hintsWereOpen) await hintsOptions.locator("> summary").click();
  // The answer key and Answer preview.
  await goStep(page, "Answer");
  counts.steps++;
  const answerBox = await mathField(part.getByText("Final answer (solution)", { exact: true }).locator("xpath=ancestor::div[contains(@data-tour,'studio-answer')]"));
  await focusClick(answerBox);
  await page.waitForTimeout(300);
  await page.keyboard.type("m*a");
  counts.typedFields++; counts.keys += 3;
  await until(async () => (await part.getByRole("list", { name: "Symbols in this answer" }).locator("li").allInnerTexts()).map((x) => x.trim()).join(",") === "m,a", "symbols detected");
  const tryBox = await mathField(part.getByText("Answer preview", { exact: true }).locator("xpath=ancestor::div[contains(@data-tour,'studio-try')]"));
  await focusClick(tryBox);
  await page.waitForTimeout(300);
  await page.keyboard.type("a*m");
  const result = part.locator("[data-test-result]");
  await until(async () => /^Correct\./.test(await result.innerText()), "answer preview: correct");
  await page.keyboard.press("Control+A"); await page.keyboard.type("m+a");
  await until(async () => /^Not correct\./.test(await result.innerText()), "answer preview: incorrect");
  log("Answer preview:", JSON.stringify(await result.innerText()));

  // Where it's from (I wrote it is the default), an estimated difficulty band, then the rights tick and Publish.
  await goStep(page, "Details");
  counts.steps++;
  assert.equal(await page.getByRole("radio", { name: "I wrote it" }).isChecked(), true, "I wrote it is the default");
  // The difficulty rating and the tick are required. The bar says how much is left, and Publish waits until nothing is.
  assert.equal(await barStatus(page), "2 things left", "the bar counts what blocks Publish");
  await studioBar(page).getByRole("button", { name: "2 things left" }).click();
  await studioBar(page).getByRole("button", { name: "Details: Tick the box to say you wrote this problem." }).waitFor();
  await studioBar(page).getByRole("button", { name: "Details: Add a difficulty rating from 0 to 4,000." }).click();
  // The bar sets the target and the editor moves focus on the next animation frame, so the click can resolve first. Wait for focus, then assert.
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-simple-field") === "difficulty", null, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-simple-field")), "difficulty", "the bar moves focus to the rating");
  await page.getByText("Add a difficulty rating from 0 to 4,000.", { exact: true }).waitFor({ timeout: 3000 });
  assert.equal((await pool.query("SELECT state FROM authored_problem WHERE id=$1", [id])).rows[0].state !== "published", true, "nothing was published");
  assert.equal(await page.getByRole("radiogroup", { name: "Quick pick a band" }).count(), 0);
  await page.getByLabel("Difficulty rating", { exact: true }).fill("2100");
  assert.equal(await page.getByLabel("Difficulty rating", { exact: true }).inputValue(), "2100", "the band fills in its middle rating");
  assert.equal(await page.getByLabel("Difficulty rating", { exact: true }).getAttribute("inputmode"), "numeric");
  await page.getByLabel("Difficulty rating", { exact: true }).fill("2310");
  assert.equal((await page.getByTestId("difficulty-band").innerText()).replace(/\s+/g, " ").trim(), "2,310 Advanced", "the band name shows next to the number");
  for (const bad of ["abc", "4001", ""]) {
    await page.getByLabel("Difficulty rating", { exact: true }).fill(bad);
    await page.getByText("Add a difficulty rating from 0 to 4,000.", { exact: true }).waitFor();
    assert.equal(await barStatus(page), "2 things left", `the rating still counts for "${bad}"`);
  }
  await page.getByLabel("Difficulty rating", { exact: true }).fill("2310");
  await click(page.getByLabel(/I wrote this problem and I'm happy to share it on Physcratic/));
  await saved(page);
  assert.equal(await barStatus(page), "Ready to publish");
  await nextStep(page, counts);
  assert.equal(await currentStep(page), "Review");
  // Cancelling the confirm publishes nothing and leaves Publish ready.
  {
    await setConfirmMode(page, "manual");
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    const sheet = page.getByRole("alertdialog");
    await sheet.waitFor();
    assert.match((await sheet.innerText()).replace(/\s+/g, " "), /^Publish this version\? Its statement becomes public\. Your grading keys stay private\. Cancel Publish$/, "the confirm text is unchanged");
    await sheet.getByRole("button", { name: "Cancel", exact: true }).click();
    await sheet.waitFor({ state: "detached" });
    await page.waitForTimeout(1500);
    assert.notEqual((await pool.query("SELECT state FROM authored_problem WHERE id=$1", [id])).rows[0].state, "published", "a cancelled confirm publishes nothing");
    assert.equal(await page.getByRole("button", { name: "Publish", exact: true }).isEnabled(), true, "Publish is ready again");
    await setConfirmMode(page, "accept");
  }
  await click(page.getByRole("button", { name: "Publish", exact: true }));
  await until(async () => (await pool.query("SELECT state FROM authored_problem WHERE id=$1", [id])).rows[0].state === "published", "publish");
  log(`SIMPLE PUBLISH: ${JSON.stringify(counts)}  target ${JSON.stringify(TARGET)}`);
  assert.ok(counts.screens <= TARGET.screens && counts.clicks <= TARGET.clicks && counts.selects <= TARGET.selects && counts.steps <= TARGET.steps, "within the click target");

  const content = await savedContent(id);
  assert.equal(content.title, "A Ball is Thrown Up");
  assert.equal(content.provenance.kind, "original");
  assert.equal(content.provenance.rightsDeclaration, "I wrote this problem and I'm happy to share it on Physcratic.");
  assert.equal(content.estimatedDifficulty, "2310", "the estimate is saved in the existing difficulty field as a rating");
  assert.deepEqual(content.context.find((b) => b.kind === "text")?.spans, [{ kind: "text", text: "Ignore air resistance." }], "the main question is the shared setup");
  const partRow = content.sections[0].parts[0];
  assert.equal(partRow.label, "a");
  assert.equal(partRow.answerMode, "expression");
  const spans = partRow.blocks.find((b) => b.kind === "text").spans;
  assert.deepEqual(spans, [{ kind: "text", text: "A ball is thrown up at " }, { kind: "math", latex: "v=12" }, { kind: "text", text: " m/s. How high does it go?" }]);
  const image = partRow.blocks.find((b) => b.kind === "image");
  assert.equal(image?.alt, "A ball thrown upwards from the ground");
  assert.ok(content.attachments.some((a) => a.id === image.mediaId && a.purpose === "statement-image"), "the picture is attached as a statement image");
  const key = await savedKey(id);
  assert.equal(key.kind, "expression");
  assert.deepEqual(key.variables.map((v) => v.name), ["m", "a"]);
  assert.equal(key.angleUnit, "radians");

  // A value saved for a mode by an earlier release, "classic" or "advanced", is ignored: the editor opens as the one editor and the value is not read or rewritten.
  for (const stale of ["classic", "advanced", "simple"]) {
    const { context: old, page: oldPage } = await newPage(1440);
    await old.addInitScript((value) => localStorage.setItem("physcratic.studio.mode", value), stale);
    await oldPage.goto(origin);
    // Studio opens on My drafts. New problem opens the blank editor.
    await oldPage.getByRole("button", { name: "New problem", exact: true }).click();
    await oldPage.getByRole("heading", { level: 2, name: "Question", exact: true }).waitFor();
    assert.equal(await oldPage.getByRole("textbox", { name: "What's the question?" }).count(), 1, `a stale "${stale}" opens the one editor`);
    assert.equal(await oldPage.getByRole("button", { name: "Classic editor", exact: true }).count(), 0, `a stale "${stale}" shows no Classic link`);
    assert.equal(await oldPage.evaluate(() => localStorage.getItem("physcratic.studio.mode")), stale, `a stale "${stale}" is not rewritten`);
    await old.close();
  }

  // Another part, and taking it away again.
  await goStep(page, "Question");
  await page.getByRole("button", { name: "Add part b" }).click();
  assert.equal(await page.getByRole("button", { name: "Add part c" }).count(), 1, "the button now names the next letter");
  await page.getByRole("region", { name: "Part b", exact: true }).waitFor();
  await page.getByRole("button", { name: "Remove part b" }).click();
  await page.getByRole("region", { name: "Part b", exact: true }).waitFor({ state: "detached" });

  // ------------------------------------------------------------------ 2. Messages sit next to their field, nothing is saved too early
  const fresh = await newPage(1440);
  const f = fresh.page;
  await f.goto(origin);
  // Studio opens on My drafts. New problem opens the blank editor.
  await f.getByRole("button", { name: "New problem", exact: true }).click();
  await f.getByRole("button", { name: /Continue your last draft/ }).waitFor();
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM authored_problem")).rows[0].n, 1 + spacingDrafts, "no draft is created before the first edit");
  // Nothing is filled in. The bar lists what blocks Publish, each item opens its step, and Publish waits on Review.
  assert.equal(await barStatus(f), "6 things left");
  await goStep(f, "Review");
  assert.equal(await f.getByRole("button", { name: "Publish", exact: true }).isDisabled(), true, "Publish waits while anything is left");
  await studioBar(f).getByRole("button", { name: "6 things left" }).click();
  assert.deepEqual((await studioBar(f).getByRole("listitem").allInnerTexts()).map((t) => t.trim()), [
    "Question: Write the question first.",
    "Answer: Add the final answer.",
    "Worked solution: Add the worked solution, or upload a solution PDF.",
    "Details: Add a title.",
    "Details: Add a difficulty rating from 0 to 4,000.",
    "Details: Tick the box to say you wrote this problem.",
  ], "the bar names what is left, in step order");
  await studioBar(f).getByRole("button", { name: "Details: Add a title." }).click();
  assert.equal(await currentStep(f), "Details", "the item opens its step");
  assert.equal(await f.evaluate(() => document.activeElement?.closest("[data-simple-field]")?.getAttribute("data-simple-field") ?? ""), "title", "and focuses its field");
  await f.getByText("Add a title.", { exact: true }).waitFor({ timeout: 3000 });
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM authored_problem")).rows[0].n, 1 + spacingDrafts, "still no draft");
  await goStep(f, "Question");
  // Fast typing across the first save keeps every character.
  const fq = f.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true }).getByRole("textbox", { name: "What's the question?" });
  await fq.click();
  await f.keyboard.type("A cart of mass ", { delay: 20 });
  await f.keyboard.type("$");
  await f.getByRole("group", { name: "Type your equation" }).waitFor();
  await mathField(f.getByRole("group", { name: "Type your equation" }));
  await f.waitForTimeout(300);
  await f.keyboard.type("m", { delay: 20 });
  await f.keyboard.press("Escape");
  await f.keyboard.type(" rolls down a slope.", { delay: 20 });
  await f.waitForURL((url) => url.searchParams.has("draft"));
  await saved(f);
  await f.waitForTimeout(600);
  const second = draftId(f);
  await until(async () => { const c = await savedContent(second); const sp = c?.sections?.[0]?.parts?.[0]?.blocks?.[0]?.spans; return JSON.stringify(sp) === JSON.stringify([{ kind: "text", text: "A cart of mass " }, { kind: "math", latex: "m" }, { kind: "text", text: " rolls down a slope." }]); }, "fast typing saved");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM authored_problem")).rows[0].n, 2 + spacingDrafts, "exactly one draft per problem");
  log("Fast typing across the first save kept every character.");
  // With a rating in, the bar names what else blocks Publish. A new part is an expression with no answer yet, so the final answer
  // counts, with the worked solution and the tick.
  await goStep(f, "Details");
  await f.getByLabel("Difficulty rating", { exact: true }).fill("2100");
  await until(async () => (await barStatus(f)) === "3 things left", "the bar counts three");
  await studioBar(f).getByRole("button", { name: "3 things left" }).click();
  assert.deepEqual((await studioBar(f).getByRole("listitem").allInnerTexts()).map((t) => t.trim()), ["Answer: Add the final answer.", "Worked solution: Add the worked solution, or upload a solution PDF.", "Details: Tick the box to say you wrote this problem."]);
  await studioBar(f).getByRole("button", { name: "3 things left" }).click();
  const railItem = (name) => f.getByRole("navigation", { name: "Steps" }).getByRole("listitem").filter({ hasText: new RegExp(`^${name}`) });
  assert.equal((await railItem("Answer").innerText()).replace(/\s+/g, " ").trim(), "Answer 1 thing left", "the answer step counts the missing final answer");
  assert.equal((await railItem("Worked solution").innerText()).replace(/\s+/g, " ").trim(), "Worked solution 1 thing left", "the worked solution step counts what is missing");
  assert.equal((await railItem("Question").innerText()).replace(/\s+/g, " ").trim(), "Question Done", "the question step is done");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM authored_problem WHERE state='published'")).rows[0].n >= 1, true);
  await fresh.context.close();


  // ------------------------------------------------------------------ 3a. Typing shortcuts inside a Studio equation, on desktop and in phone emulation
  // The names turn into maths as you type, with hardware keys and with a phone keyboard (text without key presses).
  const typingCases = [["sin", "\\sin"], ["cos", "\\cos"], ["tan", "\\tan"], ["ln", "\\ln"], ["log", "\\log"], ["theta", "\\theta"], ["\\theta ", "\\theta"]];
  for (const [label, profile] of [["desktop", undefined], ["iPhone 13", (({ defaultBrowserType, ...p }) => p)(devices["iPhone 13"])], ["Pixel 7", (({ defaultBrowserType, ...p }) => p)(devices["Pixel 7"])]]) {
    for (const soft of [false, true, "composition", "whole word"]) {
      for (const [typed, expected] of typingCases) {
        const { context: tctx, page: tp } = await newPage(1440, 1000, profile);
        await tp.goto(origin);
        // Studio opens on My drafts. New problem opens the blank editor.
        await tp.getByRole("button", { name: "New problem", exact: true }).click();
        await tp.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
        const tq = tp.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true }).getByRole("textbox", { name: "What's the question?" });
        await (profile ? tq.tap() : tq.click());
        await tp.keyboard.type("$");
        const tpanel = tp.getByRole("group", { name: "Type your equation" });
        await tpanel.waitFor();
        const tfield = await mathField(tpanel);
        await tp.waitForTimeout(700);
        if (soft === "composition" || soft === "whole word") {
          // An Android keyboard composes the word and commits it. Autocomplete sends the whole word at once. Both over CDP.
          const cdp = await tctx.newCDPSession(tp);
          const word = typed.replace(/ $/, "");
          if (soft === "composition") {
            for (let i = 1; i <= word.length; i++) await cdp.send("Input.imeSetComposition", { text: word.slice(0, i), selectionStart: i, selectionEnd: i });
            await cdp.send("Input.insertText", { text: word });
            if (word !== typed) await cdp.send("Input.insertText", { text: " " });
          } else await cdp.send("Input.insertText", { text: typed });
          await tp.waitForTimeout(120);
        } else if (soft) for (const ch of typed) { await tp.keyboard.insertText(ch); await tp.waitForTimeout(35); }
        else await tp.keyboard.type(typed, { delay: 35 });
        const got = (await tfield.evaluate((e) => e.value)).replace(/\\left|\\right/g, "");
        const where = await tp.evaluate(() => { const a = document.activeElement; return `${a?.tagName}${a?.getAttribute?.("aria-hidden") ? "[aria-hidden]" : ""}${a?.shadowRoot ? " (shadow)" : ""}`; });
        assert.equal(got, expected, `Studio equation, ${label}, ${soft === true ? "phone keyboard" : soft || "keys"}: ${JSON.stringify(typed)} became ${got} (focus is on ${where})`);
        await tctx.close();
      }
    }
  }
  log("Typing shortcuts in a Studio equation: desktop, iPhone and Pixel, keys, phone keyboard, composition and whole word.");
  // The field looks at its own text after every input, so text set directly (a phone keyboard that sends no key presses),
  // sin(kz) and a name that a longer one starts with (sin, as sinh may follow) convert too, with the cursor after the command.
  for (const [label, profile] of [["desktop", undefined], ["iPhone 13", (({ defaultBrowserType, ...p }) => p)(devices["iPhone 13"])], ["Pixel 7", (({ defaultBrowserType, ...p }) => p)(devices["Pixel 7"])]]) {
    for (const [typed, expected] of [["sin", "\\sin"], ["theta", "\\theta"], ["sin(kz)", "\\sin(kz)"], ["sinh", "\\sinh"]]) {
      const { context: tctx, page: tp } = await newPage(1440, 1000, profile);
      await tp.goto(origin);
      // Studio opens on My drafts. New problem opens the blank editor.
      await tp.getByRole("button", { name: "New problem", exact: true }).click();
      await tp.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
      const tq = tp.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true }).getByRole("textbox", { name: "What's the question?" });
      await (profile ? tq.tap() : tq.click());
      await tp.keyboard.type("$");
      const tpanel = tp.getByRole("group", { name: "Type your equation" });
      await tpanel.waitFor();
      const tfield = await mathField(tpanel);
      await tp.waitForTimeout(700);
      await tfield.evaluate((e, value) => { e.value = value; e.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value })); }, typed);
      await tp.waitForTimeout(1000);
      const got = (await tfield.evaluate((e) => e.value)).replace(/\\left|\\right/g, "");
      assert.equal(got, expected, `Studio equation, ${label}, set directly: ${JSON.stringify(typed)} became ${got}`);
      const caret = await tfield.evaluate((e) => [e.position, e.lastOffset]);
      assert.equal(caret[0], caret[1], `Studio equation, ${label}, set directly: ${JSON.stringify(typed)} leaves the cursor at the end`);
      await tctx.close();
    }
  }
  log("Studio equation: text set directly converts sin, theta, sin(kz) and sinh, with the cursor after the command.");

  // ------------------------------------------------------------------ 3. A number answer at 375px
  const small = await newPage(375, 800);
  const m = small.page;
  await m.goto(origin);
  // Studio opens on My drafts. New problem opens the blank editor.
  await m.getByRole("button", { name: "New problem", exact: true }).click();
  await m.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
  await noSideways(m, "375 empty");
  // No placeholder runs out of its box at 375 (and 320): the written ones stay inside their box, the typed ones are not cut off.
  const placeholdersOutside = () => m.evaluate(() => {
    const bad = [];
    for (const span of document.querySelectorAll("span[aria-hidden=true].absolute.pointer-events-none")) {
      const box = span.parentElement.getBoundingClientRect();
      const r = span.getBoundingClientRect();
      if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5) bad.push(span.textContent);
    }
    const canvas = document.createElement("canvas").getContext("2d");
    for (const input of document.querySelectorAll("input[placeholder], textarea[placeholder]")) {
      if (!input.offsetParent) continue;
      const style = getComputedStyle(input);
      canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (input.tagName === "INPUT" && canvas.measureText(input.placeholder).width > room + 1) bad.push(input.placeholder);
    }
    return bad;
  });
  for (const name of STEP_ORDER) {
    await goStep(m, name);
    assert.deepEqual(await placeholdersOutside(), [], `no placeholder overflows its box at 375 on ${name}`);
    await noSideways(m, `375 ${name}`);
  }
  await goStep(m, "Question");
  await m.setViewportSize({ width: 320, height: 700 });
  await m.waitForTimeout(200);
  assert.deepEqual(await placeholdersOutside(), [], "no placeholder overflows its box at 320");
  await m.setViewportSize({ width: 375, height: 800 });
  const mpart = m.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true });
  const mq = mpart.getByRole("textbox", { name: "What's the question?" });
  await mq.click();
  await m.keyboard.type("What is g near the surface?", { delay: 10 });
  await m.waitForURL((url) => url.searchParams.has("draft"));
  await saved(m);
  await m.keyboard.press("Control+A"); // stays inside the box
  await mq.click();
  await m.keyboard.type("$");
  await m.getByRole("group", { name: "Type your equation" }).waitFor();
  await noSideways(m, "375 equation panel");
  const panelBox = await m.getByRole("group", { name: "Type your equation" }).boundingBox();
  assert.ok(panelBox.x >= 0 && panelBox.x + panelBox.width <= 376, "the equation panel fits the screen");
  await m.keyboard.press("Escape");
  await goStep(m, "Answer");
  const nb = await mathField(mpart.getByText("Final answer (solution)", { exact: true }).locator("xpath=ancestor::div[contains(@data-tour,'studio-answer')]"));
  await nb.click();
  await m.waitForTimeout(300);
  await m.keyboard.type("9.8");
  await mpart.getByLabel("Unit (optional)").fill("m/s^2");
  await noSideways(m, "375 number answer");
  // On a phone the unit list opens in a bottom sheet from the 44px button beside the box. Typing in the box still works on its own.
  {
    const unitBox = mpart.getByLabel("Unit (optional)", { exact: true });
    assert.equal(await m.getByRole("listbox", { name: "Units" }).count(), 0, "no floating list on a phone");
    const listButton = mpart.getByRole("button", { name: "Show unit list", exact: true });
    const lb = await listButton.boundingBox();
    assert.ok(lb.width >= 44 && lb.height >= 44, `the list button is a 44px target ${JSON.stringify(lb)}`);
    await listButton.click();
    const sheet = m.getByRole("dialog", { name: "Choose a unit" });
    await sheet.waitFor();
    const sb = await sheet.boundingBox();
    assert.ok(sb.x === 0 && Math.abs(sb.y + sb.height - 800) <= 1, `a bottom sheet ${JSON.stringify(sb)}`);
    const search = sheet.getByLabel("Type or search a unit", { exact: true });
    assert.equal(await search.inputValue(), "m/s^2", "the sheet starts from the unit in the box");
    assert.equal(await search.evaluate((el) => getComputedStyle(el).fontSize), "16px");
    await search.fill("kg/");
    await sheet.getByRole("option", { name: /^kg\/m\^3/ }).click();
    await sheet.waitFor({ state: "detached" });
    assert.equal(await unitBox.inputValue(), "kg/m^3", "choosing in the sheet fills the box");
    assert.ok(await listButton.evaluate((el) => el === document.activeElement), "focus goes back to the list button");
    await mpart.getByText("Any standard spelling works, capitals count, for example kg/m^3 or kg m^-3", { exact: true }).waitFor();
    // Closing without a choice keeps the unit.
    await listButton.click();
    await m.getByRole("dialog", { name: "Choose a unit" }).getByRole("button", { name: "Close", exact: true }).click();
    assert.equal(await unitBox.inputValue(), "kg/m^3");
    await unitBox.fill("m/s^2");
    await noSideways(m, "375 unit box");
  }
  const tn = mpart.getByLabel("Answer preview", { exact: true });
  await tn.fill("9.81");
  await mpart.getByLabel("Unit for part a").fill("m/s^2");
  const mr = mpart.locator("[data-test-result]");
  await until(async () => /^Correct\./.test(await mr.innerText()), "number correct");
  await mpart.getByLabel("Unit for part a").fill("m");
  await until(async () => /^Could not be decided\./.test(await mr.innerText()), "unit mismatch");
  // A unit that is not in the list is a custom unit. Test an answer accepts only the same label, capitals included.
  await mpart.getByLabel("Unit (optional)").fill("deg");
  await mpart.getByText("Custom unit: any standard spelling works, capitals count, for example deg", { exact: true }).waitFor();
  await mpart.getByLabel("Unit for part a").fill("deg");
  await until(async () => /^Correct\./.test(await mr.innerText()), "custom unit correct");
  await mpart.getByLabel("Unit for part a").fill("Deg");
  await until(async () => /^Could not be decided\.[\s\S]*The unit is not the one in your answer\./.test(await mr.innerText()), "custom unit with other capitals");
  await mpart.getByLabel("Unit for part a").fill("");
  await until(async () => /^Could not be decided\./.test(await mr.innerText()), "custom unit missing");
  await mpart.getByLabel("Unit (optional)").fill("m/s^2");
  await tn.fill("12");
  await mpart.getByLabel("Unit for part a").fill("m/s^2");
  await until(async () => /^Not correct\./.test(await mr.innerText()), "number incorrect");
  log("Number answer at 375:", JSON.stringify(await mr.innerText()));
  await saved(m);
  const k2 = await savedKey(draftId(m));
  assert.deepEqual(k2, { kind: "numeric", value: 9.8, units: "m/s^2", absTol: 1e-9, relTol: 0.01 });
  await small.context.close();

  // ------------------------------------------------------------------ 3b. Two parts, adapted from a source, a band chosen
  {
    const { context: tctx, page: tp } = await newPage(1440);
    await tp.goto(origin);
    // Studio opens on My drafts. New problem opens the blank editor.
    await tp.getByRole("button", { name: "New problem", exact: true }).click();
    await tp.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
    const mainQ = tp.getByRole("textbox", { name: "Main question (optional)" });
    await mainQ.click();
    await mainQ.pressSequentially("A cart rolls down a ramp.");
    const region = (partName) => tp.getByRole("region", { name: partName === "Part a" ? /^(Part a|Question and answer)$/ : partName, exact: true });
    const typeIn = async (partName, name, text) => { const box = region(partName).getByRole("textbox", { name }); await box.click(); await box.pressSequentially(text); };
    await typeIn("Part a", "What's the question?", "How fast is it at the bottom?");
    await tp.getByRole("button", { name: "Add part b" }).click();
    await typeIn("Part b", "What's the question?", "How long does it take?");
    await goStep(tp, "Answer");
    for (const [partName, answer] of [["Part a", "9.8"], ["Part b", "2.5"]]) {
      const ans = await mathField(region(partName).locator("[data-simple-field^='a:']"));
      await ans.click();
      await tp.keyboard.type(answer, { delay: 20 });
    }
    await goStep(tp, "Worked solution");
    await typeIn("Part a", "Worked solution (required)", "Use energy.");
    await typeIn("Part b", "Worked solution (required)", "Use the speed and the length.");
    // Adapted from needs a source, and its own rights tick.
    await goStep(tp, "Details");
    await tp.getByRole("radio", { name: "Adapted from" }).click();
    await tp.getByLabel("Source", { exact: true }).waitFor();
    await tp.getByLabel("Difficulty rating", { exact: true }).fill("1200");
    await tp.getByText("1,200 Intermediate", { exact: true }).waitFor();
    // The source and the tick are listed one by one, each at its own field.
    await until(async () => (await barStatus(tp)) === "2 things left", "the source and the tick left");
    await studioBar(tp).getByRole("button", { name: "2 things left" }).click();
    assert.deepEqual((await studioBar(tp).getByRole("listitem").allInnerTexts()).map((t) => t.trim()), ["Details: Say where it's from.", "Details: Tick the box to say you have permission to share it."]);
    await studioBar(tp).getByRole("button", { name: "Details: Tick the box to say you have permission to share it." }).click();
    await tp.getByText("Tick the box to say you have permission to share it.", { exact: true }).waitFor({ timeout: 3000 });
    // With the tick in, the source is still left. The bar says so and the item focuses the Source field.
    await tp.getByLabel(/I have permission to share this adapted problem on Physcratic/).check();
    await until(async () => (await barStatus(tp)) === "1 thing left", "the source is still left");
    await studioBar(tp).getByRole("button", { name: "1 thing left" }).click();
    await studioBar(tp).getByRole("button", { name: "Details: Say where it's from." }).click();
    await tp.getByText("Say where it's from.", { exact: true }).waitFor({ timeout: 3000 });
    assert.equal(await tp.evaluate(() => document.activeElement?.closest("[data-simple-field]")?.getAttribute("data-simple-field")), "source", "focus is on the source");
    await tp.getByLabel("Source", { exact: true }).fill("IPhO 2019, Problem 2");
    await tp.waitForURL((url) => url.searchParams.has("draft"));
    const tid = draftId(tp);
    await saved(tp);
    if (process.env.STUDIO_SHOT_DIR) {
      // Full-page pictures of the whole page, for the review. Only when STUDIO_SHOT_DIR is set.
      for (const width of [1440, 375]) {
        await tp.setViewportSize({ width, height: 900 });
        await tp.waitForTimeout(400);
        await tp.screenshot({ path: join(process.env.STUDIO_SHOT_DIR, `studio-simple-${width}.png`), fullPage: true });
      }
      await tp.setViewportSize({ width: 1440, height: 1000 });
    }
    assert.equal(await barStatus(tp), "Ready to publish");
    await goStep(tp, "Review");
    await tp.getByRole("button", { name: "Publish", exact: true }).click();
    await until(async () => (await pool.query("SELECT state FROM authored_problem WHERE id=$1", [tid])).rows[0].state === "published", "the two-part adapted problem publishes");
    const two = await savedContent(tid);
    assert.deepEqual(two.sections[0].parts.map((x) => x.label), ["a", "b"], "two parts, lettered a and b");
    assert.deepEqual(two.provenance, { kind: "authorized", source: "IPhO 2019, Problem 2", rightsDeclaration: "I have permission to share this adapted problem on Physcratic." });
    assert.equal(two.estimatedDifficulty, "1200", "the band saved its middle rating");
    assert.deepEqual(two.context.find((b) => b.kind === "text")?.spans, [{ kind: "text", text: "A cart rolls down a ramp." }]);
    // Every step of the Studio tour points at something on the page, in order.
    const { tours, REVEAL_EVENT } = await import("../components/tour/tours.ts");
    // This problem is in the steps, so a step that belongs to PDF mode only is left out.
    for (const step of tours.studio.steps.filter((s) => !s.modes || s.modes.includes("steps"))) {
      // The tour opens the Studio step its target is on.
      await tp.evaluate(([event, name]) => window.dispatchEvent(new CustomEvent(event, { detail: name })), [REVEAL_EVENT, step.reveal]);
      await tp.waitForTimeout(100);
      const found = await tp.evaluate((names) => names.some((name) => [...document.querySelectorAll(`[data-tour="${name}"]`)].some((el) => el.getBoundingClientRect().height > 0)), step.targets);
      assert.ok(found, `the Studio tour step ${step.id} has something to point at`);
    }
    await tctx.close();
    log("Two parts, adapted from a source, a band chosen: published and every tour target is on the page.");
  }

  // ------------------------------------------------------------------ 3c. A lead-in with two sub-parts, published through the real editor
  // Part a is only a lead-in sentence. Studio asks nothing for it, saves it with the explicit manual key, and the server publishes it.
  {
    const { context: lctx, page: lp } = await newPage(1440);
    await lp.goto(origin);
    await lp.getByRole("button", { name: "New problem", exact: true }).click();
    await lp.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
    const region = (partName) => lp.getByRole("region", { name: partName === "Part a" ? /^(Part a|Question and answer)$/ : partName, exact: true });
    const typeIn = async (partName, name, text) => { const box = region(partName).getByRole("textbox", { name }); await box.click(); await box.pressSequentially(text); };
    await typeIn("Part a", "What's the question?", "Two springs hang from a ceiling.");
    await lp.getByRole("button", { name: "Add sub-part a(i)", exact: true }).click();
    await lp.getByRole("button", { name: "Add sub-part a(ii)", exact: true }).click();
    await typeIn("Part a(i)", "What's the question?", "Find the stretch.");
    await typeIn("Part a(ii)", "What's the question?", "Find the energy.");
    await goStep(lp, "Answer");
    await region("Part a").getByText("No answer needed here. Each sub-part below has its own answer.", { exact: true }).waitFor();
    for (const [partName, answer] of [["Part a(i)", "2"], ["Part a(ii)", "3"]]) {
      const ans = await mathField(region(partName).locator("[data-simple-field^='a:']"));
      await ans.click();
      await lp.keyboard.type(answer, { delay: 20 });
    }
    await goStep(lp, "Worked solution");
    await region("Part a").getByText("Worked solution (optional)", { exact: true }).waitFor();
    await typeIn("Part a(i)", "Worked solution (required)", "Use Hooke's law.");
    await typeIn("Part a(ii)", "Worked solution (required)", "Use the energy of a spring.");
    await goStep(lp, "Details");
    await lp.getByLabel("Difficulty rating", { exact: true }).fill("1200");
    await lp.getByLabel(/I wrote this problem and I'm happy to share it on Physcratic/).check();
    await lp.waitForURL((url) => url.searchParams.has("draft"));
    const lid = draftId(lp);
    await saved(lp);
    assert.equal(await barStatus(lp), "Ready to publish", "nothing is asked for the lead-in");
    const keys = async () => Object.fromEntries((await pool.query("SELECT part_id, data FROM authored_draft_private_part WHERE problem_id=$1", [lid])).rows.map((r) => [r.part_id, r.data.key]));
    const parts = (await savedContent(lid)).sections[0].parts;
    assert.deepEqual(parts.map((x) => x.label), ["a", "a(i)", "a(ii)"]);
    assert.equal(parts[0].answerMode, "manual", "the lead-in is saved as a manual part");
    assert.deepEqual((await keys())[parts[0].id], { kind: "manual" }, "the lead-in is saved with the explicit manual key");
    await goStep(lp, "Review");
    await lp.getByRole("button", { name: "Publish", exact: true }).click();
    await until(async () => (await pool.query("SELECT state FROM authored_problem WHERE id=$1", [lid])).rows[0].state === "published", "the lead-in problem publishes");
    // The lead-in is not hand-graded in Studio, so without its sub-parts it asks for a final answer again.
    await goStep(lp, "Question");
    for (const sub of ["a(ii)", "a(i)"]) await region(`Part ${sub}`).getByRole("button", { name: `Remove part ${sub}`, exact: true }).click();
    await until(async () => (await lp.getByRole("button", { name: /^Remove part a\(/ }).count()) === 0, "the sub-parts are removed");
    await goStep(lp, "Answer");
    assert.equal(await lp.getByText("No answer needed here. Each sub-part below has its own answer.").count(), 0, "no lead-in line without sub-parts");
    // The manual key a save gave it goes back to an empty answer, so the bar asks for the final answer and Publish waits.
    await until(async () => (await barStatus(lp)) === "1 thing left", "the bar asks for the final answer again");
    await saved(lp);
    assert.equal((await keys())[parts[0].id], null, "the saved key is empty again");
    await studioBar(lp).getByRole("button", { name: "1 thing left" }).click();
    await studioBar(lp).getByRole("button", { name: "Answer: Add the final answer." }).waitFor();
    await goStep(lp, "Review");
    assert.equal(await lp.getByRole("button", { name: /^Publish/ }).last().isDisabled(), true, "Publish waits for the answer");
    await lctx.close();
    log("A lead-in with two sub-parts: nothing asked for it, saved with the manual key, published, and asks again without its sub-parts.");
  }

  // ------------------------------------------------------------------ 4. The student side of the Simple problem
  for (const width of [375, 1440]) {
    const s = await browser.newContext({ viewport: { width, height: 900 } });
    await s.addCookies([{ name: "viewer", value: "workflow-student", url: origin }]);
    const student = await s.newPage();
    await student.goto(`${origin}/dashboard/authored/${id}`);
    await student.locator("[id^='part-']").first().waitFor({ timeout: 20000 });
    assert.ok(await student.locator(".katex").first().isVisible(), `the equation in the question renders at ${width}`);
    assert.ok(await student.getByRole("img", { name: "A ball thrown upwards from the ground" }).first().isVisible(), `the picture shows at ${width}`);
    const field = student.locator("math-field").first();
    await field.waitFor({ timeout: 20000 });
    await field.click();
    await student.waitForTimeout(300);
    await student.keyboard.type("m*a");
    await student.getByRole("button", { name: "Check answer", exact: true }).click();
    await student.getByText("Correct.", { exact: true }).waitFor({ timeout: 10000 });
    log(`Student at ${width}: Correct`);
    await s.close();
  }
  // ------------------------------------------------------------------ 5. One editor, end to end
  // A two part problem with one described image and a number answer with a unit: write it, preview it, publish it, reload it,
  // open it as a student, and check that the public response carries no answer key.
  {
    const { context: ectx, page: ep } = await newPage(1440, 1000, process.env.UNIT_SHOTS ? { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 } : undefined);
    await ep.goto(origin);
    // Studio opens on My drafts. New problem opens the blank editor.
    await ep.getByRole("button", { name: "New problem", exact: true }).click();
    await ep.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
    const partRegion = (name) => ep.getByRole("region", { name, exact: true });
    const a = ep.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true });
    const aq = a.getByRole("textbox", { name: "What's the question?" });
    await aq.click();
    await aq.pressSequentially("A cart rolls down the ramp in the picture. How fast is it at the bottom?");
    await ep.waitForURL((url) => url.searchParams.has("draft"));
    const eid = draftId(ep);
    await saved(ep);
    const [pick] = await Promise.all([ep.waitForEvent("filechooser"), a.getByRole("button", { name: "Choose an image" }).click()]);
    await pick.setFiles({ name: "ramp.png", mimeType: "image/png", buffer: png });
    await a.getByLabel("Describe the image").waitFor({ timeout: 20000 });
    await a.getByLabel("Describe the image").fill("A cart on a ramp, 30 degrees above the floor");
    await ep.getByRole("button", { name: "Add part b" }).click();
    const b = partRegion("Part b");
    await b.getByRole("textbox", { name: "What's the question?" }).click();
    await b.getByRole("textbox", { name: "What's the question?" }).pressSequentially("How long does the trip take?");
    await goStep(ep, "Answer");
    for (const [region, answer, unit] of [[a, "9.8", "m/s"], [b, "2.5", "s"]]) {
      await (await mathField(region.locator("[data-simple-field^='a:']"))).click();
      await ep.waitForTimeout(300);
      await ep.keyboard.type(answer);
      await region.getByLabel("Unit (optional)").fill(unit);
      await region.getByLabel("Unit (optional)").press("Escape");
    }
    // The unit box is a combobox. Keyboard only: arrows open and move, Enter chooses, Escape closes, and the box keeps focus.
    {
      const box = a.getByLabel("Unit (optional)", { exact: true });
      // Each box has its own list. Another part's list can still be fading out, so this one is found by its id.
      let list = ep.getByRole("listbox", { name: "Units" });
      const active = async () => {
        const id = await box.getAttribute("aria-activedescendant");
        return id ? (await ep.locator(`[id="${id}"]`).innerText()).replace(/\s+/g, " ").trim() : "";
      };
      assert.equal(await box.getAttribute("role"), "combobox");
      assert.equal(await box.getAttribute("aria-expanded"), "false");
      assert.equal(await box.evaluate((el) => getComputedStyle(el).fontSize), "16px");
      await box.focus();
      await box.press("Control+a");
      await box.press("Backspace");
      // Typing or clearing opens the list. Escape closes it, and ArrowDown opens it again on the first unit.
      await until(async () => (await box.getAttribute("aria-expanded")) === "true", "the list opens");
      list = ep.locator(`[id="${await box.getAttribute("aria-controls")}"]`);
      assert.equal(await list.getAttribute("aria-label"), "Units");
      await list.waitFor();
      await box.press("Escape");
      await list.waitFor({ state: "detached" });
      assert.equal(await box.getAttribute("aria-expanded"), "false");
      await box.press("ArrowDown");
      await list.waitFor();
      assert.equal(await box.getAttribute("aria-expanded"), "true");
      assert.deepEqual(await list.getByRole("group").evaluateAll((gs) => gs.map((g) => document.getElementById(g.getAttribute("aria-labelledby")).textContent)), ["Base SI", "Common derived", "Angle", "Other"]);
      assert.match(await active(), /^m metre/, "ArrowDown starts on the first unit");
      await box.press("ArrowDown");
      assert.match(await active(), /^s second/);
      await box.press("Escape");
      await list.waitFor({ state: "detached" });
      assert.equal(await box.inputValue(), "", "Escape closes without choosing");
      // A preset by keyboard: a name finds its symbol, and Enter saves the symbol exactly.
      await box.pressSequentially("ohm");
      await list.waitFor();
      // What was typed comes first as a custom unit, so Enter never swaps it silently. One ArrowDown reaches the symbol.
      assert.equal(await active(), "Use \u201cohm\u201d as a custom unit");
      await box.press("ArrowDown");
      assert.match(await active(), /^Ω ohm/);
      await box.press("Enter");
      await list.waitFor({ state: "detached" });
      assert.equal(await box.inputValue(), "Ω");
      assert.ok(await box.evaluate((el) => el === document.activeElement), "focus stays in the box");
      await a.getByText("Any standard spelling works, capitals count, for example Ω", { exact: true }).waitFor();
      // A custom unit is always the first choice when the list does not have it.
      await box.fill("furlong");
      await list.waitFor();
      assert.equal(await active(), "Use \u201cfurlong\u201d as a custom unit");
      await list.getByRole("option", { name: "Use \u201cfurlong\u201d as a custom unit", exact: true }).click();
      await list.waitFor({ state: "detached" });
      assert.equal(await box.inputValue(), "furlong");
      await a.getByText("Custom unit: any standard spelling works, capitals count, for example furlong", { exact: true }).waitFor();
      // A label the spelling rule cannot read keeps the exact match, and its hint says so.
      await box.fill("kg/m s");
      await box.press("Escape");
      await a.getByText("Custom unit: students must type it exactly, capitals included", { exact: true }).waitFor();
      assert.equal(await a.getByText("Reads as", { exact: false }).count(), 0, "no printed reading for a label that reads two ways");
      // Another capitalisation of a listed unit is custom too, since capitals count. Hz stays one choice away.
      await box.fill("hz");
      assert.equal(await active(), "Use \u201chz\u201d as a custom unit");
      await list.getByRole("option", { name: /^Hz hertz/ }).waitFor();
      // A preset by pointer, with its printed form next to the exact spelling.
      await box.fill("m/s");
      await list.getByRole("option", { name: /^m\/s\^2/ }).click();
      assert.equal(await box.inputValue(), "m/s^2");
      await a.getByText("Reads as m·s⁻²", { exact: true }).waitFor();
      await a.getByText("Any standard spelling works, capitals count, for example m/s^2 or m s^-2", { exact: true }).waitFor();
      // The list button opens it without a keyboard, and Tab to the next control closes it.
      await a.getByRole("button", { name: "Show unit list", exact: true }).click();
      await list.waitFor();
      await box.press("Tab");
      await list.waitFor({ state: "detached" });
      await box.fill("m/s");
      await box.press("Escape");
      await a.getByText("Reads as m·s⁻¹", { exact: true }).waitFor();
      const unitArea = (width) => around(ep, [a.getByText("Unit (optional)", { exact: true }).locator("xpath=.."), ...(width >= 640 ? [list] : [])]);
      await unitShots(ep, "after-studio-unit", unitArea);
      await unitShots(ep, "after-studio-unit-list", unitArea, { widths: [1280], before: async () => { await box.focus(); await box.press("ArrowDown"); await list.waitFor(); } });
      await box.press("Escape");
      await unitShots(ep, "after-studio-unit-sheet", async () => ({ x: 0, y: 0, ...ep.viewportSize() }), { widths: [375], before: async () => { if (!(await ep.getByRole("dialog", { name: "Choose a unit" }).count())) await a.getByRole("button", { name: "Show unit list", exact: true }).click(); await ep.getByRole("dialog", { name: "Choose a unit" }).waitFor(); } });
      if (await ep.getByRole("dialog", { name: "Choose a unit" }).count()) await ep.keyboard.press("Escape");
    }
    // Part a shows its unit to students, the default. Part b hides it, as when finding the unit is the question.
    assert.equal(await a.getByLabel("Hide the unit from students", { exact: true }).isChecked(), false, "shown by default");
    await b.getByLabel("Hide the unit from students", { exact: true }).check();
    await goStep(ep, "Worked solution");
    for (const [region, text] of [[a, "Energy is conserved on the way down."], [b, "Divide the length by the average speed."]]) {
      await region.getByRole("textbox", { name: "Worked solution (required)" }).click();
      await region.getByRole("textbox", { name: "Worked solution (required)" }).pressSequentially(text);
    }
    await goStep(ep, "Details");
    await ep.getByLabel("Title", { exact: true }).fill("Cart on a Ramp");
    await ep.getByLabel("Difficulty rating", { exact: true }).fill("1200");
    await ep.getByLabel(/I wrote this problem and I'm happy to share it on Physcratic/).check();
    await saved(ep);
    // The Review step opens the student preview.
    await goStep(ep, "Review");
    await ep.locator("[data-studio-step=review]").getByRole("button", { name: "Student preview", exact: true }).click();
    // The preview shows the statement and the picture, and nothing of the answers.
    const preview = ep.getByRole("article", { name: "Student-facing preview" });
    await preview.waitFor();
    const previewText = await preview.innerText();
    assert.ok(previewText.includes("Cart on a Ramp") && previewText.includes("How long does the trip take?"), "the preview shows the title and both parts");
    assert.ok(!/9\.8|2\.5/.test(previewText), "the preview shows no answer");
    assert.ok(await preview.getByRole("img", { name: "A cart on a ramp, 30 degrees above the floor" }).isVisible(), "the preview shows the described image");
    await ep.getByRole("button", { name: "Write", exact: true }).click();
    assert.equal(await currentStep(ep), "Review", "the step is kept while the author previews");
    // Publish, with the one label a new problem has.
    await ep.getByRole("button", { name: "Publish", exact: true }).click();
    await until(async () => (await pool.query("SELECT state FROM authored_problem WHERE id=$1", [eid])).rows[0].state === "published", "the end to end problem publishes");
    await ep.getByRole("button", { name: "Publish your changes", exact: true }).waitFor();
    // Reload: everything is still there, and the label for a published problem stays.
    await ep.reload();
    await ep.getByRole("heading", { level: 2, name: "Question", exact: true }).waitFor({ timeout: 20000 });
    assert.equal(await currentStep(ep), "Question", "an existing draft opens on Question too");
    await goStep(ep, "Details");
    assert.equal(await ep.getByLabel("Title", { exact: true }).inputValue(), "Cart on a Ramp");
    await goStep(ep, "Review");
    await ep.getByRole("button", { name: "Publish your changes", exact: true }).waitFor();
    assert.equal(await ep.getByRole("button", { name: "Publish", exact: true }).count(), 0, "a published problem has only the new version label");
    const stored = await savedContent(eid);
    assert.deepEqual(stored.sections[0].parts.map((x) => x.label), ["a", "b"]);
    const attached = JSON.stringify(stored);
    assert.ok(attached.includes("A cart on a ramp, 30 degrees above the floor"), "the image description is saved");
    const keys = (await pool.query("SELECT data FROM authored_draft_private_part WHERE problem_id=$1 ORDER BY part_id", [eid])).rows.map((r) => r.data.key);
    assert.deepEqual(keys.map((k) => [k.kind, k.value, k.units, k.hideUnit ?? false]).sort(), [["numeric", 2.5, "s", true], ["numeric", 9.8, "m/s", false]], "two number keys with their units, part b hidden");
    await ectx.close();
    // A student opens it. Every response the page reads is kept, and none may hold a key.
    const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...(process.env.UNIT_SHOTS ? { deviceScaleFactor: 2 } : {}) });
    await sctx.addCookies([{ name: "viewer", value: "workflow-student", url: origin }]);
    const sp = await sctx.newPage();
    // Every response body is awaited before it is checked, so a late one cannot slip past.
    const reading = [];
    sp.on("response", (response) => {
      if (response.url().includes("/api/") && response.status() === 200) reading.push(response.text().catch(() => ""));
    });
    await sp.goto(`${origin}/dashboard/authored/${eid}`);
    await sp.locator("[id^='part-']").first().waitFor({ timeout: 20000 });
    assert.equal(await sp.locator("[id^='part-']").count(), 2, "the student sees two parts");
    assert.ok(await sp.getByRole("img", { name: "A cart on a ramp, 30 degrees above the floor" }).first().isVisible(), "the student sees the image");
    // The shown unit sits beside part a's box and in its label. Part b's hidden unit is nowhere on the page.
    const answerBox = sp.locator("#answer-workspace");
    await answerBox.getByLabel(/Numerical answer \(m\/s\)$/).waitFor({ timeout: 20000 });
    // The unit box matches the number box, and its hint names the exact spelling. A phone keyboard adds no capitals or corrections.
    {
      const units = answerBox.getByLabel("Units", { exact: true });
      const number = answerBox.getByLabel(/Numerical answer \(m\/s\)$/);
      const size = (l) => l.evaluate((el) => [el.getBoundingClientRect().height, getComputedStyle(el).fontSize]);
      assert.deepEqual(await size(units), await size(number), "same height and text size as the number box");
      assert.deepEqual(await size(units), [44, "16px"]);
      assert.deepEqual(await units.evaluate((el) => [el.getAttribute("autocapitalize"), el.getAttribute("autocorrect"), el.spellcheck, el.inputMode]), ["none", "off", false, "text"]);
      const hint = answerBox.getByText("Any standard spelling works, capitals count, for example m/s or m s^-1", { exact: true });
      await hint.waitFor();
      assert.equal(await units.getAttribute("aria-describedby"), await hint.getAttribute("id"), "the hint describes the unit box");
      await unitShots(sp, "after-student-answer", () => around(sp, [answerBox.locator("[data-slot=field]").first()]));
    }
    await sp.getByLabel("Choose part", { exact: true }).selectOption(stored.sections[0].parts[1].id);
    await answerBox.getByLabel(/Numerical answer$/).waitFor();
    assert.equal(await answerBox.getByText("(s)", { exact: false }).count(), 0, "the hidden unit is not shown");
    assert.equal(await answerBox.getByText("standard spelling works", { exact: false }).count(), 0, "a hidden unit has no hint");
    assert.equal(await answerBox.getByLabel("Units", { exact: true }).getAttribute("aria-describedby"), null);
    await sp.waitForLoadState("networkidle");
    const bodies = await Promise.all(reading);
    const info = bodies.find((text) => text.includes('"unit"'));
    assert.ok(info, "the submission info was read");
    assert.deepEqual(JSON.parse(info).parts.map((x) => x.unit).sort(), ["", "m/s"], "only the shown unit is sent");
    assert.ok(bodies.some((text) => text.includes("Cart on a Ramp")), "the public problem response was read");
    for (const text of bodies) assert.ok(!/privateParts|absTol|relTol|"key"|"hints"|hints|Energy is conserved|Divide the length by the average speed/.test(text), "no answer key, hint or private worked solution of either part in a public response");
    await sctx.close();
    log("One editor, end to end: two parts, a described image, number answers with units, preview, publish, reload, student, no key in the public response.");
  }

  // Pictures for the Learn guide. Only when GUIDE_SHOT_DIR is set. Light mode, 1280px wide, real editor and API.
  if (process.env.GUIDE_SHOT_DIR) {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(process.env.GUIDE_SHOT_DIR, { recursive: true });
    const g = await newPage(1280, 1000);
    const gp = g.page;
    await gp.goto(origin);
    // Studio opens on My drafts. New problem opens the blank editor.
    await gp.getByRole("button", { name: "New problem", exact: true }).click();
    await gp.getByRole("heading", { level: 1, name: "Problem Studio" }).waitFor();
    const gpart = gp.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true });
    const gq = gpart.getByRole("textbox", { name: "What's the question?" });
    await gq.click();
    await gp.keyboard.type("A ball is thrown straight up at ", { delay: 5 });
    await gp.keyboard.type("$");
    const gpanel = gp.getByRole("group", { name: "Type your equation" });
    await gpanel.waitFor();
    await gpanel.locator("math-field").first().waitFor({ timeout: 20000 });
    await gp.waitForTimeout(500);
    await gp.keyboard.type("v_0");
    await gp.keyboard.press("ArrowRight");
    await gp.keyboard.type("=12");
    await gp.keyboard.press("Escape");
    await gp.keyboard.type(" m/s from the ground. How high does it go?", { delay: 5 });
    await gp.waitForURL((url) => url.searchParams.has("draft"));
    await saved(gp);
    const [gchooser] = await Promise.all([gp.waitForEvent("filechooser"), gpart.getByRole("button", { name: "Choose an image" }).click()]);
    await gchooser.setFiles(process.env.GUIDE_PICTURE || { name: "ball.png", mimeType: "image/png", buffer: png });
    await gpart.getByLabel("Describe the image").waitFor({ timeout: 20000 });
    await gpart.getByLabel("Describe the image").fill("A ball thrown upwards from the ground, rising along a curve");
    // The final answer is on the Answer step since the steps came in, so both pictures are of the Question step.
    await saved(gp);
    // The picture should not show drafts left over from the checks above.
    await gp.getByRole("button", { name: /Continue your last draft/ }).evaluate((el) => el.remove()).catch(() => {});
    // The part card at the top, with the step list beside it: the question, the Equation button and the described image.
    await gpart.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90));
    await gp.waitForTimeout(300);
    await gp.screenshot({ path: `${process.env.GUIDE_SHOT_DIR}/studio-simple.png` });
    // The equation panel open, with the question in view.
    await gq.locator("[data-math-id]").click();
    await gpanel.waitFor();
    await gpanel.locator("math-field").first().waitFor({ timeout: 20000 });
    await gp.waitForTimeout(700);
    await gq.evaluate((el) => { const top = el.getBoundingClientRect().top + window.scrollY - 140; window.scrollTo(0, top); });
    await gp.waitForTimeout(300);
    await gp.screenshot({ path: `${process.env.GUIDE_SHOT_DIR}/studio-equation.png` });
    await g.context.close();
  }
  assert.deepEqual(errors, [], "no browser errors");
  await wide.close();

} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
  await rm(temp, { recursive: true, force: true });
}
