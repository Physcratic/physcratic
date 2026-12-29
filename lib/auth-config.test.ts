import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { GET_SESSION_RULE, createAuthOptions } from "./auth-config";

type Rule = { window: number; max: number };
type RuleFn = (request: Request, current: Rule) => Rule | false;
type RateLimit = { enabled: boolean; storage: "database" | "memory" | "secondary-storage"; window: number; max: number; customRules: Record<string, Rule | RuleFn> };

// The pool never connects. The test only reads the options object.
function options() {
  const pool = new Pool({ connectionString: "postgres://unused@127.0.0.1:1/unused" });
  return { pool, rateLimit: createAuthOptions({ pool, defer: () => {} }).rateLimit as RateLimit };
}

test("get-session has its own higher per-IP cap so a shared classroom network is not locked out", async () => {
  const { pool, rateLimit } = options();
  try {
    const rule = rateLimit.customRules["/get-session"] as RuleFn;
    const current = { window: rateLimit.window, max: rateLimit.max };
    const call = (cookie?: string) => rule(new Request("https://physcratic.com/api/auth/get-session", { headers: cookie ? { cookie } : {} }), current);
    assert.deepEqual(GET_SESSION_RULE, { window: 60, max: 1000 });
    assert.ok(GET_SESSION_RULE.max > rateLimit.max);
    for (const cookie of ["better-auth.session_token=x", "theme=dark; __Secure-better-auth.session_token=x"]) assert.deepEqual(call(cookie), GET_SESSION_RULE, cookie);
  } finally {
    await pool.end();
  }
});

test("get-session without a session cookie is not counted, so a guest page view writes no rate limit row", async () => {
  const { pool, rateLimit } = options();
  try {
    const rule = rateLimit.customRules["/get-session"] as RuleFn;
    const current = { window: rateLimit.window, max: rateLimit.max };
    for (const cookie of [undefined, "theme=dark", "better-auth.session_token=", "other-better-auth.session_token=x"]) {
      assert.equal(rule(new Request("https://physcratic.com/api/auth/get-session", { headers: cookie ? { cookie } : {} }), current), false, String(cookie));
    }
  } finally {
    await pool.end();
  }
});

test("every other rate limit setting is unchanged", async () => {
  const { pool, rateLimit } = options();
  try {
    const { "/get-session": _getSession, ...others } = rateLimit.customRules;
    assert.deepEqual({ ...rateLimit, customRules: others }, {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/send-verification-email": { window: 60, max: 3 },
        "/change-email": { window: 60, max: 3 },
        "/change-password": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
        "/verify-email": { window: 60, max: 10 },
      },
    });
    assert.deepEqual(Object.keys(rateLimit.customRules).sort(), [...Object.keys(others), "/get-session"].sort());
  } finally {
    await pool.end();
  }
});

// Real Better Auth limiter with this config, on the disposable loopback database only (see auth-rate-limit.pg.test.ts).
const url = process.env.AUTHORING_TEST_DATABASE_URL;
test("the real limiter gives get-session its own bucket per IP and path", { skip: !url && "needs AUTHORING_TEST_DATABASE_URL" }, async (t) => {
  const parsed = new URL(url!);
  assert.ok(parsed.hostname === "127.0.0.1" && parsed.pathname === "/physcratic_authoring_test" && !parsed.search, "disposable loopback database only");
  const { betterAuth } = await import("better-auth");
  const { getMigrations } = await import("better-auth/db/migration");
  const { readFile } = await import("node:fs/promises");
  const { randomUUID } = await import("node:crypto");
  const schema = `auth_config_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  const pool = new Pool({ connectionString: url, max: 5, options: `-c search_path=${schema}` });
  t.after(async () => {
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  await pool.query(await readFile(new URL("../migrations/20261031_auth_rate_limit.sql", import.meta.url), "utf8"));
  const { rateLimit } = options();
  const auth = betterAuth({ baseURL: "https://physcratic.com", secret: "isolated-auth-test-secret-at-least-32-chars", database: pool, rateLimit, logger: { disabled: true } });
  await (await getMigrations(auth.options)).runMigrations();
  const send = async (path: string, ip: string, cookie = "better-auth.session_token=synthetic") =>
    (await auth.handler(new Request(`https://physcratic.com/api/auth${path}`, { headers: { "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) } }))).status;

  const bob = "192.0.2.20";
  for (let n = 0; n < 1000; n++) assert.notEqual(await send("/get-session", bob), 429, `request ${n + 1} of 1000`);
  assert.equal(await send("/get-session", bob), 429, "request 1001 in the minute is refused");
  assert.notEqual(await send("/get-session", "192.0.2.21"), 429, "Jeff on another IP has a separate bucket");
  // A guest has no session cookie. Those calls are never counted and never refused, and write no row.
  for (let n = 0; n < 1500; n++) assert.equal(await send("/get-session", "192.0.2.22", ""), 200, `guest request ${n + 1}`);
  for (let n = 0; n < 60; n++) assert.notEqual(await send("/ok", bob), 429, "other paths keep their own default bucket");
  assert.equal(await send("/ok", bob), 429, "the default 60 a minute still applies to other paths");
  const keys = (await pool.query('SELECT "key", "count" FROM "rateLimit" ORDER BY "key"')).rows;
  assert.deepEqual(keys, [
    { key: "192.0.2.20|/get-session", count: 1000 },
    { key: "192.0.2.20|/ok", count: 60 },
    { key: "192.0.2.21|/get-session", count: 1 },
  ]);
});
