// Run the production-mode build against a new loopback PostgreSQL with pg_stat_statements preloaded.
// AUTHORING_TEST_DATABASE_URL must name the disposable authoring test database.
// Pass --card-media to qualify only the published card picture and discovery boundary.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Pool, type QueryConfig } from "pg";
import sharp from "sharp";
import { authorMediaPath } from "../lib/author-media.ts";
import { createAuthorMediaApi } from "../lib/author-media-api.ts";
import { createCardImageApi } from "../lib/authored-card-image-api.ts";
import { createAuthoredLibraryApi } from "../lib/authored-library-api.ts";
import { authoredSeoEnabled } from "../lib/authored-discovery.ts";
import { communityBatchSize, readAuthoredDiscovery, readCommunityBoundaries, readCommunityPage } from "../lib/authored-discovery-server.ts";
import { allProblemPages } from "../lib/seo/problem-pages.ts";
import { openDiscoveryCursor, sealDiscoveryCursor } from "../lib/seo/discovery-cursor.ts";
import { publicSolutionPolicy } from "../lib/authored-solution-policy.ts";
import { createProblemAuthoringApi } from "../lib/problem-authoring-api.ts";
import type { AuthoredDocument, PrivatePart } from "../lib/problem-authoring.ts";
import { memoryAuthorStorage } from "./author-media-fixtures.ts";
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
async function start(enabled: boolean, database = runtimeUrl.href, cursorSecret = secret) {
  await stop();
  log = "";
  server = spawn(node, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: { ...process.env, DATABASE_URL: database, BETTER_AUTH_SECRET: cursorSecret, BETTER_AUTH_URL: origin,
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
      const linkOn = tab => tab.getByRole("link", { name: `Open problem: Community, ${title}`, exact: true });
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
        const directoryLink = tab.getByRole("link", { name: title, exact: true });
        if (await directoryLink.isVisible()) {
          await directoryLink.scrollIntoViewIfNeeded();
          await directoryLink.hover();
        }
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
  const noJavaScriptLinks = async (id: string) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      await context.route("**/*", route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      for (const path of ["/problems", "/problems/topics/mechanics"]) {
        assert.equal((await page.goto(origin + path))?.status(), 200);
        ok(await page.locator(`a[href="/dashboard/authored/${id}"]`).first().isVisible(), "community reader link is visible without JavaScript");
      }
      browserEvidence.push({ scenario: "JavaScript disabled in library and topic pages", visibleLinks: 2 });
    } finally {
      await context.close();
    }
  };
  return { visit, transitions, noJavaScriptLinks };

}
async function count() {
  const { rows } = await admin.query<{ count: number }>(`SELECT coalesce(sum(calls), 0)::int AS count
    FROM pg_stat_statements WHERE userid = (SELECT oid FROM pg_roles WHERE rolname = $1)
      AND query LIKE '%digest_groups(problem_id, position)%'`, [login]);
  return rows[0].count;
}

const screeningEvidence: object[] = [];
const surfaceEvidence: object[] = [];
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
        VALUES($1,$2,$3,$4,'fixture',CASE WHEN $3 LIKE '%-pdf' THEN 'application/pdf' ELSE 'image/png' END,1,$5,'ready')`,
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

const migrationPath = "migrations/0034_authored_discovery_fingerprint";
const migrationUp = () => readFile(migrationPath + ".up.sql", "utf8");
const migrationDown = () => readFile(migrationPath + ".down.sql", "utf8");
const indexName = "authored_revision_statement_v1_idx";
const focalId = "f0000000-0000-4000-8000-000000000001";

async function bulk(doc: AuthoredDocument, from: number, to: number, existing?: string, archived = false) {
  const client = await admin.connect();
  try {
    for (let first = from; first <= to; first += 500) {
      await client.query("BEGIN");
      await client.query(`CREATE TEMP TABLE bulk_revision ON COMMIT DROP AS
        SELECT n, coalesce($3::uuid, ('e0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid) AS problem,
          gen_random_uuid() AS revision, gen_random_uuid() AS part
        FROM generate_series($1::int,$2::int) n`, [first, Math.min(first + 499, to), existing ?? null]);
      if (!existing) await client.query("INSERT INTO authored_problem(id,slug,owner_id) SELECT problem,problem::text,$1 FROM bulk_revision", [owner]);
      await client.query("INSERT INTO authored_revision_part SELECT revision,part,'numeric' FROM bulk_revision");
      await client.query(`INSERT INTO authored_revision_private_part(revision_id,part_id,answer_mode,data)
        SELECT revision,part,'numeric',jsonb_build_object('partId',part,'key',jsonb_build_object('kind','numeric')) FROM bulk_revision`);
      await client.query(`INSERT INTO authored_revision(id,problem_id,number,content)
        SELECT revision,problem,CASE WHEN $2 THEN n+1 ELSE 1 END,
          jsonb_set(jsonb_set($1::jsonb,'{sections,0,parts,0,id}',to_jsonb(part)),
            '{title}',CASE WHEN $2 THEN $1::jsonb->'title' ELSE to_jsonb('Unrelated synthetic '||n) END)
        FROM bulk_revision`, [doc, !!existing]);
      if (!existing) await client.query("UPDATE authored_problem p SET state=$1,published_revision_id=b.revision FROM bulk_revision b WHERE p.id=b.problem",
        [archived ? "archived" : "published"]);
      await client.query("COMMIT");
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function explain(problemId: string, scenario: string, expectIndexable: boolean) {
  const client = await runtime.connect();
  try {
    await client.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'");
    const statements: QueryConfig[] = [];
    let returnedBytes = 0;
    const inspect = async (query: QueryConfig) => {
      statements.push(query);
      const result = await client.query(query);
      returnedBytes += Buffer.byteLength(JSON.stringify(result.rows));
      return result;
    };
    const result = await readAuthoredDiscovery({ query: inspect as typeof runtime.query }, problemId);
    ok(result.kind === "public" && !!result.seo === expectIndexable, scenario);
    assert.equal(statements.length, 1);
    const [statement] = statements;
    const { rows } = await client.query(`EXPLAIN (ANALYZE, BUFFERS, SERIALIZE TEXT, FORMAT JSON) ${statement.text}`, statement.values);
    const [plan] = rows[0]["QUERY PLAN"];
    type Plan = { "Node Type": string; "Index Name"?: string; "Actual Rows": number; "Actual Loops": number;
      "Shared Hit Blocks": number; "Shared Read Blocks": number; "Subplan Name"?: string; Plans?: Plan[] };
    function nodes(p: Plan): Plan[] { return [p, ...(p.Plans ?? []).flatMap(nodes)]; }
    const steps = nodes(plan.Plan);
    const index = steps.filter(p => p["Index Name"] === indexName);
    const groups = steps.find(p => p["Node Type"] === "Recursive Union");
    ok(index.some(p => p["Actual Loops"] > 0) && !!groups && groups["Actual Rows"] <= 65, "bounded digest index visits");
    const revisions = steps.filter(p => p["Index Name"]?.startsWith("authored_revision_") && p["Index Name"] !== indexName);
    ok(revisions.some(p => p["Actual Loops"] > 0) &&
      revisions.every(p => p["Index Name"] === "authored_revision_pkey" && p["Actual Rows"] <= 1),
    "required and candidate reads use only bounded revision ID lookups");
    screeningEvidence.push({
      scenario, roundTrips: statements.length, returnedBytes, executionMs: plan["Execution Time"],
      explainPlan: plan.Plan, serialization: plan.Serialization, buffers: plan.Plan["Shared Hit Blocks"] + plan.Plan["Shared Read Blocks"],
      plan: steps.filter(p => p["Index Name"] || p["Subplan Name"]).map(p => ({
        node: p["Node Type"], subplan: p["Subplan Name"], index: p["Index Name"],
        rows: p["Actual Rows"], loops: p["Actual Loops"],
      })),
    });
  } finally {
    await client.query("ROLLBACK").finally(() => client.release());
  }
}

async function explainCommunity(scenario: string) {
  const client = await runtime.connect();
  try {
    await client.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'");
    const queries: QueryConfig[] = [];
    let returnedBytes = 0;
    const query = async (statement: QueryConfig) => {
      queries.push(statement);
      const result = await client.query(statement);
      returnedBytes += Buffer.byteLength(JSON.stringify(result.rows));
      return result;
    };
    const result = await readCommunityPage({ query: query as typeof runtime.query }, {
      after: "e0000000-0000-4000-8000-000000000000",
    });
    assert.equal(result.kind, "page");
    assert.equal(queries.length, 1);
    const { rows } = await client.query(`EXPLAIN (ANALYZE, BUFFERS, SERIALIZE TEXT, FORMAT JSON) ${queries[0].text}`, queries[0].values);
    const [plan] = rows[0]["QUERY PLAN"];
    const serialized = JSON.stringify(plan.Plan);
    assert.match(serialized, /authored_revision_statement_v1_idx/);
    assert.match(serialized, /authored_problem_pkey/);
    assert.doesNotMatch(serialized, /authored_revision_problem_id_key/);
    assert.ok(result.inspected <= communityBatchSize && returnedBytes <= 1024 * 1024);
    screeningEvidence.push({ scenario, roundTrips: queries.length, returnedBytes, inspected: result.inspected, eligible: result.entries.length,
      executionMs: plan["Execution Time"], serialization: plan.Serialization,
      sharedHits: plan.Plan["Shared Hit Blocks"], sharedReads: plan.Plan["Shared Read Blocks"], explainPlan: plan.Plan });
  } finally {
    await client.query("ROLLBACK").finally(() => client.release());
  }
}

async function discoverySurface(path: string, agent = bots[0]) {
  const started = performance.now();
  const response = await fetch(origin + path, { headers: { "user-agent": agent }, redirect: "manual" });
  const body = await response.text();
  surfaceEvidence.push({ path: path.split("?", 1)[0], agent: agent === bots[0] ? "browser" : "crawler",
    status: response.status, elapsedMs: performance.now() - started, bytes: Buffer.byteLength(body) });
  for (const value of privateValues) ok(!body.includes(value), "discovery surface excludes private data");
  return { status: response.status, body, cache: response.headers.get("cache-control") ?? "" };
}

const locations = (xml: string) =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1].replaceAll("&amp;", "&")));

// The index never advertises the bare community URL, so shard checks read the first shard it lists.
async function firstShard() {
  const shard = locations(await (await fetch(origin + "/sitemap.xml")).text())[1];
  assert.equal(shard?.pathname, "/sitemap-community.xml");
  assert.ok(shard.searchParams.get("after"), "the advertised shard carries a range");
  return shard.pathname + shard.search;
}

// The bare community URL answers with a redirect to the index and runs no SQL on the discovery role.
// With pg_stat_statements the calls are counted. Without it, as in the card media job, the discovery tables are
// held under an exclusive lock and the bare URL must still answer at once.
async function bareCommunityRunsNoSql(counted: boolean) {
  const bare = async () => {
    for (const search of ["", "?page=2"]) {
      const response = await fetch(`${origin}/sitemap-community.xml${search}`, { redirect: "manual", signal: AbortSignal.timeout(3000) });
      ok(response.status === 307 && new URL(response.headers.get("location") ?? "").pathname === "/sitemap.xml" &&
        response.headers.get("cache-control") === "public, max-age=0, s-maxage=300", "the bare community sitemap points at the index");
    }
  };
  if (counted) {
    const calls = async () => (await admin.query(`SELECT coalesce(sum(calls),0)::int AS calls FROM pg_stat_statements
      WHERE userid=(SELECT oid FROM pg_roles WHERE rolname=$1)`, [login])).rows[0].calls;
    const before = await calls();
    await bare();
    assert.equal(await calls(), before, "the bare community sitemap executes zero SQL on the discovery role");
    return;
  }
  const blocker = await admin.connect();
  try {
    await blocker.query("BEGIN");
    await blocker.query("LOCK TABLE authored_problem, authored_revision IN ACCESS EXCLUSIVE MODE");
    await bare();
    ok(true, "the bare community sitemap answers while the discovery tables are locked");
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
}

async function discoverySurfaces(representative: string, other: string) {
  const path = `/dashboard/authored/${representative}`;
  for (const agent of bots) {
    const index = await discoverySurface("/sitemap.xml", agent);
    ok(index.status === 200 && index.body.includes("<sitemapindex "), "submitted sitemap is an index when enabled");
    const [official, community] = locations(index.body);
    assert.equal(official.pathname, "/sitemap-static.xml");
    assert.equal(official.origin, "http://localhost:3100");
    const staticXml = await discoverySurface(official.pathname, agent);
    ok(staticXml.status === 200 && locations(staticXml.body).length > 190 && !staticXml.body.includes("/dashboard/authored/"),
      "official sitemap is complete and independent");
    const shard = await discoverySurface(community.pathname + community.search, agent);
    ok(shard.status === 200 && shard.cache === "public, max-age=0, s-maxage=300" && index.cache === shard.cache &&
      locations(shard.body).some(url => url.pathname === path),
      "public representative is in the community sitemap");
    assert.match(shard.body, /<lastmod>\d{4}-\d{2}-\d{2}T[^<]+Z<\/lastmod>/);
    assert.ok(!shard.body.includes(other));
    for (const aiPath of ["/llms.txt", "/llms-full.txt", "/llms-community.txt"]) {
      const ai = await discoverySurface(aiPath, agent);
      ok(ai.status === 200 && ai.cache.includes("no-store") && ai.body.includes(path) && !ai.body.includes(other), "AI document lists eligible canonical links");
      if (aiPath === "/llms.txt") assert.ok(Buffer.byteLength(ai.body) <= 5120);
    }
    for (const htmlPath of ["/problems", "/problems/topics/mechanics"]) {
      const html = await discoverySurface(htmlPath, agent);
      ok(html.status === 200 && html.body.includes(`href="${path}"`) && !html.body.includes(`href="/dashboard/authored/${other}"`),
        "server HTML links to the live representative");
    }
  }
  const guarded = await discoverySurface("/sitemap-community.xml?after=invalid");
  assert.equal(guarded.status, 400);

  await admin.query("ALTER TABLE community_restriction RENAME TO fixture_restriction");
  try {
    for (const agent of bots) {
      const index = await discoverySurface("/sitemap.xml", agent);
      ok(index.status === 200 && locations(index.body)[0].pathname === "/sitemap-static.xml", "static sitemap remains advertised on outage");
      ok((await discoverySurface("/sitemap-static.xml", agent)).status === 200, "static sitemap survives outage");
      const child = await discoverySurface(locations(index.body)[1].pathname + locations(index.body)[1].search, agent);
      ok(child.status === 503 && !child.body.includes(path), "failed community sitemap is explicit");
      const staticAI = await discoverySurface("/llms-full.txt", agent);
      ok(staticAI.status === 200 && staticAI.body.includes("Olympiad archive") && staticAI.body.includes("temporarily unavailable") &&
        !staticAI.body.includes(path), "official AI discovery survives outage");
      ok((await discoverySurface("/llms-community.txt", agent)).status === 503, "community AI failure is explicit");
      const html = await discoverySurface("/problems/topics/mechanics", agent);
      ok(html.status === 200 && !html.body.includes(`href="${path}"`), "official topic survives outage without a stale link");
    }
  } finally {
    await admin.query("ALTER TABLE fixture_restriction RENAME TO community_restriction");
  }
}

const officialDocuments = ["/dashboard/problems/arena-cat-on-a-plank", "/dashboard/problems/ipho-2025-t2"];

async function officialPrerenderEvidence() {
  const manifest = JSON.parse(await readFile(".next/prerender-manifest.json", "utf8"));
  const official = allProblemPages().filter(page => page.kind !== "practice");
  assert.ok(official.length > 190);
  for (const page of official) assert.equal(manifest.routes[page.path]?.initialRevalidateSeconds, false, page.path);
  for (const path of ["/problems", "/problems/topics/mechanics"]) assert.ok(!manifest.routes[path], path);
  const calls = async () => (await admin.query(`SELECT coalesce(sum(calls),0)::int AS calls FROM pg_stat_statements
    WHERE userid=(SELECT oid FROM pg_roles WHERE rolname=$1)`, [login])).rows[0].calls;
  const before = await calls();
  const healthy = await Promise.all(officialDocuments.map(path => discoverySurface(path)));
  for (const doc of healthy) {
    assert.equal(doc.status, 200);
    assert.ok(!doc.body.includes('href="/dashboard/authored/'));
  }
  assert.equal(await calls(), before, "official document requests execute zero SQL on the discovery role");
  const disconnected = new URL(runtimeUrl);
  disconnected.port = "1";
  await start(true, disconnected.href);
  try {
    const root = await discoverySurface("/sitemap.xml");
    assert.equal(root.status, 200);
    assert.deepEqual(locations(root.body).map(url => url.pathname), ["/sitemap-static.xml", "/sitemap-community.xml"]);
    assert.ok(root.cache.includes("no-store"));
    assert.equal((await discoverySurface("/sitemap-static.xml")).status, 200);
    const retry = locations(root.body)[1];
    assert.equal((await discoverySurface(retry.pathname + retry.search)).status, 503);
    for (const [i, path] of officialDocuments.entries()) {
      const doc = await discoverySurface(path);
      assert.equal(doc.status, 200);
      assert.equal(doc.body, healthy[i].body);
    }
  } finally {
    await start(true);
  }
  screeningEvidence.push({ scenario: "official prerender and complete disconnect", prerendered: official.length,
    officialRequests: healthy.length, discoveryCalls: 0, disconnectedRoot: 200, disconnectedStaticChild: 200,
    disconnectedCommunityChild: 503 });
}

async function sitemapRangeLifecycle() {
  const boundary = fixtureId(40255);
  const right = fixtureId(40257);
  const inserted = fixtureId(40256);
  await admin.query(`INSERT INTO authored_problem(id,slug,owner_id)
    SELECT format('00000000-0000-4000-8000-%s',lpad(to_hex(n),12,'0'))::uuid, 'closeout-draft-'||n,$1
    FROM generate_series(40000,40254) n`, [owner]);
  await seed(boundary, document("Boundary roller", "A roller moves on a track."));
  await seed(right, document("Boundary spring", "A spring lifts a block."));
  const root = await discoverySurface("/sitemap.xml");
  assert.equal((await discoverySurface("/sitemap.xml")).body, root.body);
  const [, leftShard, rightShard] = locations(root.body);
  assert.equal(leftShard.searchParams.get("through"), rightShard.searchParams.get("after"));
  assert.equal(openDiscoveryCursor(secret, leftShard.searchParams.get("through")!), boundary);
  assert.equal(openDiscoveryCursor(secret, leftShard.searchParams.get("after")!), "00000000-0000-0000-0000-000000000000",
    "the first shard carries a sealed lower bound below every UUID, never the bare URL");
  assert.equal(rightShard.searchParams.has("through"), false);
  const shard = (url: URL) => discoverySurface(url.pathname + url.search);
  const readBoth = async () => Promise.all([leftShard, rightShard].map(async url => {
    const result = await shard(url);
    assert.equal(result.status, 200);
    return locations(result.body).map(loc => loc.pathname.split("/").at(-1));
  }));
  const [leftBefore, rightBefore] = await readBoth();
  assert.ok(leftBefore.includes(boundary) && rightBefore.includes(right));
  assert.deepEqual(leftBefore.filter(id => rightBefore.includes(id)), []);
  await seed(inserted, document("Boundary insertion", "Two masses pull a string."));
  await admin.query("UPDATE authored_problem SET state='archived' WHERE id=$1", [boundary]);
  const [leftAfter, rightAfter] = await readBoth();
  assert.ok(!leftAfter.includes(boundary) && !rightAfter.includes(boundary));
  assert.ok(!leftAfter.includes(inserted) && rightAfter.includes(inserted));
  assert.deepEqual(leftAfter.filter(id => rightAfter.includes(id)), []);
  await start(true, runtimeUrl.href, randomBytes(32).toString("hex"));
  try {
    assert.equal((await shard(leftShard)).status, 400);
    const replacement = locations((await discoverySurface("/sitemap.xml")).body)[1];
    assert.notEqual(replacement.href, leftShard.href);
    assert.equal((await shard(replacement)).status, 200);
  } finally {
    await start(true);
  }
  await admin.query("UPDATE authored_problem SET state='archived' WHERE id=ANY($1::uuid[])", [[right, inserted]]);
  await admin.query("DELETE FROM authored_problem WHERE slug LIKE 'closeout-draft-%'");
  screeningEvidence.push({ scenario: "stable adjacent ranges, insertion, withdrawal and rotation", stableIndex: true, oldToken: 400, replacement: 200 });
}

async function sitemapCapacityAndTimeout() {
  await admin.query(`INSERT INTO authored_problem(id,slug,owner_id)
    SELECT gen_random_uuid(), 'closeout-cap-'||n,$1 FROM generate_series(1,65536) n`, [owner]);
  try {
    const index = await discoverySurface("/sitemap.xml");
    assert.equal(index.status, 200);
    assert.deepEqual(locations(index.body).map(url => url.pathname), ["/sitemap-static.xml", "/sitemap-community.xml"]);
    assert.equal((await discoverySurface("/sitemap-static.xml")).status, 200);
    assert.ok(index.cache.includes("no-store"), "an index over the shard cap is not shared");
    const shard = await discoverySurface(locations(index.body)[1].pathname + locations(index.body)[1].search);
    assert.equal(shard.status, 503);
    assert.ok(!shard.body.includes("<urlset"));
  } finally {
    await admin.query("DELETE FROM authored_problem WHERE slug LIKE 'closeout-cap-%'");
  }
  const lockedShard = await firstShard();
  const blocker = await admin.connect();
  try {
    await blocker.query("BEGIN; LOCK TABLE authored_problem IN ACCESS EXCLUSIVE MODE");
    const started = performance.now();
    const pending = discoverySurface(lockedShard);
    const active = async () => (await admin.query(`SELECT EXISTS (SELECT FROM pg_stat_activity
      WHERE usename=$1 AND state='active' AND wait_event_type='Lock' AND query LIKE '%WITH readiness AS MATERIALIZED%') AS active`, [login])).rows[0].active;
    let observed = false;
    for (let attempt = 0; attempt < 40 && !observed; attempt++) {
      observed = await active();
      if (!observed) await pause(50);
    }
    const result = await pending;
    const httpMs = performance.now() - started;
    assert.ok(observed, "the app query was blocked on a real PostgreSQL lock");
    assert.equal(result.status, 503);
    assert.ok(httpMs < 8000);
    while (await active()) {
      assert.ok(performance.now() - started < 13000, "PostgreSQL statement deadline must end the still-blocked statement");
      await pause(100);
    }
    screeningEvidence.push({ scenario: "sitemap capacity and deployed query timeout under lock",
      syntheticDrafts: 65536, overflow: 503, httpMs, backendStoppedMs: performance.now() - started });
  } finally {
    await blocker.query("ROLLBACK").finally(() => blocker.release());
  }
}

async function crossBoundaryRepresentative() {
  await archive();
  const first = fixtureId(20);
  const second = fixtureId(50);
  const doc = document("Shared statement", targetText);
  await seed(first, { ...doc, topicTags: ["Mechanics"] });
  await seed(second, { ...doc, topicTags: ["Electromagnetism"] });
  await admin.query(`INSERT INTO authored_problem(id,slug,owner_id)
    SELECT format('00000000-0000-4000-8000-%s',lpad(to_hex(n),12,'0'))::uuid, 'empty-'||n,$1
    FROM generate_series(21,49) n`, [owner]);
  const earlier = await readCommunityPage(runtime, { after: first, through: second });
  assert.equal(earlier.kind, "page");
  assert.equal(earlier.entries.length, 0);
  assert.equal(earlier.next, fixtureId(44));
  const later = await readCommunityPage(runtime, { after: earlier.next, through: second });
  assert.equal(later.kind, "page");
  assert.equal(later.entries.length, 0);
  assert.equal(later.next, null);
  const topic = await discoverySurface("/problems/topics/electromagnetism");
  ok(topic.status === 200 && !topic.body.includes(`href="/dashboard/authored/${second}"`), "topic filter cannot promote a duplicate outside the representative's topic");
  await admin.query("UPDATE authored_problem SET state='archived' WHERE id=$1", [first]);
  const withdrawn = await readCommunityPage(runtime, { after: earlier.next, through: second });
  assert.equal(withdrawn.kind, "page");
  assert.deepEqual(withdrawn.entries.map(entry => entry.id), [second]);
  const after = sealDiscoveryCursor(secret, earlier.next);
  const through = sealDiscoveryCursor(secret, second);
  assert.equal(after, sealDiscoveryCursor(secret, earlier.next));
  assert.ok(!after.includes(earlier.next));
  assert.equal(openDiscoveryCursor(secret, after), earlier.next);
  const forged = `${after.slice(0, 8)}${after[8] === "A" ? "B" : "A"}${after.slice(9)}`;
  assert.equal((await discoverySurface(`/sitemap-community.xml?after=${forged}`)).status, 400);
  const shard = await discoverySurface(`/sitemap-community.xml?after=${after}&through=${through}`);
  assert.deepEqual(locations(shard.body).map(url => url.pathname), [`/dashboard/authored/${second}`]);
}

async function screeningRegression() {
  await archive();
  const title = "Screening target";
  const doc = document(title, targetText);
  await seed(focalId, doc);
  for (const [n, purpose] of [[1, "statement-image"], [2, "statement-image"], [3, "solution-pdf"]] as const) {
    const media = document(title, targetText);
    const mediaId = randomUUID();
    media.attachments.push({ id: mediaId, purpose });
    if (purpose === "statement-image") media.context.push({ id: randomUUID(), kind: "image", mediaId, alt: "Distinct diagram", caption: "" });
    await seed(fixtureId(n), media);
    const response = await get(fixtureId(n));
    checkPublic(response, title, targetText, true, fixtureId(n));
    if (purpose === "solution-pdf") ok(!response.body.includes(mediaId), "private PDF does not escape public serialization");
  }
  checkPublic(await get(focalId), title, targetText, true, focalId);

  const invalid = fixtureId(4);
  await seed(invalid, { ...doc, methodTags: false } as unknown as AuthoredDocument);
  checkEmpty(await get(invalid), 500);
  const unsupported = fixtureId(5);
  await seed(unsupported, doc);
  await admin.query("ALTER TABLE authored_revision DROP CONSTRAINT authored_revision_version_check");
  try {
    await admin.query(`ALTER TABLE authored_revision DISABLE TRIGGER authored_revision_immutable;
      UPDATE authored_revision SET schema_version=2 WHERE problem_id='${unsupported}';
      ALTER TABLE authored_revision ENABLE TRIGGER authored_revision_immutable`);
    checkEmpty(await get(unsupported), 500);
    await admin.query("UPDATE authored_problem SET state='archived' WHERE id=$1", [unsupported]);
    await bulk(doc, 1, 1, unsupported);
    await admin.query(`ALTER TABLE authored_revision DISABLE TRIGGER authored_revision_immutable;
      UPDATE authored_revision SET schema_version=2 WHERE problem_id='${unsupported}';
      ALTER TABLE authored_revision ENABLE TRIGGER authored_revision_immutable`);
    checkPublic(await get(focalId), title, targetText, true, focalId);
  } finally {
    await admin.query(`ALTER TABLE authored_revision DISABLE TRIGGER authored_revision_immutable;
      UPDATE authored_revision SET schema_version=1 WHERE problem_id='${unsupported}';
      ALTER TABLE authored_revision ENABLE TRIGGER authored_revision_immutable;
      ALTER TABLE authored_revision ADD CONSTRAINT authored_revision_version_check CHECK(number>0 AND schema_version=1)`);
  }
  const poorRights = fixtureId(6);
  await seed(poorRights, { ...doc, provenance: { kind: "authorized", source: "https:/broken", rightsDeclaration: "Declared." } });
  checkPublic(await get(focalId), title, targetText, true, focalId);

  const representative = fixtureId(7);
  await seed(representative, doc);
  checkPublic(await get(focalId), title, targetText, false, focalId);
  await admin.query("INSERT INTO community_restriction(kind,target_id,problem_id,restricted,version) VALUES('problem',$1::uuid::text,$1::uuid,true,1)", [representative]);
  checkPublic(await get(focalId), title, targetText, true, focalId);
  await admin.query("DELETE FROM community_restriction WHERE problem_id=$1", [representative]);
  await admin.query("UPDATE authored_problem SET owner_id=$2 WHERE id=$1", [representative, reader]);
  await admin.query("INSERT INTO community_restriction(kind,target_id,user_id,restricted,version) VALUES('user',$1,$1,true,1)", [reader]);
  checkPublic(await get(focalId), title, targetText, true, focalId);
  await admin.query("DELETE FROM community_restriction WHERE user_id=$1", [reader]);
  await admin.query("UPDATE authored_problem SET owner_id=$2 WHERE id=$1", [representative, deleted]);
  checkPublic(await get(focalId), title, targetText, true, focalId);
  await admin.query("UPDATE authored_problem SET owner_id=$2 WHERE id=$1", [representative, owner]);
  await admin.query("UPDATE authored_problem SET state='archived' WHERE id=$1", [representative]);
  checkPublic(await get(focalId), title, targetText, true, focalId);
  await admin.query("UPDATE authored_problem SET state='published' WHERE id=$1", [representative]);
  checkPublic(await get(focalId), title, targetText, false, focalId);

  // Start the scale runs with the target and thousands of same-digest historical revisions.
  await archive();
  await admin.query("UPDATE authored_problem SET state='published' WHERE id=$1", [focalId]);
  const history = fixtureId(8);
  await seed(history, { ...doc, title: "Newer statement" });
  await bulk(doc, 1, 3000, history);
  const filler = document("Unrelated collection", "A synthetic charge travels through a capacitor.");
  await bulk(filler, 20001, 21000, undefined, true);
  for (const [from, to] of [[1, 98], [99, 998], [999, 9998]]) {
    await bulk(filler, from, to);
    await admin.query("ANALYZE authored_problem; ANALYZE authored_revision");
    await explain(focalId, `${to + 2} current, 3000 historical matches, one distinct historical problem`, true);
    await explainCommunity(`bulk page at ${to + 2} current`);
  }
  const boundaries = await readCommunityBoundaries(runtime);
  assert.ok(boundaries && boundaries.length > 1);
  const index = locations((await discoverySurface("/sitemap.xml")).body);
  assert.equal(index.length, boundaries.length + 2);
  for (const [i, boundary] of boundaries.entries()) {
    const token = index[i + 1].searchParams.get("through");
    assert.ok(token && !index[i + 1].href.includes(boundary));
    assert.equal(openDiscoveryCursor(secret, token), boundary);
  }
  const range = index[2];
  const shard = await discoverySurface(range.pathname + range.search);
  const urls = locations(shard.body);
  assert.equal(shard.status, 200);
  assert.ok(urls.length <= 256 && new Set(urls.map(url => url.href)).size === urls.length);
  checkPublic(await get(focalId), title, targetText, true, focalId);
  await explain(history, "requested problem with 3000 historical revisions", true);
  const noMatch = fixtureId(9);
  await seed(noMatch, document("Digest miss", "A loose wire bends under gravity."));
  await admin.query("ANALYZE authored_revision");
  await explain(noMatch, "digest miss", true);
  await admin.query("UPDATE authored_problem SET state='published' WHERE id=$1", [representative]);
  await explain(focalId, "one live exact predecessor", false);

  for (let i = 100; i < 165; i++) await seed(fixtureId(i), doc);
  await admin.query("ANALYZE authored_problem; ANALYZE authored_revision");
  await explain(focalId, "large digest group", false);
  checkPublic(await get(focalId), title, targetText, false, focalId);
  checkPublic(await get(representative), title, targetText, true, representative);
}

async function screeningByteBudget() {
  const title = "Byte budget fixture";
  const target = fixtureId(299);
  const doc = document(title, targetText);
  const padding = Array.from({ length: 4 }, () => text(""));
  doc.context.push(...padding);
  const { rows: [{ size }] } = await admin.query("SELECT octet_length(($1::jsonb)::text) AS size", [doc]);
  let remaining = 32768 - size;
  for (const [i, block] of padding.entries()) {
    const amount = Math.min(remaining, 11000);
    block.spans[0].text = String(i).repeat(amount);
    remaining -= amount;
  }
  assert.equal(remaining, 0);
  await seed(target, doc);
  const ineligible = { ...doc, provenance: { ...doc.provenance, rightsDeclaration: " ".repeat(doc.provenance.rightsDeclaration.length) } };
  for (let i = 200; i < 215; i++) await seed(fixtureId(i), ineligible);
  const { rows: [{ bytes }] } = await admin.query(`SELECT sum(octet_length(content::text))::int AS bytes
    FROM authored_revision WHERE problem_id=ANY($1::uuid[])`,
    [[target, ...Array.from({ length: 15 }, (_, i) => fixtureId(200 + i))]]);
  assert.equal(bytes, 524288);
  checkPublic(await get(target), title, targetText, true, target);
  await seed(fixtureId(215), ineligible);
  checkPublic(await get(target), title, targetText, false, target);
  const oversized = fixtureId(300);
  doc.provenance.rightsDeclaration += ".";
  await seed(oversized, doc);
  checkPublic(await get(oversized), title, targetText, false, oversized);
  const sentinel = fixtureId(301);
  await seed(sentinel, document("After the byte limit", "A roller moves along a curved track."));
  const client = await runtime.connect();
  const started = performance.now();
  let roundTrips = 0;
  let peakReturnedBytes = 0;
  try {
    // Exercise the production query deadline for this deliberately dense byte fixture.
    await client.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'");
    const query = async (statement: QueryConfig) => {
      roundTrips++;
      const result = await client.query(statement);
      peakReturnedBytes = Math.max(peakReturnedBytes, Buffer.byteLength(JSON.stringify(result.rows)));
      return result;
    };
    let after = fixtureId(199);
    let found = false;
    for (let i = 0; i < 18; i++) {
      const page = await readCommunityPage({ query: query as typeof runtime.query }, { after, through: sentinel });
      assert.equal(page.kind, "page");
      if (i === 0) assert.ok(page.next && page.inspected < 19, "byte truncation yields a continuation before the end");
      found ||= page.entries.some(entry => entry.id === sentinel);
      if (!page.next) break;
      assert.ok(page.next > after);
      after = page.next;
    }
    ok(found && peakReturnedBytes <= 1024 * 1024, "the byte-bounded traversal reached the unprocessed eligible URL");
  } finally {
    await client.query("ROLLBACK").finally(() => client.release());
  }
  screeningEvidence.push({ scenario: "byte-bounded traversal", roundTrips, peakReturnedBytes, elapsedMs: performance.now() - started });
}

async function indexLockRebuild() {
  const builder = await admin.connect();
  const writer = await admin.connect();
  try {
    await admin.query(await migrationDown());
    await builder.query("BEGIN");
    const started = performance.now();
    await builder.query(await migrationUp());
    const buildMs = performance.now() - started;
    // The ordinary build's SHARE lock remains held until commit.
    const { rows: [lock] } = await builder.query(`SELECT EXISTS (
      SELECT FROM pg_locks WHERE pid=pg_backend_pid() AND relation='public.authored_revision'::regclass
        AND mode='ShareLock' AND granted) AS held`);
    ok(lock.held, "build holds a SHARE lock on sealed revisions");
    await writer.query("SET lock_timeout='150ms'");
    await writer.query("BEGIN");
    await assert.rejects(writer.query("LOCK TABLE authored_revision IN ROW EXCLUSIVE MODE"), { code: "55P03" });
    await writer.query("ROLLBACK");
    await builder.query("COMMIT");
    screeningEvidence.push({ scenario: "transactional backfill across scale fixture", buildMs, transactionWindowMs: performance.now() - started,
      revisionCount: Number((await admin.query("SELECT count(*) AS total FROM authored_revision")).rows[0].total),
      concurrentWriterLockTimeoutMs: 150 });
  } finally {
    await writer.query("ROLLBACK; RESET lock_timeout").finally(() => writer.release());
    await builder.query("ROLLBACK").finally(() => builder.release());
  }
}

async function forcedDigestCollision() {
  const target = fixtureId(10);
  const other = fixtureId(9);
  const doc = document("Collision target", "A pulley accelerates a suspended block.");
  await seed(target, doc);
  await admin.query("UPDATE authored_problem SET state='archived' WHERE id < $1 AND id <> $2", [target, other]);
  await admin.query(`DROP INDEX ${indexName};
    CREATE FUNCTION public.synthetic_digest(bytea) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT AS 'SELECT decode(''ab'',''hex'')';
    CREATE INDEX ${indexName} ON authored_revision
      (public.synthetic_digest(public.authored_statement_v1(content,schema_version)), problem_id,id)
      WHERE public.authored_statement_v1(content,schema_version) IS NOT NULL`);
  try {
    const colliding = async (query: QueryConfig) => runtime.query({ ...query,
      text: query.text.replaceAll("pg_catalog.sha256(", "public.synthetic_digest(") });
    const result = await readAuthoredDiscovery({ query: colliding as typeof runtime.query }, target);
    ok(result.kind === "public" && !!result.seo, "different canonical bytes cannot suppress with a forced digest match");
    const page = await readCommunityPage({ query: colliding as typeof runtime.query }, { after: other, through: target });
    assert.equal(page.kind, "page");
    assert.deepEqual(page.entries.map(entry => entry.id), [target]);
  } finally {
    await admin.query(`DROP INDEX ${indexName}; DROP FUNCTION public.synthetic_digest(bytea)`);
    const index = (await migrationUp()).split("CREATE INDEX")[1];
    await admin.query("CREATE INDEX" + index);
  }
}

async function setupFixture() {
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
}

async function qualifyCardMedia() {
  const title = "Rail motion fixture";
  const statement = "A cart moves along a straight rail under a constant force.";
  const alt = "Synthetic card-only picture";
  const filename = "synthetic-card-original.jpg";
  const exif = "SYNTHETIC_CAMERA_OWNER";
  const content = document(title, statement);
  const draft = await create(content, "draft");
  const { id } = draft;
  currentId = id;
  const inMemory = memoryAuthorStorage();
  const { storage, objects } = inMemory;
  const media = createAuthorMediaApi({ pool: admin, storage, user: async () => ({ id: owner, emailVerified: true }), origin: () => true });
  const photo = await sharp({ create: { width: 32, height: 24, channels: 3, background: "#445577" } })
    .jpeg().withExif({ IFD0: { Copyright: exif } }).toBuffer();
  ok(photo.includes(Buffer.from(exif)), "the uploaded fixture contains camera metadata");
  const form = new FormData();
  form.set("purpose", "statement-image");
  form.set("file", new Blob([new Uint8Array(photo)], { type: "image/jpeg" }), filename);
  const response = await media("upload", new Request("https://fixture.test/media", { method: "POST", body: form }), id);
  assert.equal(response.status, 201, await response.clone().text());
  const { id: mediaId } = await response.json();
  const path = `/dashboard/authored/${id}`;
  const markers = [alt, mediaId, filename, exif, ...objects.keys(), ...privateValues];

  await admin.query(`GRANT SELECT ON author_revision_media, author_media TO ${login}`);
  await admin.query(await migrationUp());
  await start(true);
  const before = await get(id);
  ok(before.status === 404 && !before.body.includes(title), "the uploaded draft is unpublished");
  const cardContent: AuthoredDocument = { ...content, cardImage: { mediaId, alt }, attachments: [{ id: mediaId, purpose: "statement-image" }] };
  const updated = await author("update", { version: draft.version, content: cardContent,
    privateParts: privateParts(content, hidden),
  }, 200, id);
  process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = "false";
  const published = await author("publish", { version: updated.version }, 200, id);
  const revision = published.revision.id;
  assert.deepEqual((await admin.query("SELECT media_id,purpose FROM author_revision_media WHERE revision_id=$1", [revision])).rows,
    [{ media_id: mediaId, purpose: "statement-image" }]);
  const pub = await (await fetch(`${origin}/api/authored-problems/${id}`)).json();
  assert.deepEqual(pub.content.cardImage, { mediaId, alt }, "preserves the public revision contract");
  const card = createCardImageApi({ pool: runtime, storage });
  const library = createAuthoredLibraryApi(runtime);
  const guestMedia = createAuthorMediaApi({ pool: runtime, storage, user: async () => null, origin: () => true });
  const originalUrl = (selectedRevision?: string) => new URL(authorMediaPath(id, mediaId, selectedRevision), origin);
  const originalImage = (selectedRevision?: string) => guestMedia("read", new Request(originalUrl(selectedRevision)), id, mediaId);
  const listing = async () => (await (await library(new Request("https://fixture.test/library"))).json()).problems
    .find((problem: { problemId: string }) => problem.problemId === id);
  const image = await card(id, revision);
  const webp = Buffer.from(await image.arrayBuffer());
  ok(image.status === 200 && image.headers.get("content-type") === "image/webp", "the current sealed picture serves through the thumbnail");
  ok(image.headers.get("cache-control") === "private, no-store", "the thumbnail is uncacheable");
  ok(!(await sharp(webp).metadata()).exif && !webp.includes(Buffer.from(exif)), "the thumbnail strips original metadata");
  const readsBeforeDenial = inMemory.reads;
  const denied = await originalImage(revision);
  ok(denied.status === 404 && inMemory.reads === readsBeforeDenial, "card-only media is rejected before storage");
  const owned = await media("read", new Request(originalUrl()), id, mediaId);
  ok(owned.status === 200 && owned.headers.get("cache-control") === "private, no-store", "the author can read the original");
  assert.deepEqual(Buffer.from(await owned.arrayBuffer()), photo);
  const mediaObservations = [];
  for (const agent of bots) {
    for (const [method, selectedRevision] of [["GET", undefined], ["GET", revision], ["HEAD", revision]] as const) {
      const response = await fetch(originalUrl(selectedRevision), { method, headers: { "user-agent": agent } });
      const cache = response.headers.get("cache-control");
      ok(response.status === 404 && cache === "private, no-store" && !response.headers.has("content-disposition"),
        "the built media route denies the original without file headers");
      if (method === "GET") assert.deepEqual(await response.json(), { error: "File not found." });
      mediaObservations.push({ method, explicitRevision: Boolean(selectedRevision), status: response.status, cache,
        agent: agent === bots[0] ? "browser" : "crawler" });
    }
  }
  const libraryProblem = await listing();
  ok(libraryProblem?.image?.alt === alt, "the card keeps its approved description");
  ok(![mediaId, filename, ...objects.keys(), ...privateValues].some(value => JSON.stringify(libraryProblem).includes(value)),
    "the regular library exposes only the approved thumbnail projection");

  for (const agent of bots) {
    const reader = await get(id, agent);
    checkPublic(reader, title, statement, true, id);
    ok(!markers.some(value => visible(reader.body).includes(value)), "the picture, alt and private fields stay out of visible reader content");
    ok(!reader.body.match(/<img\b[^>]*>/g)?.some(tag => tag.includes(mediaId)), "the reader never renders the card-only image");
    const discoveryMetadata = [reader.body.split("</head>")[0],
      reader.body.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1] ?? ""];
    ok(!markers.some(value => discoveryMetadata.some(fragment => fragment.includes(value))),
      "discovery metadata contains no card-only or private fields");
    for (const surface of [await firstShard(), "/llms-community.txt", "/problems/topics/mechanics"]) {
      const { status, body } = await discoverySurface(surface, agent);
      const projection = surface.startsWith("/problems/") ? body.match(/<section[^>]*aria-labelledby="community-problems-heading"[\s\S]*?<\/section>/)?.[0] ?? "" : body;
      ok(status === 200 && projection.includes(path), `the eligible publication appears on ${surface}`);
      ok(!markers.some(value => projection.includes(value)), `discovery projection has no card-only or private fields on ${surface}`);
    }
    const flight = await get(id, agent, undefined, true);
    ok(flight.status === 200 && flight.body.includes(statement), "the Flight reader uses the current published statement");
    ok(![filename, exif, ...objects.keys()].some(value => flight.body.includes(value)), "Flight has no original media details");
  }

  await admin.query("INSERT INTO community_restriction(kind,target_id,user_id,restricted,version) VALUES('user',$1,$1,true,1)", [owner]);
  checkPublic(await get(id), title, statement, false, id);
  ok((await card(id, revision)).status === 404 && !(await listing())?.image, "author restriction hides the thumbnail");
  ok(!(await discoverySurface("/llms-community.txt")).body.includes(path), "author restriction removes discovery");
  ok((await originalImage()).status === 404, "author restriction cannot make the card original readable");
  await admin.query("DELETE FROM community_restriction WHERE kind='user'");

  const unpublished = await author("unpublish", { version: published.version }, 200, id);
  const withdrawn = await get(id);
  ok(withdrawn.status === 404 && !withdrawn.body.includes(title) && !withdrawn.body.includes(alt), "withdrawal removes the reader and its metadata");
  ok((await card(id, revision)).status === 404, "a withdrawn revision has no thumbnail");
  ok((await originalImage()).status === 404, "withdrawal also hides the original from a guest");
  ok(!(await discoverySurface(await firstShard())).body.includes(path), "withdrawal removes the sitemap entry");
  await bareCommunityRunsNoSql(false);
  for (const agent of bots) {
    const flight = await get(id, agent, undefined, true);
    ok(![title, statement, mediaId, alt].some(value => flight.body.includes(value)), "withdrawn content is absent from Flight");
  }
  const shared: AuthoredDocument = { ...cardContent,
    context: [...content.context, { id: randomUUID(), kind: "image", mediaId, alt: "Original statement diagram", caption: "" }],
  };
  const revised = await author("update", { version: unpublished.version, content: shared, privateParts: privateParts(shared, hidden) }, 200, id);
  const republished = await author("publish", { version: revised.version }, 200, id);
  const sharedOriginal = await originalImage(republished.revision.id);
  ok(sharedOriginal.status === 200 && sharedOriginal.headers.get("cache-control") === "private, no-store", "a shared statement image retains its original");
  assert.deepEqual(Buffer.from(await sharedOriginal.arrayBuffer()), photo);
  ok((await originalImage(revision)).status === 404, "an older card-only revision cannot borrow the current statement reference");
  console.log(`authored-discovery.live --card-media: ${checks} checks passed on local PostgreSQL and the built reader.`);
  console.log(JSON.stringify({ readerObservations: observations, discoveryObservations: surfaceEvidence, mediaObservations }, null, 2));
}

async function qualifyDiscovery() {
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
  const duplicate = await create(document(titleA, textA));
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
  for (const route of ["/sitemap.xml", "/llms.txt", "/llms-full.txt", "/problems", "/problems/topics/mechanics"]) {
    const surface = await discoverySurface(route);
    ok(surface.status === 200 && !surface.body.includes("/dashboard/authored/") && !surface.body.includes("temporarily unavailable"),
      "OFF surfaces work with discovery schema absent");
  }
  assert.equal(await count(), 0, "OFF surfaces executed no authored discovery SQL");
  await start(true);
  await bareCommunityRunsNoSql(true);
  assert.equal((await discoverySurface(await firstShard())).status, 503);
  async function failuresWithCalls(label: string, action: () => Promise<void>) {
    const { rows: [prior] } = await admin.query(`SELECT coalesce(sum(calls),0)::int AS calls FROM pg_stat_statements
      WHERE userid=(SELECT oid FROM pg_roles WHERE rolname=$1) AND query LIKE '%SELECT * FROM target%'`, [login]);
    await action();
    const { rows: [after] } = await admin.query(`SELECT coalesce(sum(calls),0)::int AS calls FROM pg_stat_statements
      WHERE userid=(SELECT oid FROM pg_roles WHERE rolname=$1) AND query LIKE '%SELECT * FROM target%'`, [login]);
    assert.equal(after.calls - prior.calls, 1);
    screeningEvidence.push({ scenario: label, attempts: 2, completedPublicationOnlyStatements: 1 });
  }
  await failuresWithCalls("migration absent, fresh fallback", async () =>
    checkPublic(await get(current.id), titleA, textA, false, current.id));
  await admin.query(await migrationUp());

  await officialPrerenderEvidence();
  await discoverySurfaces(orderedDuplicates[0], orderedDuplicates[1]);
  await sitemapRangeLifecycle();
  await sitemapCapacityAndTimeout();
  const browser = await chromiumDocuments();
  if (browser) {
    await browser.noJavaScriptLinks(orderedDuplicates[0]);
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
  checkPublic(await get(duplicate.id), titleA, textA, duplicate.id === orderedDuplicates[0], duplicate.id);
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
  // A new revision exercises the real application publisher after installation.
  const afterInstall = await create(document(titleA, textA));
  checkPublic(await get(afterInstall.id), titleA, textA, afterInstall.id < orderedDuplicates[0], afterInstall.id);
  await author("unpublish", { version: afterInstall.version }, 200, afterInstall.id);
  const solutionProblem = await create(document("Circular motion fixture", "A bead moves on a circular track."), "public");
  const withSolution = await get(solutionProblem.id);
  checkPublic(withSolution, "Circular motion fixture", "A bead moves on a circular track.", true, solutionProblem.id);
  ok(withSolution.body.includes(publishedSolution), "authorized worked solution still loads");
  ok(!withSolution.body.match(/<script type="application\/ld\+json">[^<]*SYNTHETIC_PERMITTED/), "worked solution absent from graph");
  await admin.query(`REVOKE SELECT ON authored_revision_private_part,author_media,author_revision_media FROM ${login};
    REVOKE UPDATE(id) ON authored_problem FROM ${login};`);

  await admin.query(`REVOKE SELECT (kind, restricted, problem_id, user_id) ON community_restriction FROM ${login}`);
  const requiredCalls: QueryConfig[] = [];
  const failingRequired = async (query: QueryConfig) => {
    requiredCalls.push(query);
    return runtime.query(query);
  };
  assert.deepEqual(await readAuthoredDiscovery({ query: failingRequired as typeof runtime.query }, current.id), { kind: "unavailable" });
  assert.equal(requiredCalls.length, 2);
  screeningEvidence.push({ scenario: "required moderation privilege absent", attempts: 2, completedPublicationOnlyStatements: 0 });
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
  await admin.query(`REVOKE EXECUTE ON FUNCTION public.authored_statement_v1(jsonb,integer) FROM PUBLIC`);
  assert.equal((await discoverySurface(await firstShard())).status, 503);
  await failuresWithCalls("function privilege absent, fresh fallback", async () =>
    checkPublic(await get(current.id), titleA, textA, false, current.id));
  await admin.query("GRANT EXECUTE ON FUNCTION public.authored_statement_v1(jsonb,integer) TO PUBLIC");
  await admin.query(`ALTER INDEX ${indexName} RENAME TO fixture_statement_index`);
  assert.equal((await discoverySurface(await firstShard())).status, 503);
  const beforeMissingIndex = await count();
  checkPublic(await get(current.id), titleA, textA, false, current.id);
  ok(await count() - beforeMissingIndex === 1, "missing index degrades in one statement");
  await admin.query(`ALTER INDEX fixture_statement_index RENAME TO ${indexName}`);

  const fallbackCalls: string[] = [];
  const fallback = async (query: QueryConfig) => {
    fallbackCalls.push(query.text);
    if (fallbackCalls.length === 1) throw new Error("synthetic optional lookup failure");
    return runtime.query(query);
  };
  const fallbackResult = await readAuthoredDiscovery({ query: fallback as typeof runtime.query }, current.id);
  ok(fallbackResult.kind === "public" && fallbackResult.seo === null && fallbackCalls.length === 2 &&
    !fallbackCalls[1].includes("authored_statement_v1"), "optional error reads current publication exactly once");
  await crossBoundaryRepresentative();
  await screeningRegression();
  await indexLockRebuild();
  await admin.query("ANALYZE authored_revision");
  await explain(focalId, "large digest group after rebuilding v1", false);
  await forcedDigestCollision();
  const unresolved = await readCommunityPage(runtime, { after: "efffffff-ffff-4fff-8fff-ffffffffffff" });
  assert.equal(unresolved.kind, "page");
  assert.ok(unresolved.unresolved >= 1);
  await screeningByteBudget();
  if (process.env.AUTHORED_DISCOVERY_EVIDENCE === "true") {
    console.log(JSON.stringify({ documents: observations, chromium: browserEvidence, screening: screeningEvidence, surfaces: surfaceEvidence }, null, 2));
  }
  console.log(`authored-discovery.live: ${checks} checks passed. Real restricted LOGIN, 1 query per eligible document, 8 parallel requests / 8 statements, 0 disabled discovery queries. Browser and Googlebot document 200/404/500, private/no-store.`);
}

try {
  await setupFixture();
  if (process.argv.includes("--card-media")) await qualifyCardMedia();
  else await qualifyDiscovery();
} finally {
  await closeBrowser?.();
  await stop();
  await runtime.end();
  await admin.end();
}
