// Run the production-mode build against a new loopback PostgreSQL with pg_stat_statements preloaded.
// AUTHORING_TEST_DATABASE_URL must name the disposable authoring test database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Pool, type QueryConfig } from "pg";
import { authoredSeoEnabled } from "../lib/authored-discovery.ts";
import { readAuthoredDiscovery } from "../lib/authored-discovery-server.ts";
import { publicSolutionPolicy } from "../lib/authored-solution-policy.ts";
import { createProblemAuthoringApi } from "../lib/problem-authoring-api.ts";
import type { AuthoredDocument, PrivatePart } from "../lib/problem-authoring.ts";
import { installAchievementFixtures } from "./community-achievement-fixtures.ts";

const adminUrl = new URL(process.env.AUTHORING_TEST_DATABASE_URL ?? "http://invalid");
assert.equal(adminUrl.hostname, "127.0.0.1");
assert.equal(adminUrl.pathname, "/physcratic_authoring_test");
const admin = new Pool({ connectionString: adminUrl.href, max: 6 });
const secret = randomBytes(32).toString("hex");
const loginPassword = randomBytes(24).toString("hex");
const login = "authored_discovery_fixture";
const runtimeUrl = new URL(adminUrl);
runtimeUrl.username = login;
runtimeUrl.password = loginPassword;
const runtime = new Pool({ connectionString: runtimeUrl.href, max: 3, statement_timeout: 150 });
const owner = "fixture-writer-only-id";
const reader = "fixture-member-only-id";
const deleted = "__physcratic_deleted_principal_v1__";
const port = Number(process.env.AUTHORED_DISCOVERY_TEST_PORT || 3122);
const origin = `http://127.0.0.1:${port}`;
const titleA = "Ramp collision fixture";
const textA = "A rolling sphere strikes a stationary target on a rough ramp.";
const titleB = "Spring launch fixture";
const textB = "A compressed spring launches a block onto a horizontal track.";
const hidden = "SYNTHETIC_PRIVATE_SOLUTION_ONLY";
const publishedSolution = "SYNTHETIC_PERMITTED_WORKED_SOLUTION";
const unknown = randomUUID();
const observations: { scenario: string; status: number; cache: string; agent: string; rsc: boolean }[] = [];
const bots = ["Mozilla/5.0 (X11; Linux x86_64) Chrome/154.0.0.0", "Googlebot/2.1"];
const privateValues = [owner, reader, hidden, "99182.7654321", "ownerId", "community_restriction", "permission denied", loginPassword];

