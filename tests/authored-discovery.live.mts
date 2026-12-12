// Run the production-mode build against a new loopback PostgreSQL with pg_stat_statements preloaded.
// AUTHORING_TEST_DATABASE_URL must name the disposable authoring test database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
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
async function count() {
  const { rows } = await admin.query<{ count: number }>(`SELECT coalesce(sum(calls), 0)::int AS count
    FROM pg_stat_statements WHERE userid = (SELECT oid FROM pg_roles WHERE rolname = $1)
      AND query LIKE '%candidate_keys AS MATERIALIZED%'`, [login]);
  return rows[0].count;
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
  if (process.env.AUTHORED_DISCOVERY_EVIDENCE === "true") console.log(JSON.stringify(observations, null, 2));
  console.log(`authored-discovery.live: ${checks} checks passed. Real restricted LOGIN, 1 query per eligible document, 8 parallel requests / 8 statements, 0 disabled discovery queries. Browser and Googlebot document 200/404/500, private/no-store.`);
} finally {
  await stop();
  await runtime.end();
  await admin.end();
}
