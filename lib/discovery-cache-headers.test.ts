import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

// The routes read the database only with discovery on. A pool that always fails stands in, so no test connects.
const globalDatabase = globalThis as unknown as { physicsPool?: unknown };
globalDatabase.physicsPool = { query: async () => { throw new Error("no database in this test"); } };

const llms = async () => (await import("../app/llms.txt/route")).GET();
const llmsFull = async () => (await import("../app/llms-full.txt/route")).GET();
const sitemap = async () => (await import("../app/sitemap.xml/route")).GET();
const sitemapStatic = async () => (await import("../app/sitemap-static.xml/route")).GET();

const keys = ["VERCEL_ENV", "AUTHORED_SEO_ENABLED", "BETTER_AUTH_SECRET"] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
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

test("discovery on: /sitemap.xml index stays private, no-store", async () => {
  discoveryOn();
  const response = await sitemap();
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.match(await response.text(), /<sitemapindex /);
});