const node = process.execPath;
const browserTools = process.env.AUTHORED_DISCOVERY_BROWSER_TOOLS;
const browserEvidence: object[] = [];
let closeBrowser: (() => Promise<void>) | undefined;
let server: ReturnType<typeof spawn> | undefined;
let checks = 0;
let currentId = "";
let log = "";
const ok = (condition: unknown, message: string) => { assert.ok(condition, message); checks++; };
const pause = (delay: number) => new Promise(resolve => setTimeout(resolve, delay));
const text = (value: string) => ({ id: randomUUID(), kind: "text" as const, spans: [{ kind: "text" as const, text: value }] });
const math = (latex: string) => ({ id: randomUUID(), kind: "math" as const, latex });
function document(title: string, statement: string, part = text("Find the speed immediately after the collision.")) {
  const content: AuthoredDocument = {
    title, context: [text(statement)], sections: [{ id: randomUUID(), title: "Motion", blocks: [], parts: [
      { id: randomUUID(), label: "a", answerMode: "numeric", blocks: [part] },
    ] }],
    topicTags: ["Mechanics"], methodTags: [], estimatedDifficulty: "1200", attachments: [],
    provenance: { kind: "original", rightsDeclaration: "I created this question.", source: "" },
  };
  return content;
}
const authorApi = createProblemAuthoringApi({ pool: admin, user: async () => ({ id: owner, emailVerified: true }), origin: () => true });
async function author(action: Parameters<typeof authorApi>[0], data: object, status: number, id?: string) {
  const r = await authorApi(action, new Request("https://fixture.test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }), id);
  const body = await r.json();
  assert.equal(r.status, status, `${action}: ${JSON.stringify(body)}`);
  return body;
}
const privateParts = (content: AuthoredDocument, solution: string): PrivatePart[] => [{
  partId: content.sections[0].parts[0].id,
  key: { kind: "numeric", value: 99182.7654321, units: "m/s", absTol: 0.01, relTol: 0 }, hints: [], solution: [text(solution)],
}];
async function create(content: AuthoredDocument, policy: "draft" | "private" | "public" = "private") {
  const solution = policy === "public" ? publishedSolution : hidden;
  const draft = await author("create", { content, privateParts: privateParts(content, solution) }, 201);
  const id: string = draft.problemId;
  if (policy === "draft") return { id, version: draft.version as number };
  process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = policy === "public" ? "true" : "false";
  const published = await author("publish", { version: draft.version, ...(policy === "public" ? { solutionPolicy: publicSolutionPolicy } : {}) }, 200, id);
  return { id, version: published.version as number };
}
async function stop() {
  if (!server || server.exitCode !== null) return;
  const ended = once(server, "exit");
  server.kill("SIGTERM");
  await ended;
}
async function start(enabled: boolean) {
  await stop();
  log = "";
  server = spawn(node, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: { ...process.env, DATABASE_URL: runtimeUrl.href, BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: origin,
      NEXT_PUBLIC_SITE_URL: "http://localhost:3100", VERCEL_ENV: "production", NODE_ENV: "production",
      AUTHORED_SEO_ENABLED: enabled ? "true" : "false", AUTHORED_PUBLIC_SOLUTIONS_ENABLED: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [server.stdout, server.stderr]) stream?.on("data", chunk => { log = (log + String(chunk)).slice(-4000); });
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(origin + "/robots.txt")).ok) return; } catch { /* Wait for the loopback listener. */ }
    if (server.exitCode !== null) break;
    await pause(150);
  }
  throw new Error(`Local production server failed to start: ${log}`);
}
async function get(id: string, agent = bots[0], cookie?: string, rsc = false) {
  const response = await fetch(`${origin}/dashboard/authored/${id}`, { redirect: "manual", headers: {
    "user-agent": agent, ...(cookie ? { cookie } : {}), ...(rsc ? { RSC: "1" } : { accept: "text/html" }),
  } });
  const body = await response.text();
  const cache = response.headers.get("cache-control") ?? "";
  ok(/private/.test(cache) && /no-store/.test(cache), "private no-store");
  observations.push({ scenario: id === currentId ? "current/transition" : id === unknown ? "unknown" : id === "invalid" ? "malformed" : "other publication", status: response.status, cache,
    agent: agent === bots[0] ? "browser" : "crawler", rsc });
  for (const value of privateValues) ok(!body.includes(value), `no private sentinel: ${value === loginPassword ? "password" : value}`);
  return { status: response.status, body, agent: agent === bots[0] ? "browser" : "crawler", rsc };
}
const visible = (html: string) => html.replace(/<script\b[\s\S]*?<\/script>/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
function checkPublic(result: Awaited<ReturnType<typeof get>>, expectedTitle: string, statement: string, indexable: boolean, id: string) {
  ok(result.status === 200, `public status (${result.agent}) was ${result.status}`);
  ok(visible(result.body).includes(statement), "actual HTML contains statement");
  const noindex = /<meta name="robots" content="noindex, nofollow"/.test(result.body);
  ok(noindex === !indexable, "robots policy matches eligibility");
  const graph = result.body.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
  if (indexable) {
    ok(result.body.includes(`<title>${expectedTitle} | Physcratic</title>`), "metadata title");
    ok(result.body.includes(`rel="canonical" href="http://localhost:3100/dashboard/authored/${id}"`), "normalized canonical");
    ok(result.body.includes('name="robots" content="index, follow"'), "explicit index and follow");
    ok(result.body.includes('property="og:title"') && result.body.includes('property="og:url"'), "Open Graph fields");
    const data = JSON.parse(graph ?? "{}");
    assert.equal(data["@type"], "LearningResource");
    assert.equal(data.name, expectedTitle);
    ok(data.description.includes(statement), "graph and statement share the current revision");
  } else {
    ok(!result.body.includes('rel="canonical"') && !graph, "ineligible has no discovery canonical or graph");
  }
}
function checkEmpty(result: Awaited<ReturnType<typeof get>>, expected: number) {
  if (!result.rsc) ok(result.status === expected, `document status (${result.agent}) ${result.status}, expected ${expected}`);
  for (const value of [titleA, titleB, textA, textB, "LearningResource", 'rel="canonical"']) ok(!result.body.includes(value), "no problem-specific failure output");
}
async function chromiumDocuments() {
  if (!browserTools) return null;
  const { chromium } = createRequire(join(browserTools, "package.json"))("playwright");
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  closeBrowser = () => browser.close();
  const visit = async (id: string, status: number, memberCookie?: string) => {
    const context = await browser.newContext();
    try {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      if (memberCookie) {
        await context.addCookies([{ name: "better-auth.session_token", value: memberCookie.split("=", 2)[1], url: origin }]);
      }
      const page = await context.newPage();
      const response = await page.goto(`${origin}/dashboard/authored/${id}`);
      ok(response?.status() === status, `Chromium document status ${status}`);
      const cache = response?.headers()["cache-control"] ?? "";
      ok(cache.includes("private") && cache.includes("no-store"), "Chromium document private no-store");
      if (status === 200) {
        await page.getByText("Find x.", { exact: true }).waitFor();
        await page.locator("math").first().waitFor({ state: "attached" });
        await page.getByRole("heading", { name: memberCookie ? "Submit an answer" : "Sign in to practise" }).waitFor();
        ok((await page.locator('link[rel="canonical"]').getAttribute("href"))?.endsWith(`/${id}`), "Chromium current canonical");
      } else {
        const body = await page.locator("body").innerText();
        ok(![titleA, textA, titleB, textB, ...privateValues].some(value => body.includes(value)), "Chromium error has no private or stale content");
        ok(await page.locator('link[rel="canonical"], meta[property="og:url"]').count() === 0, "Chromium error has no positive discovery metadata");
      }
      browserEvidence.push({ viewer: memberCookie ? "verified" : "guest", status, cache });
    } finally {
      await context.close();
    }
  };
  const transitions = async () => {
    const initial = "A trolley moves east across a marked floor.";
    const updated = "A trolley moves west across a marked floor.";
    const title = "Chromium transition fixture";
    const { id, version } = await create(document(title, initial));
    const path = `/dashboard/authored/${id}`;
    const api = `/api/authored-problems/${id}`;
    const context = await browser.newContext();
    try {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      const second = await context.newPage();
      const library = `${origin}/problems?collection=authored&q=${encodeURIComponent(title)}`;
      const pathOf = (url: string) => new URL(url).pathname;
      const isFlight = response => pathOf(response.url()) === path && response.request().headers().rsc === "1";
      const linkOn = page => page.locator(`a[href="${path}"]`);
      const browserFetch = (tab, url: string, headers: Record<string, string> = {}) =>
        tab.evaluate(async ({ url, headers }) => {
          const response = await fetch(url, { headers, cache: "no-store" });
          return { status: response.status, cache: response.headers.get("cache-control") ?? "", body: await response.text() };
        }, { url, headers });
      const record = (scenario: string, result: { status: number; cache: string; body: string }, status: number, prohibited: string[]) => {
        ok(result.status === status && /private.*no-store/.test(result.cache), scenario);
        ok(![...prohibited, ...privateValues].some(value => result.body.includes(value)), `${scenario}: safe response`);
        browserEvidence.push({ scenario, status, cache: result.cache });
        return result.body;
      };
      const navigate = async (tab, scenario: string) => {
        const flight = tab.waitForResponse(isFlight);
        await linkOn(tab).click();
        const response = await flight;
        const cache = response.headers()["cache-control"] ?? "";
        ok(response.status() === 200 && /private.*no-store/.test(cache) &&
          response.headers()["content-type"].includes("text/x-component"), `${scenario}: Flight transport`);
        browserEvidence.push({ scenario, status: response.status(), cache, flight: true });
      };
      const focus = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));

      for (const tab of [page, second]) {
        let prefetches = 0;
        tab.on("request", request => { if (pathOf(request.url()) === path) prefetches++; });
        await tab.goto(library);
        await linkOn(tab).scrollIntoViewIfNeeded();
        await linkOn(tab).hover();
        await pause(700);
        ok(prefetches === 0, "authored card did not prefetch on mount or hover");
      }
      await page.evaluate(() => { document.documentElement.dataset.navigationMarker = "present"; });
      await navigate(page, "client navigation");
      await page.getByText(initial, { exact: true }).waitFor();
      ok(await page.evaluate(() => document.documentElement.dataset.navigationMarker) === "present", "same browser document after navigation");
      browserEvidence.push({ scenario: "authored card viewport and hover", requests: 0 });

      const next = document(title, updated);
      const saved = await author("update", { version, content: next, privateParts: privateParts(next, hidden) }, 200, id);
      const published = await author("publish", { version: saved.version }, 200, id);
      ok(record("republish API", await browserFetch(page, api), 200, [initial]).includes(updated), "fresh API reads new revision");
      await page.bringToFront();
      await focus();
      await page.getByText(/A new revision is published/).waitFor();
      await page.getByRole("button", { name: "Reload current problem" }).click();
      await page.getByText(updated, { exact: true }).waitFor();
      ok((await page.reload())?.status() === 200, "document reload after republish");
      await page.getByText(updated, { exact: true }).waitFor();
      ok(await page.getByText(initial, { exact: true }).count() === 0, "reloaded document has only the new statement");

      await admin.query(`REVOKE SELECT (kind, restricted, problem_id, user_id) ON community_restriction FROM ${login}`);
      try {
        record("failed recheck API", await browserFetch(page, api), 503, [initial, updated, title]);
        await focus();
        await page.getByText(/could not confirm the current publication/).waitFor();
        ok(await page.getByText(updated, { exact: true }).count() === 0, "open reader hides failed statement");
        record("failed Flight payload", await browserFetch(second, path, { RSC: "1" }), 200,
          [initial, updated, title, "LearningResource"]);
        await navigate(second, "failed client navigation");
      } finally {
        await admin.query(`GRANT SELECT (kind, restricted, problem_id, user_id) ON community_restriction TO ${login}`);
      }

      await second.goto(library);
      await linkOn(second).waitFor();
      await page.bringToFront();
      await page.reload();
      await page.getByText(updated, { exact: true }).waitFor();
      const prefetch = () => browserFetch(second, path, { RSC: "1", "Next-Router-Prefetch": "1" });
      const earlierPrefetch = record("public prefetch", await prefetch(), 200, [initial]);
      await author("unpublish", { version: published.version }, 200, id);
      record("withdrawn prefetch", await prefetch(), 200, [initial, updated, title, "LearningResource"]);
      browserEvidence.push({ scenario: "public prefetch included statement", result: earlierPrefetch.includes(updated) });
      record("withdrawn recheck API", await browserFetch(page, api), 404, [initial, updated, title]);
      await focus();
      await page.getByText(/Its statement is hidden/).waitFor();
      ok(await page.getByText(updated, { exact: true }).count() === 0, "open reader hides withdrawn statement");
      record("withdrawn Flight payload", await browserFetch(second, path, { RSC: "1" }), 200,
        [initial, updated, title, "LearningResource"]);
      await navigate(second, "withdrawn client navigation");
      await second.getByRole("heading", { name: "Page not found" }).waitFor();
      const withdrawnDocument = await page.reload();
      ok(withdrawnDocument?.status() === 404 && /private.*no-store/.test(withdrawnDocument.headers()["cache-control"] ?? ""),
        "document reload after withdrawal");
      ok(await page.getByText(updated, { exact: true }).count() === 0, "withdrawn document has no prior statement");
    } finally {
      await context.close();
    }
  };
  return { visit, transitions };

}
async function count() {
  const { rows } = await admin.query<{ count: number }>(`SELECT coalesce(sum(calls), 0)::int AS count
    FROM pg_stat_statements WHERE userid = (SELECT oid FROM pg_roles WHERE rolname = $1)
      AND query LIKE '%candidate_keys AS MATERIALIZED%'`, [login]);
  return rows[0].count;
}

