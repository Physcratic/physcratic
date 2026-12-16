import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

test("forum routes are opt-in and reject Production or unrecognized hosted scopes", async () => {
  assert.ok(existsSync("lib/forums-gate.ts"), "add the server-only forum gate");
  const { forumsEnabled, loadForum } = await import("./forums-gate");
  const preview = { NODE_ENV: "production", VERCEL_ENV: "preview", FORUMS_ENABLED: "true" };
  assert.equal(forumsEnabled(preview), true);
  assert.equal(forumsEnabled({ ...preview, VERCEL_ENV: "production", NODE_ENV: "test" }), false);
  assert.equal(forumsEnabled({ ...preview, VERCEL_TARGET_ENV: "production" }), false);
  assert.equal(forumsEnabled({ ...preview, VERCEL_ENV: "production" }), false);
  assert.equal(forumsEnabled({ ...preview, VERCEL_ENV: undefined }), false);
  assert.equal(forumsEnabled({ ...preview, VERCEL_ENV: "custom" }), false);
  assert.equal(forumsEnabled({ ...preview, FORUMS_ENABLED: "TRUE" }), false);
  assert.equal(forumsEnabled({ NODE_ENV: "development", FORUMS_ENABLED: "true" }), true);
  assert.equal(forumsEnabled({ NODE_ENV: "test", FORUMS_ENABLED: "true" }), true);
  let imports = 0;
  const load = async () => ++imports;
  assert.deepEqual(await loadForum(load, {}), { state: "disabled" });
  assert.deepEqual(await loadForum(load, { ...preview, VERCEL_ENV: "production" }), { state: "disabled" });
  assert.equal(imports, 0);
  assert.deepEqual(await loadForum(load, preview), { state: "ready", data: 1 });
  assert.deepEqual(await loadForum(async () => { throw Error("fixture error"); }, preview), { state: "unavailable" });
});

test("forum fixture projections implement deterministic category and sort, with distinct public attribution", async () => {
  const { forumFeed, forumThread } = await import("./forums-fixtures");
  const { forumFilters } = await import("./forums");
  const feed = forumFeed(forumFilters({}));
  const top = forumFeed(forumFilters({ sort: "top" }));
  assert.notEqual(feed[0].id, top[0].id);
  assert.deepEqual(forumFeed(forumFilters({ sort: "top" })), top);
  assert.deepEqual(forumFilters({ category: ["physics", "general"], sort: "invalid" }), { category: "all", sort: "new" });
  const physics = forumFeed(forumFilters({ category: "physics", sort: "top" }));
  assert.ok(physics.length > 1 && physics.every(post => post.category === "physics"));
  assert.ok(feed.every(post => post.preview.length <= 220));
  assert.ok(feed.some(post => post.attribution.kind === "neutral"));
  assert.ok(feed.some(post => post.attribution.kind === "public" && post.attribution.medals.length > 0));
  assert.equal(forumThread("missing"), null);
  assert.equal(forumThread("held-experiment"), null);
  assert.equal(forumThread("hidden-experiment"), null);
  assert.equal(forumThread("deleted-experiment"), null);
  const thread = forumThread("pendulum-amplitude")!;
  assert.ok(thread);
  const flatten = (replies: typeof thread.replies): typeof thread.replies => replies.flatMap(reply => [reply, ...flatten(reply.replies)]);
  const replies = flatten(thread.replies);
  assert.ok(replies.length <= 16);
  assert.equal(Math.max(...replies.map(reply => reply.depth)), 4);
  assert.ok(replies.some(reply => reply.kind === "deleted" && !("body" in reply) && !("attribution" in reply) && reply.replies.length > 0));
  assert.ok(thread.replyCount > replies.length);
  const publicJson = JSON.stringify([feed, thread]);
  assert.doesNotMatch(publicJson, /accountId|email|evidence|hidden-marker|held-marker|restricted-descendant|deleted-marker|fifth-level/i);
  assert.deepEqual(Object.keys(feed[0]).sort(), ["attribution", "category", "createdAt", "id", "preview", "replyCount", "title", "votes"]);
});

