import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createArchiveGradeLimiter, createSharedBucketWarner, sharedArchiveClient, sharedBucketWarning } from "./archive-grade-rate-limit";
import { archiveRequestMessages, handleArchiveGrade } from "./archive-grading-request";
import { archiveVersion, getArchiveDefinition } from "./archive-grading/catalog";
import { POST } from "../app/api/archive-grade/route";

const policy = { burst: 3, perMinute: 6, sharedBurst: 5, sharedPerMinute: 60, maxClients: 2 };
test("each client gets a burst, then earns checks back over time", () => {
  let now = 0;
  const limiter = createArchiveGradeLimiter(policy, () => now);
  for (let i = 0; i < 3; i++) assert.equal(limiter.take("a").allowed, true);
  const refused = limiter.take("a");
  assert.deepEqual(refused, { allowed: false, retryAfterSeconds: 10 });
  assert.equal(limiter.take("b").allowed, true, "another client is not affected");
  now = 10_000;
  assert.equal(limiter.take("a").allowed, true);
  assert.equal(limiter.take("a").allowed, false);
  now = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(limiter.take("a").allowed, true, "the bucket never grows past its burst");
  assert.equal(limiter.take("a").allowed, false);
});
test("clients without a trusted address share one larger bucket, and memory stays bounded", () => {
  const now = 0;
  const limiter = createArchiveGradeLimiter(policy, () => now);
  for (let i = 0; i < 5; i++) assert.equal(limiter.take(sharedArchiveClient).allowed, true);
  assert.equal(limiter.take(sharedArchiveClient).allowed, false);
  // Two clients fit. A third forgets the oldest, which then starts again with a full burst.
  const fresh = createArchiveGradeLimiter(policy, () => now);
  for (let i = 0; i < 3; i++) fresh.take("x");
  assert.equal(fresh.take("x").allowed, false);
  fresh.take("y");
  fresh.take("z");
  assert.equal(fresh.take("x").allowed, true);
});

const origins = ["https://physcratic.example"];
const definition = getArchiveDefinition("incline")!;
const body = JSON.stringify({ problemId: "incline", version: archiveVersion(definition), answers: [{ partId: "answer", latex: String.raw`\frac{49}{10}` }] });
const post = () => new Request("https://physcratic.example/api/archive-grade", { method: "POST", headers: { Origin: origins[0], "Content-Type": "application/json" }, body });
test("POST /api/archive-grade answers 429 with the plain error shape and Retry-After once a client is over its limit", async () => {
  const limiter = createArchiveGradeLimiter(policy, () => 0);
  for (let i = 0; i < 3; i++) assert.equal((await handleArchiveGrade(post(), origins, limiter, "client-1")).status, 200);
  const limited = await handleArchiveGrade(post(), origins, limiter, "client-1");
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "10");
  assert.equal(limited.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await limited.json(), { error: archiveRequestMessages.tooMany });
  assert.equal((await handleArchiveGrade(post(), origins, limiter, "client-2")).status, 200);
  // A request from a foreign origin is refused before it costs the client anything.
  const other = createArchiveGradeLimiter(policy, () => 0);
  for (let i = 0; i < 5; i++) assert.equal((await handleArchiveGrade(new Request(post(), { headers: { Origin: "https://evil.example", "Content-Type": "application/json" } }), origins, other, "client-3")).status, 403);
  assert.equal((await handleArchiveGrade(post(), origins, other, "client-3")).status, 200);
});
test("the route keys each client by the trusted platform address", async () => {
  const saved = { VERCEL: process.env.VERCEL, BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET };
  const savedSite = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.VERCEL = "1"; process.env.BETTER_AUTH_SECRET = "unit-test-only-secret"; process.env.NEXT_PUBLIC_SITE_URL = origins[0];
  try {
    const from = (ip: string) => { const r = post(); r.headers.set("x-vercel-forwarded-for", ip); return r; };
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await POST(from("203.0.113.7"))).status);
    assert.ok(statuses.slice(0, 20).every(s => s === 200), statuses.join());
    assert.equal(statuses.at(-1), 429);
    assert.equal((await POST(from("198.51.100.4"))).status, 200);
  } finally {
    if (savedSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL = savedSite;
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test("the shared bucket warning is fixed text, at most once a minute", () => {
  let now = 0;
  const messages: string[] = [];
  const warn = createSharedBucketWarner(() => now, (m) => messages.push(m));
  warn(); warn(); now = 59_999; warn();
  assert.deepEqual(messages, [sharedBucketWarning]);
  now = 60_000; warn();
  assert.equal(messages.length, 2);
  assert.doesNotMatch(sharedBucketWarning, /\d+\.\d+\.\d+\.\d+|:[0-9a-f]{1,4}:|x-vercel|secret-value/i);
});
test("the route warns once when production requests fall into the shared bucket, and never with a trusted address", async () => {
  const saved = { VERCEL: process.env.VERCEL, BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET, NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL, NODE_ENV: process.env.NODE_ENV };
  const set = (env: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  const warn = mock.method(console, "warn", () => {});
  try {
    set({ NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: origins[0], VERCEL: "1", BETTER_AUTH_SECRET: "unit-test-only-secret" });
    const from = (ip: string) => { const r = post(); r.headers.set("x-vercel-forwarded-for", ip); return r; };
    assert.equal((await POST(from("192.0.2.10"))).status, 200);
    assert.equal(warn.mock.callCount(), 0, "a trusted address does not warn");
    // A malformed forwarded header, then no auth secret, then not on Vercel: all fall into the shared bucket.
    assert.equal((await POST(from("not-an-ip"))).status, 200);
    set({ BETTER_AUTH_SECRET: undefined });
    assert.equal((await POST(from("192.0.2.11"))).status, 200);
    set({ VERCEL: undefined, BETTER_AUTH_SECRET: "unit-test-only-secret" });
    assert.equal((await POST(from("192.0.2.12"))).status, 200);
    assert.equal(warn.mock.callCount(), 1, "once per minute per instance");
    const text = String(warn.mock.calls[0].arguments[0]);
    assert.equal(text, sharedBucketWarning);
    for (const leak of ["not-an-ip", "192.0.2", "unit-test-only-secret", "x-vercel-forwarded-for"]) assert.ok(!text.includes(leak), leak);
  } finally { warn.mock.restore(); set(saved); }
});