const screeningEvidence: object[] = [];
const targetText = "A body rolls down an inclined plane.";
const fixtureId = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
async function seed(id: string, content: AuthoredDocument, publishedAt: string | null = null) {
  const revisionId = randomUUID();
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO authored_problem(id, slug, owner_id) VALUES($1, $2, $3)", [id, id, owner]);
    for (const v of content.attachments) {
      await client.query(`INSERT INTO author_media(id, problem_id, purpose, pathname, filename, media_type, bytes, sha256, state)
        VALUES($1,$2,$3,$4,'diagram.png','image/png',1,$5,'ready')`,
        [v.id, id, v.purpose, v.id, createHash("sha256").update(v.id).digest("hex")]);
      await client.query("INSERT INTO author_revision_media(revision_id, problem_id, media_id, purpose) VALUES($1,$2,$3,$4)",
        [revisionId, id, v.id, v.purpose]);
    }
    for (const part of content.sections.flatMap(s => s.parts)) {
      await client.query("INSERT INTO authored_revision_part(revision_id,part_id,answer_mode) VALUES($1,$2,$3)",
        [revisionId, part.id, part.answerMode]);
      await client.query("INSERT INTO authored_revision_private_part(revision_id,part_id,answer_mode,data) VALUES($1,$2,$3,$4)",
        [revisionId, part.id, part.answerMode, { partId: part.id, key: { kind: part.answerMode }, hints: [], solution: [] }]);
    }
    await client.query(`INSERT INTO authored_revision(id,problem_id,number,content,published_at)
      VALUES($1,$2,1,$3,coalesce($4::timestamptz,now()))`, [revisionId, id, content, publishedAt]);
    await client.query("UPDATE authored_problem SET state='published', published_revision_id=$2 WHERE id=$1", [id, revisionId]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function archive() {
  await admin.query("UPDATE authored_problem SET state='archived' WHERE state='published'");
}

async function padded(title: string, bytes: number) {
  const doc = document(title, targetText);
  const padding = Array.from({ length: 4 }, () => text(""));
  doc.context.push(...padding);
  const { rows: [{ size }] } = await admin.query("SELECT octet_length(($1::jsonb)::text) AS size", [doc]);
  let remaining = bytes - size;
  for (const block of padding) {
    const amount = Math.min(remaining, 11_000);
    block.spans[0].text = "z".repeat(amount);
    remaining -= amount;
  }
  assert.equal(remaining, 0);
  return doc;
}

async function screeningRegression() {
  await archive();
  const target = fixtureId(9000);
  const candidate = (title: string) => document(title, targetText);
  await seed(target, candidate("Screening target"));
  const duplicate = fixtureId(1);
  await seed(duplicate, candidate("Malformed predecessor"));
  await admin.query("ALTER TABLE authored_revision DISABLE TRIGGER authored_revision_immutable");
  try {
    await admin.query(`UPDATE authored_revision SET content=jsonb_set(content,'{methodTags}','false') WHERE problem_id=$1`, [duplicate]);
  } finally {
    await admin.query("ALTER TABLE authored_revision ENABLE TRIGGER authored_revision_immutable");
  }
  checkPublic(await get(target), "Screening target", targetText, true, target);
  checkEmpty(await get(duplicate), 500);
  const invalidDate = fixtureId(9);
  await seed(invalidDate, candidate("Invalid date predecessor"), "infinity");
  checkEmpty(await get(invalidDate), 500);
  checkPublic(await get(target), "Screening target", targetText, true, target);

  const representative = fixtureId(2);
  await seed(representative, candidate("Exact predecessor"));
  checkPublic(await get(target), "Screening target", targetText, false, target);
  await admin.query("UPDATE authored_problem SET state='archived',published_revision_id=NULL WHERE id=$1", [representative]);
  checkEmpty(await get(representative), 404);
  checkPublic(await get(target), "Screening target", targetText, true, target);

  for (const n of [3, 4]) {
    const diagram = candidate(`Diagram fixture ${n}`);
    const mediaId = randomUUID();
    diagram.attachments.push({ id: mediaId, purpose: "statement-image" });
    diagram.context.push({ id: randomUUID(), kind: "image", mediaId, alt: "Inclined plane diagram", caption: "" });
    await seed(fixtureId(n), diagram);
    checkPublic(await get(fixtureId(n)), diagram.title, targetText, true, fixtureId(n));
  }
  for (const [n, notation] of [[5, "x²=4"], [6, "x2=4"]] as const) {
    const mathDoc = candidate(`Math fixture ${n}`);
    mathDoc.context.push(math(notation));
    await seed(fixtureId(n), mathDoc);
    checkPublic(await get(fixtureId(n)), mathDoc.title, targetText, true, fixtureId(n));
  }

  for (const n of [7, 8]) {
    const doc = candidate(`Part layout fixture ${n}`);
    const extra = text("Show your working.");
    const [part] = doc.sections[0].parts;
    if (n === 7) part.blocks.push(extra);
    else doc.sections[0].parts.push({ ...part, id: randomUUID(), blocks: [extra] });
    await seed(fixtureId(n), doc);
    checkPublic(await get(fixtureId(n)), doc.title, targetText, true, fixtureId(n));
  }

  await archive();
  await admin.query("UPDATE authored_problem SET state='published' WHERE id=$1", [target]);
  for (let i = 100; i <= 166; i++) {
    const doc = document(`Screened fixture ${i}`, `An unrelated synthetic statement numbered ${i}.`);
    await seed(fixtureId(i), doc);
    const count = i - 98;
    if ([63, 64, 65, 68].includes(count)) {
      checkPublic(await get(target), "Screening target", targetText, count <= 64, target);
      screeningEvidence.push({ publishedKeysIncludingTarget: count, documentStatus: 200, indexable: count <= 64 });
    }
  }
  checkPublic(await get(fixtureId(100)), "Screened fixture 100", "An unrelated synthetic statement numbered 100.", true, fixtureId(100));

  const explain = async (problemId: string, scenario: string) => {
    const client = await runtime.connect();
    try {
      await client.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'");
      let statement: QueryConfig | undefined;
      const inspect = async (query: QueryConfig) => {
        statement = query;
        return client.query(query);
      };
      const result = await readAuthoredDiscovery({ query: inspect as typeof runtime.query }, problemId);
      assert.equal(result.kind, "public");
      assert.match(statement?.text ?? "", /candidate_keys AS MATERIALIZED/);
      assert.ok(statement);
      const { rows } = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement.text}`, statement.values);
      const [plan] = rows[0]["QUERY PLAN"];
      type Plan = { "Node Type": string; "Subplan Name"?: string; "Index Name"?: string; "Actual Rows": number; "Actual Loops": number; Plans?: Plan[] };
      function nodes(p: Plan): Plan[] { return [p, ...(p.Plans ?? []).flatMap(nodes)]; }
      const steps = nodes(plan.Plan);
      const limit = steps.find(p => p["Node Type"] === "Limit");
      ok(!!limit && limit["Actual Rows"] <= 64 && limit["Actual Loops"] === 1, "one bounded published-key window");
      screeningEvidence.push({
        scenario, keys: limit?.["Actual Rows"], index: steps.filter(p => p["Index Name"]).map(p => p["Index Name"]),
        buffers: plan.Plan["Shared Hit Blocks"] + plan.Plan["Shared Read Blocks"], executionMs: plan["Execution Time"],
        revisionRows: steps.filter(p => p["Index Name"]?.startsWith("authored_revision"))
          .map(p => ({ perLoop: p["Actual Rows"], loops: p["Actual Loops"] })),
      });
    } finally {
      await client.query("ROLLBACK").finally(() => client.release());
    }
  };
  await admin.query(`INSERT INTO authored_problem(id,slug,owner_id,state)
    SELECT gen_random_uuid(), 'historical-' || n, $1, 'archived' FROM generate_series(1,10000) n;
  `.trim(), [owner]);
  await admin.query("ANALYZE authored_problem; ANALYZE authored_revision; ANALYZE community_restriction");
  await explain(target, "count overflow with 10000 archived keys");

  await archive();
  await admin.query("UPDATE authored_problem SET state='published' WHERE id=$1", [target]);
  const { rows: [{ targetBytes }] } = await admin.query('SELECT octet_length(content::text) AS "targetBytes" FROM authored_revision WHERE problem_id=$1', [target]);
  for (let i = 200; i < 215; i++) await seed(fixtureId(i), await padded(`Aggregate fixture ${i}`, 32768));
  for (const [i, delta] of [-1, 0, 1].entries()) {
    const id = fixtureId(220 + i);
    await seed(id, await padded(`Aggregate edge ${i}`, 32768 - targetBytes + delta));
    const { rows: [{ bytes }] } = await admin.query(`SELECT sum(octet_length(r.content::text))::int AS bytes
      FROM authored_problem p JOIN authored_revision r ON r.id=p.published_revision_id WHERE p.state='published'`);
    assert.equal(bytes, 524288 + delta);
    checkPublic(await get(target), "Screening target", targetText, delta <= 0, target);
    screeningEvidence.push({ bytes, documentStatus: 200, indexable: delta <= 0 });
    if (delta === 0) await explain(target, "exact aggregate byte cap");
    await admin.query("UPDATE authored_problem SET state='archived' WHERE id=$1", [id]);
  }
  const oversized = fixtureId(250);
  await seed(oversized, await padded("Oversized predecessor", 32769));
  checkPublic(await get(target), "Screening target", targetText, true, target);
  checkPublic(await get(oversized), "Oversized predecessor", targetText, false, oversized);

  // Inject a screening-only failure at the query boundary. Both fallback reads are real restricted LOGIN queries.
  const fallback = async (query: QueryConfig) => {
    if (query.text.includes("candidate_keys")) throw new Error("synthetic screening failure");
    return runtime.query(query);
  };
  const publicFallback = await readAuthoredDiscovery({ query: fallback as typeof runtime.query }, target);
  ok(publicFallback.kind === "public" && publicFallback.seo === null, "fresh required-only fallback after optional failure");
  assert.deepEqual(await readAuthoredDiscovery({ query: fallback as typeof runtime.query }, unknown), { kind: "absent" });
}

try {
  await admin.query(`CREATE EXTENSION pg_stat_statements;
    CREATE TABLE "user"(id text PRIMARY KEY, name text NOT NULL DEFAULT 'Synthetic member', email text, "emailVerified" boolean NOT NULL DEFAULT true,
      image text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(), "termsAcceptedVersion" text, "termsAcceptedAt" timestamptz);
  CREATE TABLE account(id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL, "userId" text NOT NULL, "accessToken" text, "refreshToken" text, "idToken" text,
    "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
  CREATE TABLE verification(id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now());
    CREATE TABLE "rateLimit"(id text PRIMARY KEY, key text NOT NULL, count integer NOT NULL, "lastRequest" bigint NOT NULL);
    CREATE TABLE session(id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text NOT NULL UNIQUE, "createdAt" timestamptz NOT NULL DEFAULT now(),
      "updatedAt" timestamptz NOT NULL DEFAULT now(), "ipAddress" text, "userAgent" text, "userId" text NOT NULL REFERENCES "user"(id));
    INSERT INTO "user"(id,email) VALUES ('${owner}','writer@example.test'), ('${reader}','member@example.test'), ('${deleted}','deleted@example.test');
    CREATE ROLE ${login} LOGIN PASSWORD '${loginPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;`);
  await installAchievementFixtures(admin, { userTableExists: true });
  for (const migration of ["0010_community_medals", "0012_community_problem_stats", "0013_community_comments", "0014_community_moderation", "0019_staff_actions", "0020_authored_public_solutions"]) {
    await admin.query(await readFile(`migrations/${migration}.up.sql`, "utf8"));
  }
  await admin.query(`GRANT USAGE ON SCHEMA public TO ${login};
    GRANT SELECT ON authored_problem, authored_revision TO ${login};
    GRANT SELECT (kind, restricted, problem_id, user_id) ON community_restriction TO ${login};
    GRANT SELECT ON "user", session, account, verification TO ${login};
    GRANT SELECT,INSERT,UPDATE ON "rateLimit" TO ${login};`);
  const token = randomBytes(24).toString("hex");
  await admin.query('INSERT INTO session(id,"expiresAt",token,"userId") VALUES($1, now()+interval \'7 days\', $2, $3)', ["fixture-member-session", token, reader]);
  const signed = encodeURIComponent(`${token}.${createHmac("sha256", secret).update(token).digest("base64")}`);
  const cookie = `better-auth.session_token=${signed}`;
  privateValues.push(token, "member@example.test");

  const original = document(titleA, textA);
  const current = await create(original);
  currentId = current.id;
  const draft = await create(document("Draft fixture", "Draft-only statement."), "draft");
  const thin = await create(document("Thin prompt fixture", "Placeholder", text("test")));
  const short = document("Short math fixture", "Find x.", text("Solve for x."));
  short.context.push(math("x^2=4"));
  const shortProblem = await create(short);
  const authorized = document("Authorized source fixture", "A capacitor supplies a load through a switch.");
  authorized.provenance = { kind: "authorized", source: "Organizer: 2012 mechanics collection", rightsDeclaration: "Permission granted." };
  const authorizedProblem = await create(authorized);
  const malformed = document("Malformed source fixture", "A pendulum swings through a small angle.");
  malformed.provenance = { kind: "authorized", source: "https:/broken", rightsDeclaration: "Permission granted." };
  const malformedProblem = await create(malformed);
  const injection = await create(document("Unsafe </script> fixture", "An input includes </script><script id=injected>ignored</script>."));
  const duplicate = await create(document("Alternate title", textA));
  const orderedDuplicates = [current.id, duplicate.id].sort();
  ok(authoredSeoEnabled({ VERCEL_ENV: "production" }) === false, "default OFF");
  ok(authoredSeoEnabled({ VERCEL_ENV: "preview", AUTHORED_SEO_ENABLED: "true" }) === false, "preview is excluded");
  assert.deepEqual((await runtime.query("SELECT current_user,session_user")).rows[0], { current_user: login, session_user: login });
  await assert.rejects(runtime.query("SELECT data FROM authored_revision_private_part"), { code: "42501" });
  await assert.rejects(runtime.query("SELECT target_id FROM community_restriction"), { code: "42501" });

  // OFF stays usable even with moderation unavailable and runs no discovery statement.
  await admin.query("ALTER TABLE community_restriction RENAME TO fixture_restriction");
  await start(false);
  checkPublic(await get(current.id), titleA, textA, false, current.id);
  ok((await get(unknown)).status === 200, "OFF preserves the existing absent shell");
  ok(await count() === 0, "OFF executed zero discovery statements");
  await admin.query("ALTER TABLE fixture_restriction RENAME TO community_restriction");
  await start(true);

  const browser = await chromiumDocuments();
  if (browser) {
    await browser.visit(shortProblem.id, 200);
    await browser.visit(shortProblem.id, 200, cookie);
    await browser.visit(draft.id, 404);
  }
  const session = await fetch(origin + "/api/auth/get-session", { headers: { cookie } });
  ok((await session.json())?.user?.id === reader, `real signed fixture session (${session.status}): ${log}`);
  for (const [agent, member] of [[bots[0], cookie], [bots[1], undefined]] as const) {
    const before = await count();
    checkPublic(await get(current.id.toUpperCase(), agent, member), titleA, textA, current.id === orderedDuplicates[0], current.id);
    ok(await count() - before === 1, "one real discovery statement across initial HTML and metadata");
    checkEmpty(await get(draft.id, agent, member), 404);
    checkEmpty(await get(unknown, agent, member), 404);
    const beforeInvalid = await count();
    checkEmpty(await get("invalid", agent, member), 404);
    ok(await count() === beforeInvalid, "invalid UUID executed no discovery query");
  }
  checkPublic(await get(duplicate.id), "Alternate title", textA, duplicate.id === orderedDuplicates[0], duplicate.id);
  checkPublic(await get(shortProblem.id.toUpperCase()), "Short math fixture", "Find x.", true, shortProblem.id);
  checkPublic(await get(authorizedProblem.id), authorized.title, "A capacitor supplies a load through a switch.", true, authorizedProblem.id);
  checkPublic(await get(malformedProblem.id), malformed.title, "A pendulum swings through a small angle.", false, malformedProblem.id);
  checkPublic(await get(thin.id), "Thin prompt fixture", "Placeholder", false, thin.id);
  const unsafe = await get(injection.id);
  ok(unsafe.status === 200 && unsafe.body.includes('name="robots" content="noindex, nofollow"') && !unsafe.body.includes("<script id=injected>"), "injection remains readable and escapes executable markup");
  ok(!unsafe.body.includes("LearningResource"), "injection has no structured data");

  await admin.query("INSERT INTO community_restriction(kind,target_id,user_id,restricted,version) VALUES('user',$1,$1,true,1)", [owner]);
  checkPublic(await get(current.id), titleA, textA, false, current.id);
  await admin.query("DELETE FROM community_restriction WHERE kind='user'");
  await admin.query("INSERT INTO community_restriction(kind,target_id,problem_id,restricted,version) VALUES('problem',$1::uuid::text,$1::uuid,true,1)", [current.id]);
  for (const agent of bots) checkEmpty(await get(current.id, agent), 404);
  const restrictedApi = await fetch(`${origin}/api/authored-problems/${current.id}`, { headers: { cookie } });
  ok(restrictedApi.status === 404 && (restrictedApi.headers.get("cache-control") ?? "").includes("no-store"),
    "signed-in statement recheck respects a problem restriction");
  assert.deepEqual(await restrictedApi.json(), { error: "Problem not found." });
  await admin.query("DELETE FROM community_restriction WHERE kind='problem'");
  await admin.query("UPDATE authored_problem SET owner_id=$2 WHERE id=$1", [current.id, deleted]);
  checkPublic(await get(current.id), titleA, textA, false, current.id);
  await admin.query("UPDATE authored_problem SET owner_id=$2 WHERE id=$1", [current.id, owner]);

  const withdrawn = await author("unpublish", { version: current.version }, 200, current.id);
  for (const agent of bots) checkEmpty(await get(current.id, agent), 404);
  checkEmpty(await get(current.id, bots[0], cookie, true), 404);
  const next = document(titleB, textB);
  const saved = await author("update", { version: withdrawn.version, content: next, privateParts: privateParts(next, hidden) }, 200, current.id);
  process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = "false";
  const republished = await author("publish", { version: saved.version }, 200, current.id);
  checkPublic(await get(current.id), titleB, textB, true, current.id);

  const updated = await author("update", { version: republished.version, content: original, privateParts: privateParts(original, hidden) }, 200, current.id);
  const beforeRace = await count();
  const racing = await Promise.all([author("publish", { version: updated.version }, 200, current.id),
    ...Array.from({ length: 8 }, (_, i) => get(current.id, bots[i % 2]))]);
  for (const response of racing.slice(1) as Awaited<ReturnType<typeof get>>[]) {
    const beforePublish = visible(response.body).includes(textB);
    checkPublic(response, beforePublish ? titleB : titleA, beforePublish ? textB : textA,
      beforePublish || current.id === orderedDuplicates[0], current.id);
    ok(!visible(response.body).includes(beforePublish ? textA : textB), "concurrent response has one revision's statement");
  }
  ok(await count() - beforeRace === 8, "eight concurrent document requests executed eight discovery statements");
  checkPublic(await get(current.id), titleA, textA, current.id === orderedDuplicates[0], current.id);

  // The optional existing solution feature keeps its own permission and data path.
  await admin.query(`GRANT SELECT ON authored_revision_private_part,author_media,author_revision_media TO ${login};
    GRANT UPDATE(id) ON authored_problem TO ${login};`);
  const solutionProblem = await create(document("Circular motion fixture", "A bead moves on a circular track."), "public");
  const withSolution = await get(solutionProblem.id);
  checkPublic(withSolution, "Circular motion fixture", "A bead moves on a circular track.", true, solutionProblem.id);
  ok(withSolution.body.includes(publishedSolution), "authorized worked solution still loads");
  ok(!withSolution.body.match(/<script type="application\/ld\+json">[^<]*SYNTHETIC_PERMITTED/), "worked solution absent from graph");
  await admin.query(`REVOKE SELECT ON authored_revision_private_part,author_media,author_revision_media FROM ${login};
    REVOKE UPDATE(id) ON authored_problem FROM ${login};`);

  await admin.query(`REVOKE SELECT (kind, restricted, problem_id, user_id) ON community_restriction FROM ${login}`);
  if (browser) await browser.visit(current.id, 500, cookie);
  for (const agent of bots) checkEmpty(await get(current.id, agent), 500);
  checkEmpty(await get(current.id, bots[0], cookie, true), 500);
  await admin.query(`GRANT SELECT (kind, restricted, problem_id, user_id) ON community_restriction TO ${login};
    ALTER TABLE community_restriction RENAME TO fixture_restriction;`);
  for (const agent of bots) checkEmpty(await get(current.id, agent), 500);
  await admin.query("ALTER TABLE fixture_restriction RENAME TO community_restriction");
  const blocker = await admin.connect();
  try {
    await blocker.query("BEGIN; LOCK TABLE community_restriction IN ACCESS EXCLUSIVE MODE");
    assert.deepEqual(await readAuthoredDiscovery(runtime, current.id), { kind: "unavailable" });
    const failures = await Promise.all(bots.map(agent => get(current.id, agent)));
    for (const failure of failures) checkEmpty(failure, 500);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  const restored = await get(current.id);
  checkPublic(restored, titleA, textA, current.id === orderedDuplicates[0], current.id);
  for (const table of ["authored_problem", "authored_revision"]) {
    await admin.query(`REVOKE SELECT ON ${table} FROM ${login}`);
    for (const agent of bots) checkEmpty(await get(current.id, agent), 500);
    await admin.query(`GRANT SELECT ON ${table} TO ${login}`);
  }
  if (browser) {
    // The existing collection also resolves statement media. Keep its fixture
    // grants separate from the restricted-role reader checks above.
    await admin.query(`GRANT SELECT ON author_media,author_revision_media TO ${login}`);
    await browser.transitions();
    await admin.query(`REVOKE SELECT ON author_media,author_revision_media FROM ${login}`);
  }
  await screeningRegression();
  if (process.env.AUTHORED_DISCOVERY_EVIDENCE === "true") {
    console.log(JSON.stringify({ documents: observations, chromium: browserEvidence, screening: screeningEvidence }, null, 2));
  }
  console.log(`authored-discovery.live: ${checks} checks passed. Real restricted LOGIN, 1 query per eligible document, 8 parallel requests / 8 statements, 0 disabled discovery queries. Browser and Googlebot document 200/404/500, private/no-store.`);
} finally {
  await closeBrowser?.();
  await stop();
  await runtime.end();
  await admin.end();
}