test("forum math treats prose literally and limits expressions and total work", async () => {
  const { renderForumText, forumMathLimits } = await import("./forums-math");
  const math = renderForumText(String.raw`<strong>plain</strong> $$\frac{1}{2}$$`);
  assert.deepEqual(math[0], { kind: "text", value: "<strong>plain</strong> " });
  assert.equal(math[1].kind, "math");
  assert.match(math[1].value, /<math/);
  for (const source of [String.raw`\href{https://example.invalid}{x}`, String.raw`\gdef\x{a}\x`, String.raw`\includegraphics{x}`, String.raw`\frac{1}`, ""]) {
    const [result] = renderForumText(`$$${source}$$`);
    assert.equal(result.kind, "unavailable");
    assert.equal(result.value, source);
  }
  assert.equal(renderForumText("$$x")[0].kind, "unavailable");
  assert.equal(renderForumText(`$$${"x".repeat(forumMathLimits.expression + 1)}$$`)[0].kind, "unavailable");
  const many = Array.from({ length: forumMathLimits.count + 2 }, () => "$$x$$").join("");
  assert.equal(renderForumText(many).filter(part => part.kind === "math").length, forumMathLimits.count);
  const delimiterFlood = "$$".repeat(forumMathLimits.input / 2);
  assert.ok(renderForumText(delimiterFlood).length <= forumMathLimits.count + 1);
  const expensive = Array.from({ length: forumMathLimits.count }, () => `$$${"x".repeat(forumMathLimits.expression)}$$`).join("");
  assert.ok(renderForumText(expensive).some(part => part.kind === "unavailable"));
  const long = renderForumText("x".repeat(forumMathLimits.input + 50));
  assert.equal(long[0].value.length, forumMathLimits.input);
  assert.equal(long.at(-1)?.kind, "truncated");
});

test("forum route source gates dynamic bindings and keeps the dashboard parser separate", () => {
  for (const file of ["app/forums/page.tsx", "app/forums/[postId]/page.tsx"]) {
    assert.ok(existsSync(file), "add both dedicated routes");
    const source = readFileSync(file, "utf8");
    assert.match(source, /loadForum\(\(\) => import\(/);
    assert.doesNotMatch(source, /@\/lib\/(?:db|auth)|"use server"/);
  }
  const route = readFileSync("app/api/forums/[[...path]]/route.ts", "utf8");
  assert.doesNotMatch(route, /from "@\/lib\/(?:auth|db|forums-local-server)/);
  assert.ok(route.indexOf("if (!config") < route.indexOf('import("@/lib/forums-local-server")'));
  assert.ok(route.indexOf("!config.writes") < route.indexOf('import("@/lib/forums-local-server")'));
  assert.doesNotMatch(readFileSync("lib/dashboard-route.ts", "utf8"), /forums/i);
});

test("persistent Forums require all local bindings and the exact loopback listener", async () => {
  const { forumsLocalConfig, forumsLocalRequest } = await import("./forums-gate");
  const db = "forum_fixture_0123456789abcdef0123456789abcdef";
  const origin = "http://127.0.0.1:3198";
  const env = { FORUMS_ENABLED: "true", FORUMS_PERSISTENT_READS: "true", FORUMS_PERSISTENT_WRITES: "true",
    FORUMS_LOCAL_ORIGIN: origin, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "local-only".repeat(4),
    DATABASE_URL: `postgresql://${db}_auth:fixture@127.0.0.1:5432/${db}`,
    FORUMS_LOCAL_DATABASE_URL: `postgresql://${db}_read:fixture@127.0.0.1:5432/${db}`,
    FORUMS_LOCAL_ADMISSION_URL: `postgresql://${db}_admit:fixture@127.0.0.1:5432/${db}`,
    FORUMS_LOCAL_ISSUER_URL: `postgresql://${db}_issuer:fixture@127.0.0.1:5432/${db}`,
    FORUMS_LOCAL_MEMBER_URL: `postgresql://${db}_member:fixture@127.0.0.1:5432/${db}`,
    FORUMS_LOCAL_STAFF_URL: `postgresql://${db}_staff:fixture@127.0.0.1:5432/${db}` };
  const cli = ["node", "/local/node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3198"];
  assert.equal(forumsLocalConfig(env, cli)?.writes, true);
  assert.equal(forumsLocalConfig({ ...env, FORUMS_PERSISTENT_WRITES: undefined }, cli)?.writes, false);
  for (const overrides of [
    { FORUMS_ENABLED: undefined }, { FORUMS_PERSISTENT_READS: undefined }, { VERCEL_ENV: "preview" },
    { VERCEL_TARGET_ENV: "production" }, { VERCEL_URL: "project.example.invalid" }, { VERCEL: "1" },
    { DATABASE_URL: env.FORUMS_LOCAL_DATABASE_URL }, { BETTER_AUTH_URL: "http://localhost:3198" },
    { FORUMS_LOCAL_DATABASE_URL: env.FORUMS_LOCAL_DATABASE_URL + "?host=external.example.invalid" },
  ]) assert.equal(forumsLocalConfig({ ...env, ...overrides }, cli), null);
  assert.equal(forumsLocalConfig(env, cli.map(arg => arg === "127.0.0.1" ? "0.0.0.0" : arg)), null);
  assert.equal(forumsLocalConfig(env, [...cli, "-H", "0.0.0.0"]), null);
  assert.ok(forumsLocalRequest(new Headers({ host: "127.0.0.1:3198" }), "127.0.0.1:3198"));
  assert.equal(forumsLocalRequest(new Headers({ host: "127.0.0.1:3198", "x-forwarded-host": "outside.example.invalid" }), "127.0.0.1:3198"), false);
});
