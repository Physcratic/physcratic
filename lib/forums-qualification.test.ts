import assert from "node:assert/strict";
import test from "node:test";
import { forumsQualificationAuthRequest, forumsQualificationConfig } from "./forums-qualification";
import { forumsEnabled, forumsLocalRequest } from "./forums-gate";
import { trustedCommentIp } from "./community/comments-ip";
import { runtimeDatabaseOptions } from "./runtime-database";

const host = "physcratic-forums-qualification-immutable-team.vercel.app";
const origin = `https://${host}`;
const endpoint = "ep-fixture-qualification-pooler.c-13.us-east-1.aws.neon.tech";
const credential = (lane: string) => `postgresql://forums_qualification_${lane}:fixture@${endpoint}/forums_qualification?sslmode=verify-full`;
const head = "a".repeat(40);
const env = {
  FORUMS_ENABLED: "true", FORUMS_QUALIFICATION_ENABLED: "true",
  FORUMS_PERSISTENT_READS: "true", FORUMS_PERSISTENT_WRITES: "true",
  VERCEL: "1", VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
  VERCEL_PROJECT_PRODUCTION_URL: "physcratic-forums-qualification.vercel.app", VERCEL_URL: host,
  VERCEL_GIT_COMMIT_REF: "review/qualification", FORUMS_QUALIFICATION_REF: "review/qualification",
  VERCEL_GIT_COMMIT_SHA: head, FORUMS_QUALIFICATION_SHA: head,
  FORUMS_QUALIFICATION_DATABASE_OID: "95302", FORUMS_QUALIFICATION_POOL_HOST: endpoint,
  BETTER_AUTH_SECRET: "fixture-secret".repeat(4), DATABASE_URL: credential("auth"),
  FORUMS_QUALIFICATION_READ_URL: credential("read"), FORUMS_QUALIFICATION_MEMBER_URL: credential("member"),
  FORUMS_QUALIFICATION_STAFF_URL: credential("staff"), FORUMS_QUALIFICATION_ISSUER_URL: credential("issuer"),
  FORUMS_QUALIFICATION_ADMISSION_URL: credential("admit"),
};

test("hosted Forum persistence binds a dedicated Preview commit, database and role per lane", () => {
  assert.equal(forumsQualificationConfig(env)?.schema, "forum_persistence");
  assert.equal(forumsQualificationConfig(env)?.origin, origin);
  assert.deepEqual(runtimeDatabaseOptions(env), { connectionString: env.DATABASE_URL, query_timeout: 6000 });
  assert.equal(forumsQualificationConfig({ ...env, FORUMS_PERSISTENT_WRITES: undefined })?.writes, false);
  for (const overrides of [
    { FORUMS_ENABLED: undefined }, { FORUMS_PERSISTENT_READS: undefined },
    { ACCOUNT_DELETION_ENABLED: "true" }, { VERCEL: undefined },
    { VERCEL_ENV: "production" }, { VERCEL_TARGET_ENV: "production" },
    { VERCEL_TARGET_ENV: undefined }, { VERCEL_PROJECT_PRODUCTION_URL: "physcratic.vercel.app" },
    { VERCEL_URL: "physcratic-forums-qualification.vercel.app" }, { VERCEL_GIT_COMMIT_SHA: "b".repeat(40) },
    { VERCEL_GIT_COMMIT_REF: "other" }, { FORUMS_QUALIFICATION_DATABASE_OID: "0" },
    { DATABASE_URL: credential("read") }, { FORUMS_QUALIFICATION_STAFF_URL: credential("member") },
    { FORUMS_QUALIFICATION_READ_URL: credential("read").replace("verify-full", "require") },
    { FORUMS_QUALIFICATION_READ_URL: credential("read") + "&host=other" },
    { FORUMS_QUALIFICATION_ISSUER_URL: undefined }, { POSTGRES_URL: "fixture" },
  ]) {
    const altered = { ...env, ...overrides };
    assert.equal(forumsQualificationConfig(altered), null);
    assert.equal(forumsEnabled(altered), false);
    assert.throws(() => runtimeDatabaseOptions(altered), /Forum qualification database is unavailable/);
  }
  assert.equal(forumsQualificationConfig({ ...env, FORUMS_QUALIFICATION_ENABLED: undefined }), null);
  assert.equal(forumsLocalRequest(new Headers({ host: "branch-alias.vercel.app" }), host), false);
});

test("synthetic qualification auth accepts same-origin seeded sign-in, session and logout only", () => {
  const access = (path: string, method: string, headers: Record<string, string> = {}) =>
    forumsQualificationAuthRequest(new Request(origin + path, { method, headers: { host, origin, ...headers } }), env);
  assert.ok(access("/api/auth/sign-in/email", "POST"));
  assert.ok(access("/api/auth/get-session", "GET"));
  assert.ok(access("/api/auth/sign-out", "POST"));
  assert.equal(access("/api/auth/sign-up/email", "POST"), false);
  assert.equal(access("/api/auth/request-password-reset", "POST"), false);
  assert.equal(access("/api/auth/sign-in/email", "POST", { origin: "https://other.vercel.app" }), false);
  assert.equal(access("/api/auth/get-session", "GET", { host: "another.vercel.app" }), false);
  assert.equal(access("/api/auth/get-session", "GET", { "x-forwarded-host": "another.vercel.app" }), false);
});

test("qualification network admission uses only the platform single-address input", () => {
  const network = (ip: string, forwarded = "192.0.2.99") => trustedCommentIp(new Request(origin, {
    headers: { "x-vercel-forwarded-for": ip, "x-forwarded-for": forwarded },
  }), env);
  assert.equal(network("192.0.2.8"), network("192.0.2.8", "192.0.2.12"));
  assert.notEqual(network("192.0.2.8"), network("192.0.2.9"));
  assert.equal(network("192.0.2.8, 192.0.2.9"), "unknown");
  assert.equal(network("2001:db8:1:2::1"), network("2001:db8:1:2::2"));
});
