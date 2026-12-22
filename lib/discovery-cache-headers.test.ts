import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

// The routes read the database only with discovery on. A pool that always fails stands in, so no test connects.
// Each test can swap the answer, and every query is counted.
const globalDatabase = globalThis as unknown as { physicsPool?: unknown };
let queries = 0;
let answer: () => Promise<unknown> = async () => { throw new Error("no database in this test"); };
globalDatabase.physicsPool = { query: async () => { queries++; return answer(); } };

const llms = async () => (await import("../app/llms.txt/route")).GET();
const llmsFull = async () => (await import("../app/llms-full.txt/route")).GET();
const sitemap = async () => (await import("../app/sitemap.xml/route")).GET();
const sitemapStatic = async () => (await import("../app/sitemap-static.xml/route")).GET();
const community = async (search = "") =>
  (await import("../app/sitemap-community.xml/route")).GET(new Request(`http://localhost:3100/sitemap-community.xml${search}`));
const llmsCommunity = async () =>
  (await import("../app/llms-community.txt/route")).GET(new Request("http://localhost:3100/llms-community.txt"));
const shared = "public, max-age=0, s-maxage=300";
const locations = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1].replaceAll("&amp;", "&")));

const keys = ["VERCEL_ENV", "AUTHORED_SEO_ENABLED", "BETTER_AUTH_SECRET"] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  queries = 0;
  answer = async () => { throw new Error("no database in this test"); };
});

afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function discoveryOff() {
  delete process.env.VERCEL_ENV;
  delete process.env.AUTHORED_SEO_ENABLED;
}

function discoveryOn() {
  process.env.VERCEL_ENV = "production";
  process.env.AUTHORED_SEO_ENABLED = "true";
  process.env.BETTER_AUTH_SECRET = "test-only-discovery-cache-secret-000000000000";
}

// Main sends these for the same paths.
const mainValues = {
  "/llms.txt": "s-maxage=31536000",
  "/llms-full.txt": "s-maxage=31536000",
  "/sitemap.xml": "public, max-age=0, must-revalidate",
  "/sitemap-static.xml": "public, max-age=0, must-revalidate",
};

test("discovery off: /llms.txt sends main's cache header", async () => {
  discoveryOff();
  const response = await llms();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), mainValues["/llms.txt"]);
  assert.equal(response.headers.get("Content-Type"), "text/plain; charset=utf-8");
});

test("discovery off: /llms-full.txt sends main's cache header", async () => {
  discoveryOff();
  const response = await llmsFull();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), mainValues["/llms-full.txt"]);
  assert.equal(response.headers.get("Content-Type"), "text/plain; charset=utf-8");
});

test("discovery off: /sitemap.xml sends main's cache header", async () => {
  discoveryOff();
  const response = await sitemap();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), mainValues["/sitemap.xml"]);
  assert.match(await response.text(), /<urlset /);
});

test("discovery off: /sitemap-static.xml sends main's sitemap cache header", async () => {
  discoveryOff();
  const response = await sitemapStatic();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), mainValues["/sitemap-static.xml"]);
});

test("discovery off with a near miss flag still sends main's headers", async () => {
  process.env.VERCEL_ENV = "production";
  process.env.AUTHORED_SEO_ENABLED = "TRUE";
  assert.equal((await llms()).headers.get("Cache-Control"), mainValues["/llms.txt"]);
  assert.equal((await sitemap()).headers.get("Cache-Control"), mainValues["/sitemap.xml"]);
});

test("discovery on: /llms.txt stays private, no-store", async () => {
  discoveryOn();
  const response = await llms();
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});

test("discovery on: /llms-full.txt stays private, no-store", async () => {
  discoveryOn();
  const response = await llmsFull();
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});

test("discovery off: the community sitemap answers 404 as on main and reads nothing", async () => {
  discoveryOff();
  for (const search of ["", "?after=dc1.invalid"]) {
    const response = await community(search);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(await response.text(), "Not found.\n");
  }
  await sitemap();
  assert.equal(queries, 0);
});

test("discovery on: /sitemap.xml index stays private, no-store when the boundary read fails", async () => {
  discoveryOn();
  const response = await sitemap();
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const body = await response.text();
  assert.match(body, /<sitemapindex /);
  const [official, shard, ...rest] = locations(body);
  assert.equal(official.pathname, "/sitemap-static.xml");
  assert.equal(shard.pathname, "/sitemap-community.xml");
  assert.ok(shard.searchParams.get("after"), "the retryable shard carries a range, never the bare URL");
  assert.equal(rest.length, 0);
});

test("discovery on: /sitemap.xml index is shared for 5 minutes and never lists the bare URL", async () => {
  discoveryOn();
  for (const ids of [[], ["5f000000-0000-4000-8000-000000000001", "5f000000-0000-4000-8000-000000000002"]]) {
    answer = async () => ({ rows: ids.map(id => ({ id })) });
    const response = await sitemap();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), shared);
    const shards = locations(await response.text()).slice(1);
    assert.equal(shards.length, ids.length + 1);
    for (const [i, url] of shards.entries()) {
      assert.equal(url.pathname, "/sitemap-community.xml");
      assert.ok(url.searchParams.get("after"));
      assert.equal(url.searchParams.has("through"), i < ids.length);
    }
  }
});

test("discovery on: the bare community sitemap points at the index with zero queries", async () => {
  discoveryOn();
  answer = async () => { throw new Error("the bare URL must not query"); };
  for (const search of ["", "?", "?page=2", "?after="]) {
    const response = await community(search);
    if (search === "?after=") {
      assert.equal(response.status, 400);
      assert.equal(response.headers.get("Cache-Control"), "private, no-store");
      continue;
    }
    assert.equal(response.status, 307, search);
    assert.equal(new URL(response.headers.get("Location") ?? "").pathname, "/sitemap.xml");
    assert.equal(response.headers.get("Cache-Control"), shared);
    assert.equal(await response.text(), "");
  }
  assert.equal(queries, 0);
});

test("discovery on: a failed shard and an invalid range stay private, no-store", async () => {
  discoveryOn();
  const index = await sitemap();
  const shard = locations(await index.text())[1];
  queries = 0;
  const failed = await community(shard.search);
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get("Cache-Control"), "private, no-store");
  assert.ok(queries > 0);
  const invalid = await community("?after=dc1.invalid");
  assert.equal(invalid.status, 400);
  assert.equal(invalid.headers.get("Cache-Control"), "private, no-store");
});

test("discovery on: /llms-community.txt stays private, no-store", async () => {
  discoveryOn();
  const response = await llmsCommunity();
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});
