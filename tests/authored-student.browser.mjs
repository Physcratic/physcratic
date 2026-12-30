// Disposable PostgreSQL + actual rendered StudentWorkspace + production API factories/grader.
// Run: AUTHORING_BROWSER_TOOLS=/tmp/physcratic-editor-test scripts/test-problem-authoring.sh node_modules/.bin/tsx --conditions=react-server tests/authored-student.browser.mjs
// Better Auth's hook is a thin production shell; this harness injects verified/guest accounts.
import axeSettle from "./axe-settle.cjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { autoConfirm, setConfirmMode, confirmsAsked } from "./confirm-sheet.mjs";
import { tmpdir } from "node:os";
import { Pool } from "pg";
import { createAuthoredSolutionApi } from "../lib/authored-solution-api.ts";
import { createAuthoredAttemptApi } from "../lib/authored-attempt-api.ts";
import { createProblemAuthoringApi } from "../lib/problem-authoring-api.ts";
import { createAuthorMediaApi } from "../lib/author-media-api.ts";
import { isAllowedSubmissionOrigin } from "../lib/submission-security.ts";
import { memoryAuthorStorage, png, pdf } from "./author-media-fixtures.ts";
const require = createRequire(import.meta.url),
  browserTools = createRequire(
    join(
      process.env.AUTHORING_BROWSER_TOOLS || "/tmp/physcratic-editor-test",
      "package.json",
    ),
  );
const { chromium } = browserTools("playwright"),
  { default: AxeBuilder } = browserTools("@axe-core/playwright"),
  { build } = createRequire(require.resolve("tsx"))("esbuild");
axeSettle.settleAxeBuilder(AxeBuilder);
const target = new URL(
  process.env.AUTHORING_TEST_DATABASE_URL || "http://invalid",
);
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.pathname, "/physcratic_authoring_test");
const pool = new Pool({ connectionString: target.href, max: 10 }),
  temp = await mkdtemp(join(tmpdir(), "physcratic-student-browser-"));
let origin = "http://127.0.0.1",
  server,
  browser,
  problemId,
  revision,
  doc,
  version = 1,
  nextFault = 0,
  nextHistoryFault = 0,
  faultRepeats = 0,
  loseNext = false,
  delayNext = false,
  releasePost,
  delayPublic = false,
  releasePublic;
const requests = [],
  postBodies = [],
  responses = [];
const users = new Map([
  ["author", { id: "author", emailVerified: true }],
  ["A", { id: "A", emailVerified: true }],
  ["B", { id: "B", emailVerified: true }],
  ["unverified", { id: "unverified", emailVerified: false }],
]);
const deps = {
  pool,
  user: async (r) =>
    users.get(
      r.headers.get("x-test-user") ||
        r.headers.get("cookie")?.match(/viewer=([^;]+)/)?.[1],
    ),
  origin: (r) => isAllowedSubmissionOrigin(r, [origin]),
};
const author = createProblemAuthoringApi(deps),
  attempts = createAuthoredAttemptApi(deps),
  storage = memoryAuthorStorage(),
  media = createAuthorMediaApi({ ...deps, storage: storage.storage });
