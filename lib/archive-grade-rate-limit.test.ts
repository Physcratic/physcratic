import assert from "node:assert/strict";
import test from "node:test";
import { createArchiveGradeLimiter, sharedArchiveClient } from "./archive-grade-rate-limit";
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