const solutions = createAuthoredSolutionApi({
  ...deps,
  storage: storage.storage,
});
function req(
  who,
  body,
  method = body === undefined ? "GET" : "POST",
  path = "/api",
) {
  return new Request(`${origin}${path}`, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      ...(who ? { "x-test-user": who } : {}),
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}
async function json(response, status = 200) {
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
}
async function resetRates() {
  await pool.query("DELETE FROM authored_student_rate");
}
const text = (t) => ({
  id: randomUUID(),
  kind: "text",
  spans: [{ kind: "text", text: t }],
});
async function publish() {
  revision = (
    await json(await author("publish", req("author", { version }), problemId))
  ).revision;
  version++;
}
async function upload(purpose) {
  const data = new FormData();
  data.set("purpose", purpose);
  data.set(
    "file",
    new File(
      [purpose.endsWith("pdf") ? pdf : png],
      purpose.endsWith("pdf") ? "statement.pdf" : "diagram.png",
      { type: purpose.endsWith("pdf") ? "application/pdf" : "image/png" },
    ),
  );
  return await json(
    await media(
      "upload",
      new Request(`${origin}/upload`, {
        method: "POST",
        headers: { origin, "x-test-user": "author" },
        body: data,
      }),
      problemId,
    ),
    201,
  );
}
/** Sets an expression answer. The field is a MathLive field once it has loaded, and a plain box before that. */
async function fillExpression(page, text) {
  const field = page.locator("math-field").first();
  await field.waitFor({ timeout: 20000 });
  await field.evaluate((el, value) => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
}
async function solutionPosition(locator) {
  return locator.evaluate(element => {
    const box = element.getBoundingClientRect();
    let top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowY)) {
        const clip = parent.getBoundingClientRect();
        top = Math.max(top, clip.top); bottom = Math.min(bottom, clip.bottom);
      }
    }
    return { visibleHeight: Math.max(0, bottom - top), focused: document.activeElement === element };
  });
}
async function until(check, label) {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error(`Timed out: ${label}`);
}
try {
  await pool.query(
    "CREATE TABLE \"user\"(id text PRIMARY KEY); INSERT INTO \"user\" VALUES ('author'),('A'),('B'),('unverified')",
  );
  for (const name of [
    "0001_problem_authoring",
    "0002_authored_write_limit",
    "0003_author_media",
    "0004_authored_attempts",
    "0005_authored_solution_access",
  ])
    await pool.query(
      "BEGIN;\n" +
        (await readFile(`migrations/${name}.up.sql`, "utf8")) +
        "\nCOMMIT;",
    );
  const parts = ["numeric", "expression", "manual"].map((answerMode, i) => ({
    id: randomUUID(),
    label: String.fromCharCode(65 + i),
    answerMode,
    blocks: [
      text(
        [
          "Find the dimensionless ratio.",
          "Give the squared displacement as a function of x.",
          "Explain your reasoning in your own words.",
        ][i],
      ),
    ],
  }));
  doc = {
    content: {
      title: "Motion in a harmonic trap",
      topicTags: ["mechanics"],
      methodTags: ["energy"],
      estimatedDifficulty: "1200",
      context: [
        {
          id: randomUUID(),
          kind: "text",
          spans: [
            { kind: "text", text: "A particle moves with " },
            { kind: "math", latex: "E=\\frac12 mv^2" },
            { kind: "text", text: ". Study the motion below." },
          ],
        },
        {
          id: randomUUID(),
          kind: "text",
          spans: [
            { kind: "text", text: "The initial energy is " },
            { kind: "math", latex: "U_i" },
            { kind: "text", text: ". A long example is " },
            { kind: "math", latex: Array(40).fill("x^2+v^2").join("+") },
            { kind: "text", text: "." },
          ],
        },
        {
          id: randomUUID(),
          kind: "math",
          latex: "\\frac{d^2 x}{dt^2}+\\omega^2x=0",
        },
        {
          id: randomUUID(),
          kind: "math",
          latex: Array(25).fill("x^2+v^2").join("+"),
        },
      ],
      sections: [
        {
          id: randomUUID(),
          title: "Conservation and motion",
          blocks: [text("Work through each part independently.")],
          parts,
        },
      ],
      provenance: {
        kind: "original",
        source: "",
        rightsDeclaration: "I own this material.",
      },
      attachments: [],
    },
    privateParts: parts.map((p) => ({
      partId: p.id,
      key:
        p.answerMode === "numeric"
          ? { kind: "numeric", value: 2, units: "1", absTol: 0, relTol: 0 }
          : p.answerMode === "manual"
            ? { kind: "manual" }
            : {
                kind: "expression",
                expected: "x^2+137",
                variables: [{ name: "x", domain: "real", assumptions: [] }],
                angleUnit: "radians",
                exclusions: [],
              },
      hints: [text("PRIVATE_HINT_SENTINEL")],
      solution: [text("PRIVATE_SOLUTION_SENTINEL")],
    })),
  };
  const draft = await json(await author("create", req("author", doc)), 201);
  problemId = draft.problemId;
  const image = await upload("statement-image"),
    statementPdf = await upload("statement-pdf"),
    solutionPdf = await upload("solution-pdf");
  doc.content.context.push({
    id: randomUUID(),
    kind: "image",
    mediaId: image.id,
    alt: "Oscillator displacement diagram",
    caption: "Public statement diagram",
  });
  doc.content.attachments = [
    { id: image.id, purpose: "statement-image" },
    { id: statementPdf.id, purpose: "statement-pdf" },
    { id: solutionPdf.id, purpose: "solution-pdf" },
  ];
  await json(
    await author(
      "update",
      req("author", { ...doc, version }, "PUT"),
      problemId,
    ),
  );
  version++;
  await publish();
  const output = await build({
    entryPoints: ["tests/authored-student-harness.tsx"],
    outdir: temp, entryNames: "bundle", chunkNames: "lazy-[name]-[hash]",
    bundle: true, splitting: true, metafile: true, format: "esm",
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
  const assets = new Set(Object.keys(output.metafile.outputs).map(path => "/" + basename(path)));
  const mathAsset = Object.entries(output.metafile.outputs).find(([, value]) => value.entryPoint?.includes("mathlive"));
  assert.ok(mathAsset, "MathLive stays lazy for real loading/fallback tests");
  const mathPath = "/" + basename(mathAsset[0]);
  const bundle = (await Promise.all([...assets].filter(path => path.endsWith(".js")).map(path => readFile(join(temp, basename(path)), "utf8")))).join("\n");
  for (const secret of [
    "createAuthoredGrader",
    "authored_revision_private_part",
    "PRIVATE_HINT_SENTINEL",
  ])
    assert.equal(bundle.includes(secret), false, secret);
  const katexRoot = join(process.cwd(), "node_modules/katex/dist");
  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (url.pathname.startsWith("/api/authored-problems")) {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const raw = Buffer.concat(chunks);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers))
          if (v) headers.set(k, Array.isArray(v) ? v.join(",") : v);
        const request = new Request(url, {
          method: req.method,
          headers,
          body: req.method === "GET" ? undefined : raw,
        });
        requests.push({
          path: url.pathname,
          method: req.method,
          cookie: req.headers.cookie,
        });
        const paths = url.pathname.split("/").filter(Boolean);
        let response;
        if (paths[3] === "attempts" && req.method === "POST") {
          postBodies.push(JSON.parse(raw));
          if (nextFault) {
            const status = nextFault;
            if (--faultRepeats <= 0) nextFault = 0;
            response = Response.json(
              { error: "PRIVATE_INTERNAL_DIAGNOSTIC" },
              { status, headers: { "retry-after": "1" } },
            );
          } else {
            if (delayNext) {
              delayNext = false;
              await new Promise((r) => (releasePost = r));
            }
            response = await attempts("submit", request, paths[2]);
            if (loseNext) {
              loseNext = false;
              res.writeHead(201, { "content-type": "application/json" });
              res.write('{"attempt":');
              setImmediate(() => res.destroy());
              return;
            }
          }
        } else if (paths[2] === "attempts" && !paths[3] && nextHistoryFault) {
          response = Response.json({}, { status: nextHistoryFault });
          nextHistoryFault = 0;
        } else if (paths[2] === "attempts")
          response = await attempts(
            paths[3] ? "read" : "list",
            request,
            paths[3],
          );
        else if (paths[2] === "drafts" && paths[4] === "solutions")
          response = await solutions(
            req.method === "GET" ? "permission-read" : "permission-write",
            request,
            paths[3],
            paths[5],
          );
        else if (paths[3] === "solutions")
          response = await solutions(
            paths[5] === "view" ? "view" : "media",
            request,
            paths[2],
            paths[4],
            paths[6],
          );
        else if (paths[3] === "submission-info")
          response = await attempts("info", request, paths[2]);
        else if (paths[3] === "media")
          response = await media("read", request, paths[2], paths[4]);
        else {
          if (delayPublic) {
            delayPublic = false;
            await new Promise((r) => (releasePublic = r));
          }
          response = await author("public", request, paths[2]);
        }
        if (response.headers.get("content-type")?.includes("json"))
          responses.push(await response.clone().text());
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (assets.has(url.pathname) || url.pathname === "/style.css") {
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
      const who = req.headers.cookie?.match(/viewer=([^;]+)/)?.[1],
        user = users.get(who),
        viewer = user
          ? {
              state: user.emailVerified ? "verified" : "unverified",
              id: user.id,
            }
          : { state: "guest" };
      res.setHeader("Content-Type", "text/html");
      res.end(
        `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Physcratic solving test</title><style>:root{--font-plex-sans:Arial,sans-serif}body{font-family:Arial,sans-serif}</style><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/katex.css"></head><body><div id="root"></div><script>window.__student=${JSON.stringify({ problemId, viewer })}</script><script type="module" src="/bundle.js"></script></body></html>`,
      );
    } catch (error) {
      console.error(error);
      res.writeHead(500);
      res.end("Harness failure");
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    }),
    page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The student confirms are still native. Making a solution available asks with the Studio sheet.
  page.on("dialog", (d) => d.accept());
  await autoConfirm(page);
  const route = `${origin}/dashboard/authored/${problemId}`;
  async function account(who) {
    await context.clearCookies();
    if (who)
      await context.addCookies([{ name: "viewer", value: who, url: origin }]);
    await page.goto(route);
    await page
      .getByRole("heading", { name: doc.content.title, exact: true })
      .waitFor();
  }
  async function choose(index) {
    await page
      .getByLabel("Choose part", { exact: true })
      .selectOption(parts[index].id);
  }
  async function submit() {
    await page
      .getByRole("button", { name: "Check answer", exact: true })
      .click();
  }
  // A saved attempt shows the archive's words: the part's result line, or for a manual answer the summary, and the
  // saved attempt line. Each community status maps to one archive label.
  const archiveWords = { Correct: "Correct.", Incorrect: "Not correct.", "Needs review": "Could not be decided.", Ungraded: "Review your working" };
  async function saved(status) {
    await page.locator("#answer-workspace").getByText(archiveWords[status], { exact: true }).waitFor();
    // The saved attempt line is a status, so a screen reader hears it when focus moves there.
    await page.locator("#answer-workspace").getByRole("status").filter({ hasText: /^Saved attempt \d+\./ }).waitFor();
  }
  await account();
  assert.equal(
    await page.getByRole("link", { name: "Sign in to submit" }).count(),
    1,
  );
  assert.equal(
    requests.some(
      (r) => r.path.includes("attempts") || r.path.includes("submission-info"),
    ),
    false,
  );
  assert.ok((await page.locator(".katex").count()) >= 3);
  // Short inline maths must not become tiny scrollbars. Long inline maths keep a keyboard-accessible scroller.
  const inlineMath = page.locator('[data-math-preview="inline"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-math-preview="inline"]').length >= 3);
  const shortInline = inlineMath.nth(1);
  assert.equal(await shortInline.getAttribute("tabindex"), null);
  assert.equal(await shortInline.evaluate((el) => getComputedStyle(el).overflowX), "clip");
  const longInline = inlineMath.nth(2);
  // On a wide desktop the long equation can actually fit. A scrollbar is only needed when it does not.
  const longOverflowsDesktop = await longInline.evaluate((el) => el.scrollWidth > el.clientWidth + 3);
  assert.equal((await longInline.getAttribute("tabindex")) === "0", longOverflowsDesktop);
  assert.equal(
    await page
      .getByRole("img", { name: "Oscillator displacement diagram" })
      .count(),
    1,
  );
  assert.equal(
    await page.getByRole("link", { name: /Open or download Statement PDF/ }).count(),
    1,
  );
  assert.equal(await page.getByRole("link", { name: /solution/i }).count(), 0);
  assert.equal(
    (
      await page.request.get(
        `${origin}/api/authored-problems/${problemId}/media/${solutionPdf.id}?revisionId=${revision.id}`,
      )
    ).status(),
    404,
  );
  await account("unverified");
  await page
    .getByRole("heading", { name: "Verify your email to submit" })
    .waitFor();
  assert.equal(
    await page.getByLabel(/Numerical answer$/).count(),
    0,
  );
  console.log("PASS public reading, media and account gates");
  // A stalled lazy import must leave a usable, durable fallback, then hand over only after editing ends.
  for (const mobile of [false, true]) {
  const draft = mobile ? "\\frac{x}{2}" : "x^2";
  const slowContext = await browser.newContext({ viewport: { width: mobile ? 375 : 1440, height: 900 }, isMobile: mobile, hasTouch: mobile });
  await slowContext.addCookies([{ name: "viewer", value: "A", url: origin }]);
  let releaseMath;
  const mathGate = new Promise(resolve => { releaseMath = resolve; });
  await slowContext.route("**" + mathPath, async route => { await mathGate; await route.continue(); });
  try {
    const slow = await slowContext.newPage();
    slow.on("pageerror", error => errors.push(error.message));
    await slow.goto(`${origin}/dashboard/authored/${problemId}`);
    await slow.getByLabel(/Numerical answer$/).waitFor();
    await slow.clock.install();
    await slow.getByLabel("Choose part", { exact: true }).selectOption({ index: 1 });
    await slow.getByRole("status").filter({ hasText: "Loading math editor…" }).waitFor();
    await slow.clock.runFor(11000);
    const fallback = slow.getByLabel(/Expression answer$/);
    assert.equal(await fallback.count(), 1, "A stalled editor must expose its fallback within eleven seconds");
    await fallback.fill(draft);
    const fallbackAudit = await new AxeBuilder({ page: slow }).analyze();
    assert.deepEqual(fallbackAudit.violations, [], "The editable fallback remains accessible");
    await fallback.dispatchEvent("compositionstart", { bubbles: true });
    releaseMath();
    await slow.waitForFunction(() => Boolean(customElements.get("math-field")));
    assert.equal(await slow.locator("math-field").count(), 0, "Do not replace active fallback composition");
    await fallback.dispatchEvent("compositionend", { bubbles: true });
    assert.equal(await fallback.inputValue(), draft);
    await fallback.blur();
    await slow.clock.runFor(100);
    await slow.locator("math-field").waitFor();
    assert.equal(await slow.locator("math-field").evaluate(el => el.value), draft);
    assert.equal(await slow.locator("math-field").count(), 1);
    assert.equal(await slow.locator('input[id="' + await slow.locator("math-field").getAttribute("id") + '"]').count(), 0);
    await slow.clock.resume();
    await slow.reload();
    await slow.getByLabel("Choose part", { exact: true }).selectOption({ index: 1 });
    await slow.locator("math-field").waitFor();
    assert.equal(await slow.locator("math-field").evaluate(el => el.value), draft);
    assert.equal(postBodies.length, 0, "Loading, handover and reload never submit an answer");
    console.log("PASS stalled MathLive fallback, composition-safe handover and recovery on published PostgreSQL problem");
  } finally { releaseMath(); await slowContext.close(); }
  }

  await account("A");
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
    await page.getByRole("button", { name: "View worked solution", exact: true }).evaluate(button => button.scrollIntoView({ block: "end" }));
    await page.getByRole("button", { name: "View worked solution", exact: true }).click();
    const deniedSolution = page.getByRole("status").filter({ hasText: "Worked solution unavailable:" });
    await deniedSolution.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.startsWith("Worked solution unavailable:"));
    const position = await solutionPosition(deniedSolution);
    assert.ok(position.visibleHeight >= 32, "A denied reveal must explain why inside the viewport and scroll rail");
    assert.equal(position.focused, true);
    console.log(`PASS denied solution feedback visible/focused at ${width}px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  // The number help and the typing hint sit under their boxes and describe them. No collapsed notes.
  {
    const help = page.locator('#answer-workspace p[id$="-help"]').filter({ hasText: "1.5e5" });
    assert.equal(await help.isVisible(), true);
    assert.ok((await help.textContent()).includes(" as 1.5e5 and "));
    assert.ok((await help.textContent()).includes(" as 2e-3."));
    assert.equal(await help.locator(".katex").count(), 2, "both example powers use KaTeX");
    assert.deepEqual(await help.locator('annotation[encoding="application/x-tex"]').allTextContents(), ["1.5\\times 10^{5}", "2\\times 10^{-3}"]);
    assert.equal(await page.getByText("Use 1 or leave blank for a dimensionless answer.", { exact: false }).count(), 0);
    assert.equal(await page.getByText("A finite, representable decimal or scientific-notation number", { exact: false }).count(), 0);
    // This key is dimensionless ("1"), so the public unit is empty, the same as a hidden unit. Neither shows a unit hint.
    assert.equal(await page.getByText("Empty if dimensionless", { exact: true }).count(), 0);
    assert.equal(await page.locator('#answer-workspace [id$="-units-help"]').count(), 0, "no unit hint without a unit");
    assert.equal(await page.getByLabel("Units", { exact: true }).getAttribute("aria-describedby"), null, "the units box points at no missing hint");
    const helpId = await help.getAttribute("id");
    const describedBy = (await page.getByLabel(/Numerical answer$/).getAttribute("aria-describedby")).split(" ");
    assert.ok(helpId && describedBy.includes(helpId), "the number help describes the box");
    for (const id of describedBy) if (!id.endsWith("-result")) assert.equal(await page.locator(`[id="${id}"]`).count(), 1, `aria-describedby ${id} exists`);
    assert.equal(await page.getByText("Notes for each part", { exact: true }).count(), 0);
  }
  // The steps link to Check moves focus to the Check heading.
  await page.getByRole("link", { name: /Check$/ }).click();
  await until(() => page.evaluate(() => document.activeElement?.id === "step-check" && document.activeElement.tagName === "H3"), "Check step link focuses the heading");
  await page.getByLabel(/Numerical answer$/).fill("2");
  await page.getByLabel("Units", { exact: true }).fill("1");
  await page
    .getByRole("button", { name: "Check answer", exact: true })
    .dblclick();
  await saved("Correct");
  // A saved attempt locks its boxes and Check until another attempt starts, and the summary says it is saved.
  assert.equal(await page.getByLabel(/Numerical answer$/).isDisabled(), true);
  assert.equal(await page.getByLabel("Units", { exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Attempt already saved", exact: true }).isDisabled(), true, "the locked Check says the attempt is saved");
  assert.equal(await page.getByRole("button", { name: "Check answer", exact: true }).count(), 0);
  await until(() => page.evaluate(() => document.activeElement?.getAttribute("role") === "status" && /^Saved attempt 1\./.test(document.activeElement.textContent ?? "")), "focus moves to the saved attempt status");
  await page.getByText("1 correct, 0 incorrect. Saved to your account.", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Start another attempt", exact: true }).count(), 1, "a correct attempt offers another attempt");
  assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 0);
  // Optional evidence for visual reviews. Does nothing unless SHOT_DIR is set.
  const shoot = async (name) => process.env.SHOT_DIR && (await page.screenshot({ path: join(process.env.SHOT_DIR, `${name}.png`), fullPage: true }));
  await shoot("authored-correct-desktop");
  assert.equal(postBodies.length, 1);
  assert.equal(postBodies[0].answer.units, "");
  await page.reload();
  await saved("Correct");
  assert.equal(
    postBodies.length,
    1,
    "reload does not send acknowledged attempt",
  );
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  // The button goes away with the saved attempt, so focus moves to this part's answer field.
  await until(() => page.getByLabel(/Numerical answer$/).evaluate((el) => el === document.activeElement), "focus on the answer field after Try again");
  await page.getByLabel(/Numerical answer$/).fill("1e-9999");
  await submit();
  // Only the number rules, not the expression or written answer limits.
  const unreadable = page.getByRole("alert").filter({ hasText: "rounds to zero" });
  await unreadable.waitFor();
  assert.doesNotMatch(await unreadable.innerText(), /expression|4,000|representable/);
  assert.equal(postBodies.length, 1);
  await page.getByLabel(/Numerical answer$/).fill("3");
  await submit();
  await saved("Incorrect");
  // A unit that does not match says so in words, not by colour alone.
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  await page.getByLabel(/Numerical answer$/).fill("2");
  await page.getByLabel("Units", { exact: true }).fill("m");
  await submit();
  await saved("Needs review");
  await page.locator("#answer-workspace").getByText("The unit does not match. Type it exactly as the problem asks, with the same capitals.", { exact: false }).waitFor();
  // Back to the incorrect attempt the later steps expect for part A.
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  await page.getByLabel(/Numerical answer$/).fill("3");
  await page.getByLabel("Units", { exact: true }).fill("1");
  await submit();
  await saved("Incorrect");
  await choose(1);
  // The expression typing hint sits under the maths field and describes it.
  {
    const hint = page.locator("#answer-workspace").getByText(/^Type \/ for a fraction/);
    await hint.waitFor();
    const hintId = await hint.getAttribute("id");
    assert.ok(hintId);
    await until(async () => ((await page.locator("math-field").first().getAttribute("aria-describedby")) ?? "").split(" ").includes(hintId), "the typing hint describes the maths field");
  }
  await fillExpression(page, "x*x+137");
  // While another part's submission is in flight, part A's Try again cannot start another attempt.
  delayNext = true;
  await submit();
  await until(() => Boolean(releasePost), "delayed post");
  await choose(0);
  await saved("Incorrect");
  assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).isDisabled(), true, "Try again waits for the pending submission");
  releasePost();
  releasePost = undefined;
  await until(() => page.getByRole("button", { name: "Try again", exact: true }).isEnabled(), "Try again returns once nothing is pending");
  await choose(1);
  await saved("Correct");
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  // Phase 1: sin^2 + cos^2 is now checked like any expression (incorrect against x^2 + 137). A symbol the key does not use still needs review.
  await fillExpression(page, "y*y+137");
  await submit();
  await saved("Needs review");
  assert.equal(await page.getByRole("button", { name: "Try again", exact: true }).count(), 1, "an undecided attempt still offers another attempt");
  await page.getByText("Some checks could not be decided", { exact: true }).waitFor();
  await choose(2);
  // The manual note says once that the answer is not checked, and names the worked solution only when there is one.
  {
    const note = await page.locator("#answer-workspace [role=alert], #answer-workspace [data-slot=alert]").first().innerText();
    const solution = (await page.getByRole("tab", { name: /Worked solution/ }).count()) > 0;
    assert.match(note, /Your answer is saved to your account but not checked automatically\. Up to 4000 characters\./);
    assert.equal(/worked solution/i.test(note), solution, note);
    assert.doesNotMatch(note, /ungraded|not graded/i, note);
  }
  await page
    .getByLabel(/^Your reasoning for /)
    .fill("Energy is conserved; <script>never execute</script>");
  await submit();
  await saved("Ungraded");
  await page
    .getByRole("button", { name: "Answer part A", exact: true })
    .click();
  assert.equal(
    await page
      .getByRole("heading", { name: "Submit an answer" })
      .evaluate((e) => document.activeElement === e),
    true,
  );
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  // The summary's Try again starts another attempt and puts the cursor back in the box.
  await until(() => page.getByLabel(/Numerical answer$/).evaluate((e) => !e.disabled && document.activeElement === e), "Try again focuses the open box");
  await page.getByLabel(/Numerical answer$/).fill("-");
  await choose(1);
  await choose(0);
  assert.equal(
    await page.getByLabel(/Numerical answer$/).inputValue(),
    "-",
  );
  await page.goto("about:blank");
  await page.goto(route);
  assert.equal(
    await page.getByLabel(/Numerical answer$/).inputValue(),
    "-",
  );
  await page.reload();
  assert.equal(
    await page.getByLabel(/Numerical answer$/).inputValue(),
    "-",
  );
  await page.getByLabel(/Numerical answer$/).fill("2");
  console.log(
    "PASS all answer modes, numeric validation and local form recovery",
  );
  loseNext = true;
  const before = postBodies.length;
  await submit();
  await page
    .getByRole("button", { name: "Retry original submission", exact: true })
    .waitFor();
  const original = postBodies.at(-1);
  await page.reload();
  await page
    .getByRole("button", { name: "Retry original submission", exact: true })
    .waitFor();
  assert.equal(postBodies.length, before + 1);
  await page
    .getByRole("button", { name: "Retry original submission", exact: true })
    .click();
  await saved("Correct");
  assert.deepEqual(postBodies.at(-1), original);
  assert.equal(
    (
      await pool.query(
        "SELECT count(*) FROM authored_attempt WHERE user_id='A' AND idempotency_key=$1",
        [original.idempotencyKey],
      )
    ).rows[0].count,
    "1",
  );
  for (const status of [408, 429, 503]) {
    await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
    nextFault = status;
    faultRepeats = status === 408 ? 1000 : 1;
    await submit();
    await page
      .getByRole("alert")
      .filter({
        hasText:
          status === 429
            ? "temporary"
            : status === 408
              ? /timed out|could not confirm/
              : "could not confirm",
      })
      .waitFor();
    nextFault = 0;
    const body = postBodies.at(-1);
    await page
      .getByRole("button", { name: "Retry original submission", exact: true })
      .click();
    await saved("Correct");
    assert.deepEqual(postBodies.at(-1), body);
  }
  console.log("PASS durable ambiguous recovery and HTTP retry states");
  // Seed >50 immutable attempts through the same production service; clear only disposable rate buckets.
  await resetRates();
  for (let i = 0; i < 48; i++) {
    if (i % 10 === 0) await resetRates();
    await json(
      await attempts(
        "submit",
        req("A", {
          revisionId: revision.id,
          partId: parts[2].id,
          answer: { kind: "manual", text: `pagination-${i}` },
          idempotencyKey: randomUUID(),
        }),
        problemId,
      ),
      201,
    );
  }
  await resetRates();
  assert.equal(await page.getByRole("button", {name:"My submissions",exact:true}).count(),0);
  nextHistoryFault = 503;
  assert.equal((await page.request.get(`${origin}/api/authored-problems/attempts?problemId=${problemId}`)).status(),503);
  // The removed list's API remains intact, including bounded pagination and private account scope.
  const seen = [];
  let cursor = null;
  do {
    const response = await page.request.get(`${origin}/api/authored-problems/attempts?problemId=${problemId}${cursor ? `&after=${encodeURIComponent(cursor)}` : ""}`);
    assert.equal(response.status(),200);
    const data = await response.json();
    assert.ok(data.attempts.length <= 50);
    seen.push(...data.attempts.map(a => a.id));
    cursor = data.nextCursor;
  } while (cursor);
  const total = Number((await pool.query("SELECT count(*) FROM authored_attempt WHERE user_id='A'")).rows[0].count);
  assert.equal(seen.length,total);
  assert.equal(new Set(seen).size,total);
  console.log("PASS retained attempt records and API pagination without history UI");
  const aAttempt = (
    await pool.query(
      "SELECT id FROM authored_attempt WHERE user_id='A' LIMIT 1",
    )
  ).rows[0].id;
  await account("B");
  const bHistory=await page.request.get(`${origin}/api/authored-problems/attempts?problemId=${problemId}`);
  assert.equal(bHistory.status(),200);
  assert.deepEqual((await bHistory.json()).attempts,[]);
  assert.equal(
    (
      await page.request.get(
        `${origin}/api/authored-problems/attempts/${aAttempt}`,
      )
    ).status(),
    404,
  );
  assert.equal(
    await page.getByText("pagination-new", { exact: true }).count(),
    0,
  );
  // Session invalidation removes cached private views rather than trusting a stale client hook.
  await page.getByLabel(/Numerical answer$/).fill("2");
  nextFault = 401;
  await submit();
  await page
    .getByText("We could not verify your session.", { exact: false })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "My submissions", exact: true })
      .count(),
    0,
  );
  await account("B");
  await page
    .getByRole("button", { name: "Retry original submission", exact: true })
    .click();
  await saved("Correct");
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  await page.getByLabel(/Numerical answer$/).fill("2");
  delayNext = true;
  await submit();
  await until(() => Boolean(releasePost), "delayed post");
  await context.clearCookies();
  await context.addCookies([{ name: "viewer", value: "A", url: origin }]);
  await page.evaluate(() => window.__setViewer({ state: "verified", id: "A" }));
  releasePost();
  releasePost = undefined;
  await page.getByLabel(/Numerical answer$/).waitFor();
  assert.equal(
    await page
      .getByText("Resolve the original submission", { exact: true })
      .count(),
    0,
    "B retry state never rendered for A",
  );
  await resetRates();
  await account("A");
  await page.getByRole("button", { name: /^(Try again|Start another attempt)$/ }).click();
  await page.getByLabel(/Numerical answer$/).fill("7");
  const oldRevision = revision.id;
  doc.content.title = "Revised harmonic trap";
  await json(
    await author(
      "update",
      req("author", { ...doc, version }, "PUT"),
      problemId,
    ),
  );
  version++;
  await publish();
  await submit();
  await page
    .getByRole("button", { name: "Reload current problem", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("article", { name: "Published problem statement" })
      .count(),
    0,
  );
  assert.equal(
    await page.getByLabel("Choose part", { exact: true }).count(),
    0,
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .getByRole("button", { name: "Reload current problem", exact: true })
    .waitFor();
  delayPublic = true;
  await page
    .getByRole("button", { name: "Reload current problem", exact: true })
    .click();
  await until(() => Boolean(releasePublic), "delayed explicit reload");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  releasePublic();
  releasePublic = undefined;
  await page
    .getByRole("heading", { name: doc.content.title, exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel(/Numerical answer$/).inputValue(),
    "",
  );
  assert.equal(postBodies.at(-1).revisionId, oldRevision);
  await page
    .getByRole("button", {
      name: "Keep local work and close rejected submission",
      exact: true,
    })
    .click();
  const longMath = page
    .getByRole("group", { name: "Mathematical expression", exact: true })
    .last();
  await longMath.focus();
  await page.keyboard.press("ArrowRight");
  await until(
    async () => (await longMath.evaluate((e) => e.scrollLeft)) > 0,
    "keyboard formula scrolling",
  );
  const desktop = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    desktop.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    })),
    [],
  );
  await page.screenshot({
    path: "/tmp/physcratic-student-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(250);
  assert.equal(await shortInline.evaluate((el) => getComputedStyle(el).overflowX), "clip");
  assert.equal(await shortInline.getAttribute("tabindex"), null);
  // KaTeX may wrap a long expression at operator boundaries rather than overflow it.
  // Only genuinely overflowing maths should receive a scroll region and keyboard tab stop.
  const mobileLongOverflow = await longInline.evaluate((el) => el.scrollWidth > el.clientWidth + 3);
  if (mobileLongOverflow) {
    await page.waitForFunction(() => document.querySelectorAll('[data-math-preview="inline"]')[2]?.getAttribute("role") === "group");
    assert.equal(await longInline.getAttribute("tabindex"), "0");
    assert.equal(await longInline.evaluate((el) => getComputedStyle(el).overflowX), "auto");
    await longInline.focus();
    await page.keyboard.press("ArrowRight");
    await until(async () => (await longInline.evaluate((el) => el.scrollLeft)) > 0, "mobile inline equation keyboard scroll");
  } else {
    assert.equal(await longInline.getAttribute("tabindex"), null);
    assert.equal(await longInline.evaluate((el) => getComputedStyle(el).overflowX), "clip");
    assert.equal(await longInline.evaluate((el) => el.querySelector(".katex")?.getBoundingClientRect().width <= el.clientWidth + 3), true);
  }
  await shoot("authored-mobile");
  await page
    .getByRole("button", { name: "Answer part C", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Choose part", { exact: true }).inputValue(),
    parts[2].id,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
    "no mobile horizontal page overflow",
  );
  const mobile = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    mobile.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
    [],
  );
  await page.screenshot({
    path: "/tmp/physcratic-student-mobile.png",
    fullPage: true,
  });
  await json(await author("unpublish", req("author", { version }), problemId));
  version++;
  await page.reload();
  await page
    .getByText("This problem is unpublished, deleted or unavailable.", {
      exact: false,
    })
    .waitFor();
  assert.equal(
    await page
      .getByRole("article", { name: "Published problem statement" })
      .count(),
    0,
  );
  assert.equal(
    await page.getByLabel("Choose part", { exact: true }).count(),
    0,
  );
  const retained = await page.request.get(`${origin}/api/authored-problems/attempts?problemId=${problemId}`);
  assert.equal(retained.status(),200);
  assert.ok((await retained.json()).attempts.length > 0,"withdrawal preserves private records");
  assert.equal(
    (
      await page.request.get(
        `${origin}/api/authored-problems/${problemId}/media/${statementPdf.id}?revisionId=${revision.id}`,
      )
    ).status(),
    404,
  );
  for (const value of responses) {
    for (const secret of [
      "PRIVATE_HINT_SENTINEL",
      "PRIVATE_SOLUTION_SENTINEL",
      solutionPdf.id,
      "x^2+137",
      '"expected"',
      "blob.vercel-storage.com",
    ]) {
      assert.equal(value.includes(secret), false, `response leaked ${secret}`);
    }
  }
  assert.equal(
    requests.some((r) => r.path.includes("/drafts")),
    false,
  );
  assert.deepEqual(errors, []);
  users.set("C", { id: "C", emailVerified: true });
  await pool.query("INSERT INTO \"user\" VALUES('C')");
  // Phase6C-B uses the actual author controls and explicit student reveal UI.
  const solutionImage = await upload("solution-image");
  doc.privateParts[0].solution.push({
    id: randomUUID(),
    kind: "image",
    mediaId: solutionImage.id,
    alt: "Approved solution diagram",
    caption: "Solution image",
  });
  doc.privateParts[2].solution = [];
  doc.privateParts[0].solution.push({
    id: randomUUID(),
    kind: "math",
    latex: Array(25).fill("x^2+1").join("+"),
  });
  await json(
    await author(
      "update",
      req("author", { ...doc, version }, "PUT"),
      problemId,
    ),
  );
  version++;
  await publish();
  await resetRates();
  await context.clearCookies();
  await context.addCookies([{ name: "viewer", value: "author", url: origin }]);
  await page.goto(route + "?permissions");
  // A failed read says so in plain words. Each one is retried by pressing the same button again.
  const publishedRead = `**/api/authored-problems/${problemId}`;
  await page.route(publishedRead, (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "PRIVATE synthetic" }) }));
  await page
    .getByRole("button", { name: "Load current published solution controls" })
    .click();
  await page.getByText("We couldn't load the published problem. Try again.", { exact: true }).waitFor();
  await page.unroute(publishedRead);
  await page
    .getByRole("button", { name: "Load current published solution controls" })
    .click();
  const permissionRead = (r) => (r.request().method() === "GET" ? r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "PRIVATE synthetic" }) }) : r.continue());
  await page.route("**/permission?*", permissionRead);
  await page
    .getByRole("button", { name: "Reload permission metadata" })
    .click();
  await page.getByText("We couldn't load this setting. Try again.", { exact: true }).waitFor();
  assert.equal(await page.getByText("PRIVATE synthetic", { exact: false }).count(), 0);
  await page.unroute("**/permission?*", permissionRead);
  await page
    .getByRole("button", { name: "Reload permission metadata" })
    .click();
  await page
    .getByText("Private. Permission version 0", { exact: false })
    .waitFor();
  await page.getByLabel(/I explicitly approve all/).check();
  // A reload that runs while the sheet is open cancels the save, because the answer was for the data the sheet showed.
  {
    await setConfirmMode(page, "manual");
    const puts = [];
    const onRequest = (r) => { if (r.url().endsWith("/permission") && r.method() === "PUT") puts.push(r.url()); };
    page.on("request", onRequest);
    await page.getByRole("button", { name: "Confirm student access", exact: true }).click();
    const sheet = page.getByRole("alertdialog");
    await sheet.waitFor();
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Reload permission metadata"))?.click());
    await page.getByText("Permission metadata loaded", { exact: false }).waitFor();
    await sheet.getByRole("button", { name: "Make available", exact: true }).click();
    await sheet.waitFor({ state: "detached" });
    await page.waitForTimeout(800);
    assert.deepEqual(puts, [], "no save is sent for a sheet that was answered after a reload");
    page.off("request", onRequest);
    await setConfirmMode(page, "accept");
    await page.getByLabel(/I explicitly approve all/).check();
  }
  await page.route("**/permission", (r) =>
    r.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
  );
  await page
    .getByRole("button", { name: "Confirm student access", exact: true })
    .click();
  await page
    .getByText("This change wasn't confirmed. Something went wrong on our side. Reload permission metadata before changing it again.", { exact: true })
    .waitFor();
  assert.ok((await confirmsAsked(page)).some((a) => /available to verified students/.test(a.title)), "the permission sheet appeared");
  assert.equal(
    await page
      .getByRole("button", { name: "Confirm student access", exact: true })
      .count(),
    0,
  );
  await page.unroute("**/permission");
  await page
    .getByRole("button", { name: "Reload permission metadata" })
    .click();
  await page.getByLabel(/I explicitly approve all/).check();

  await page
    .getByRole("button", { name: "Confirm student access", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reload permission metadata" })
    .click();
  await page
    .getByText("Configured for student access while published", {
      exact: false,
    })
    .waitFor();
  await page
    .getByLabel("Solution permission part", { exact: true })
    .selectOption(parts[2].id);
  await page
    .getByRole("button", { name: "Reload permission metadata" })
    .click();
  await page.getByLabel(/I explicitly approve all/).check();
  await page.getByLabel(/Approve entire solution PDF/).check();
  await page
    .getByRole("button", { name: "Confirm student access", exact: true })
    .click();
  const revealCount = () =>
    requests.filter((r) => r.path.endsWith("/view") && r.method === "POST")
      .length;
  await account("C");
  const n = revealCount();
  await page.getByLabel(/Numerical answer$/).waitFor();
  assert.equal(revealCount(), n, "initial rendering never reveals");
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
    await page.getByRole("button", { name: "View worked solution", exact: true }).evaluate(button => button.scrollIntoView({ block: "end" }));
    await page.getByRole("button", { name: "View worked solution", exact: true }).click();
    const solution = page.getByLabel("Approved worked solution", { exact: true });
    await solution.waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Approved worked solution");
    const position = await solutionPosition(solution);
    assert.ok(position.visibleHeight >= 44, "A confirmed solution must appear inside the viewport and scroll rail");
    assert.equal(position.focused, true);
    console.log(`PASS approved solution visible/focused before submission at ${width}px`);
  }
  assert.match(
    await page
      .getByRole("img", { name: "Approved solution diagram", exact: true })
      .getAttribute("src"),
    /\/solutions\//,
  );
  await page.screenshot({
    path: "/tmp/6cb-solution-desktop.png",
    fullPage: true,
  });

  await page.setViewportSize({ width: 1440, height: 1000 });
  assert.deepEqual(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
    [],
  );
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );

  assert.equal(revealCount(), n + 2, "Exactly one explicit reveal at each viewport");
  assert.equal(
    await page.getByText("PRIVATE_HINT_SENTINEL", { exact: true }).count(),
    0,
  );
  assert.equal(await page.getByText("x^2+137", { exact: true }).count(), 0);
  await page.getByLabel(/Numerical answer$/).fill("2");
  await submit();
  await saved("Correct");
  await page.getByText("Assisted (server record)", { exact: false }).waitFor();
  users.set("D", { id: "D", emailVerified: true });
  await pool.query("INSERT INTO \"user\" VALUES('D')");
  await account("D");
  await page.getByLabel(/Numerical answer$/).fill("2");
  loseNext = true;
  await submit();
  await page
    .getByRole("button", { name: "Retry original submission", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "View worked solution", exact: true })
    .click();
  await page.getByLabel("Approved worked solution", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Retry original submission", exact: true })
    .click();
  await saved("Correct");
  await page
    .getByText("Unassisted (server record)", { exact: false })
    .waitFor();
  await page
    .getByRole("button", { name: /^(Try again|Start another attempt)$/ })
    .click();
  await submit();
  await saved("Correct");
  await page.getByText("Assisted (server record)", { exact: false }).waitFor();
  await account("C");
  await choose(2);
  await page
    .getByRole("button", { name: "View worked solution", exact: true })
    .click();
  await page
    .getByRole("link", {
      name: "Download approved solution PDF 1",
      exact: true,
    })
    .waitFor();
  assert.deepEqual(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
    [],
  );
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("link", {
      name: "Download approved solution PDF 1",
      exact: true,
    })
    .click();
  const downloaded = await downloadEvent;
  assert.equal(downloaded.suggestedFilename(), "worked-solution.pdf");
  assert.deepEqual(await readFile(await downloaded.path()), pdf);
  await page
    .getByRole("button", { name: "View worked solution", exact: true })
    .click();
  await page
    .getByRole("link", {
      name: "Download approved solution PDF 1",
      exact: true,
    })
    .waitFor();
  await page.route("**/solutions/**/media/**", (r) =>
    r.fulfill({ status: 503, body: "unavailable" }),
  );
  await page
    .getByRole("link", {
      name: "Download approved solution PDF 1",
      exact: true,
    })
    .click();
  await page
    .getByText("PDF access unavailable or uncertain.", { exact: false })
    .waitFor();
  assert.equal(
    await page.getByLabel("Approved worked solution", { exact: true }).count(),
    0,
  );
  await page.unroute("**/solutions/**/media/**");
  await page
    .getByRole("button", { name: "View worked solution", exact: true })
    .click();
  await page.getByLabel("Approved worked solution", { exact: true }).waitFor();
  await page.evaluate(() => window.__setViewer({ state: "verified", id: "A" }));
  assert.equal(
    await page.getByLabel("Approved worked solution", { exact: true }).count(),
    0,
  );
  // Revoke through the same UI; future explicit view gracefully denies access.
  await context.clearCookies();
  await context.addCookies([{ name: "viewer", value: "author", url: origin }]);
  await page.goto(route + "?permissions");
  await page
    .getByRole("button", { name: "Load current published solution controls" })
    .click();
  await page
    .getByRole("button", { name: "Reload permission metadata" })
    .click();
  await page
    .getByRole("button", { name: "Revoke student access", exact: true })
    .click();
  await account("C");
  await page
    .getByRole("button", { name: "View worked solution", exact: true })
    .click();
  await page
    .getByText("Worked solution unavailable:", { exact: false })
    .waitFor();
  assert.equal(
    await page.getByLabel("Approved worked solution", { exact: true }).count(),
    0,
  );
  await choose(2);
  await page
    .getByRole("button", { name: "View worked solution", exact: true })
    .click();
  await page.getByLabel("Approved worked solution", { exact: true }).waitFor();
  const beforePrivacyHide = revealCount();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.getByRole("status").filter({ hasText: "Solution hidden." }).waitFor();
  assert.equal(await page.getByRole("status").filter({ hasText: "Solution hidden." }).evaluate(element => document.activeElement === element), false, "Privacy clearing must not steal focus");
  assert.equal(await page.getByLabel("Approved worked solution", { exact: true }).count(), 0);
  assert.equal(revealCount(), beforePrivacyHide, "Privacy clearing never reveals again");
  await page.getByRole("button", { name: "View worked solution", exact: true }).click();
  await page.getByLabel("Approved worked solution", { exact: true }).waitFor();
  const beforeStale = revealCount();
  await publish();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .getByRole("button", { name: "Reload current problem", exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel("Approved worked solution", { exact: true }).count(),
    0,
  );
  assert.equal(revealCount(), beforeStale);
  // A lead-in: part a has sub-parts and Studio saved it as a manual part, so its text is part of the problem with no box,
  // no manual note and no attempt. Part b has a numeric answer and a sub-part, as an older problem can, and keeps its box.
  {
    const p = (label, answerMode, words) => ({ id: randomUUID(), label, answerMode, blocks: [text(words)] });
    const leadParts = [
      p("a", "manual", "Two springs hang from a ceiling."),
      p("a(i)", "numeric", "Find the ratio of the stretches."),
      p("a(ii)", "numeric", "Find the ratio of the energies."),
      p("b", "numeric", "Find the ratio of the periods."),
      p("b(i)", "numeric", "Find it again for a heavier mass."),
    ];
    const lead = {
      content: { ...doc.content, title: "Two Springs", context: [text("Two springs and one mass.")], attachments: [], sections: [{ id: randomUUID(), title: "", blocks: [], parts: leadParts }] },
      privateParts: leadParts.map((x) => ({ partId: x.id, key: x.answerMode === "manual" ? { kind: "manual" } : { kind: "numeric", value: 2, units: "1", absTol: 0, relTol: 0 }, hints: [], solution: [] })),
    };
    problemId = (await json(await author("create", req("author", lead)), 201)).problemId;
    await json(await author("publish", req("author", { version: 1 }), problemId));
    const [leadIn, ai, aii, b, bi] = leadParts;
    await context.clearCookies();
    await context.addCookies([{ name: "viewer", value: "A", url: origin }]);
    await page.goto(`${origin}/dashboard/authored/${problemId}`);
    await page.getByRole("heading", { name: "Two Springs", exact: true }).waitFor();
    const statement = page.getByRole("article", { name: "Published problem statement" });
    for (const width of [375, 1440]) {
      for (const theme of ["light", "dark"]) {
        const label = `${width} ${theme} lead-in`;
        await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
        await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
        await statement.getByText("Two springs hang from a ceiling.", { exact: true }).waitFor();
        assert.equal(await statement.getByRole("button", { name: "Answer part a", exact: true }).count(), 0, `${label}: no answer button for the lead-in`);
        for (const x of ["a(i)", "a(ii)", "b", "b(i)"]) assert.equal(await statement.getByRole("button", { name: `Answer part ${x}`, exact: true }).count(), 1, `${label}: part ${x} is answered`);
        const choose = page.getByLabel("Choose part", { exact: true });
        assert.deepEqual(await choose.locator("option").evaluateAll((os) => os.map((o) => o.value)), [ai.id, aii.id, b.id, bi.id], `${label}: the lead-in is not in the part list`);
        assert.equal(await choose.inputValue(), ai.id, `${label}: the first part to answer is a(i)`);
        const workspace = page.locator("#answer-workspace");
        assert.equal(await workspace.getByText(/Manual answer|Your answer is saved to your account but not checked automatically/).count(), 0, `${label}: no manual note`);
        assert.equal(await workspace.locator("textarea").count(), 0, `${label}: no self-review box`);
        const audit = await new AxeBuilder({ page }).analyze();
        assert.deepEqual(audit.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), [], `${label}: axe`);
        const small = await page.evaluate(() => [...document.querySelectorAll("article button, #answer-workspace button, #answer-workspace select, #answer-workspace input")].filter((el) => el.getClientRects().length && el.getBoundingClientRect().height < 43.5).map((el) => (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30)));
        assert.deepEqual(small, [], `${label}: 44px targets`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: no sideways scroll`);
        // Part cards: one bordered card per part, the shared letter chip, the Answer button in the heading row.
        const cards = await statement.locator('section[id^="part-"]').evaluateAll((els) => els.map((el) => {
          const box = el.getBoundingClientRect(), style = getComputedStyle(el), button = el.querySelector("button");
          const b = button?.getBoundingClientRect();
          return { id: el.id.slice(5), chip: el.querySelector('h2 [aria-hidden="true"], h3 [aria-hidden="true"]')?.textContent, border: style.borderTopWidth, radius: style.borderTopLeftRadius, padding: style.paddingLeft, left: Math.round(box.left), button: b ? { w: b.width, h: b.height, inside: b.right <= box.right + 0.5 } : null };
        }));
        assert.deepEqual(cards.map((c) => [c.id, c.chip]), leadParts.map((x) => [x.id, x.label]), `${label}: one card per part, in order, with its chip`);
        for (const c of cards) {
          assert.equal(c.border, "1px", `${label}: ${c.chip} is bordered`);
          assert.equal(c.radius, "12px", `${label}: ${c.chip} radius`);
          assert.equal(c.padding, width === 375 ? "16px" : "24px", `${label}: ${c.chip} padding`);
          assert.equal(c.left, cards[0].left, `${label}: ${c.chip} on one left edge`);
          if (c.button) assert.ok(c.button.w >= 44 && c.button.h >= 44 && c.button.inside, `${label}: ${c.chip} button is 44 by 44 and inside its card`);
        }
        assert.equal(cards[0].button, null, `${label}: the lead-in card has no button`);
        const gaps = await statement.locator('section[id^="part-"]').evaluateAll((els) => els.slice(1).map((el, i) => el.getBoundingClientRect().top - els[i].getBoundingClientRect().bottom));
        assert.ok(gaps.every((g) => Math.abs(g - 24) < 0.5), `${label}: 24px between cards, got ${gaps}`);
        // The Answer link still selects its part and moves focus to the answer heading, which announces it.
        await statement.getByRole("button", { name: "Answer part a(ii)", exact: true }).click();
        await page.waitForFunction(() => document.activeElement?.textContent === "Submit an answer");
        assert.equal(await choose.inputValue(), aii.id, `${label}: Answer part a(ii) selects a(ii)`);
        await statement.getByRole("button", { name: "Answer part a(i)", exact: true }).click();
        await page.waitForFunction(() => document.activeElement?.textContent === "Submit an answer");
        assert.equal(await choose.inputValue(), ai.id, `${label}: Answer part a(i) selects a(i)`);
        if (process.env.PART_CARD_SHOTS) await statement.screenshot({ path: `${process.env.PART_CARD_SHOTS}/community-parts-${width}-${theme}.png` });
      }
    }
    // Check works with only the sub-part's answer, and no answer is ever sent for the lead-in.
    const before = postBodies.length;
    await page.getByLabel(/Numerical answer$/).fill("2");
    await page.getByLabel("Units", { exact: true }).fill("1");
    await submit();
    await saved("Correct");
    await page.getByRole("button", { name: "Answer part b", exact: true }).click();
    await page.getByLabel(/Numerical answer$/).fill("2");
    await page.getByLabel("Units", { exact: true }).fill("1");
    await submit();
    await saved("Correct");
    assert.deepEqual(postBodies.slice(before).map((x) => x.partId), [ai.id, b.id], "only the answered parts are sent, the numeric parent included");
    assert.equal(postBodies.some((x) => x.partId === leadIn.id), false, "nothing is sent for the lead-in");
    assert.deepEqual(errors, []);
    console.log("PASS lead-in: no box, note or attempt for the lead-in, boxes for the sub-parts and a numeric parent, 375 and 1440, light and dark, axe and 44px");
  }
  console.log(
    "PASS Phase6C-B author opt-in/revoke, PDF-only explicit reveal, no preload, assisted submission, account clearing and axe",
  );
  console.log(
    "PASS authored student browser/PostgreSQL: public math/media, all outcomes, dimensionless/underflow, multipart/input restoration, durable replay/duplicates, HTTP faults, >50 history/pagination, IDOR/account races, revision/unpublish, desktop/mobile axe and overflow, private isolation.",
  );
} finally {
  await browser?.close();
  if (server) await new Promise((r) => server.close(r));
  await pool.end();
  await rm(temp, { recursive: true, force: true });
}
