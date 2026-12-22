import assert from "node:assert/strict";
import test from "node:test";
import type { CommunityEntry, CommunityPage } from "./authored-discovery-server";
import { communitySitemap, textResponse, unavailableMessage } from "./seo/community-discovery";

const base = "https://physcratic.com";
const range = { after: null, through: null };
const entry = { id: "id", revisionId: "revision", path: "/dashboard/authored/id", title: "Fixture",
  topics: ["Mechanics"], lastmod: "2026-12-14T00:00:00.000Z" };

function page(inspected: number, next: string | null, entries: CommunityEntry[] = []): CommunityPage {
  return { kind: "page", entries, next, inspected, ineligible: inspected - entries.length, unresolved: 0, requiredFailures: 0 };
}

async function checkFailure(result: Response) {
  assert.equal(result.status, 503);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(result.headers.get("retry-after"), "60");
  assert.equal(await result.text(), unavailableMessage);
}

test("the community text continuation sets a fixed retry delay only on 503", async () => {
  await checkFailure(textResponse(unavailableMessage, 503));
  for (const status of [200, 400, 404]) {
    assert.equal(textResponse("Fixture", status).headers.get("retry-after"), null);
  }
});

test("a complete shard can inspect 320 identities, and the 321st discards partial XML", async () => {
  for (const total of [320, 321]) {
    let returned = 0;
    const result = await communitySitemap(base, range, async ({ after } = {}) => {
      assert.equal(after, returned ? String(returned) : null);
      const inspected = Math.min(total - returned, 24);
      returned += inspected;
      return page(inspected, returned < total ? String(returned) : null, returned === 24 ? [entry] : []);
    });
    assert.equal(returned, total);
    if (total === 320) {
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("retry-after"), null);
      assert.match(await result.text(), /<loc>https:\/\/physcratic\.com\/dashboard\/authored\/id<\/loc>/);
    } else await checkFailure(result);
  }
});

test("a complete 32nd batch succeeds, and a needed 33rd batch discards partial XML", async () => {
  for (const total of [32, 33]) {
    let calls = 0;
    const result = await communitySitemap(base, range, async () => {
      calls++;
      return page(1, calls < total ? String(calls) : null, calls === 1 ? [entry] : []);
    });
    assert.equal(calls, 32);
    if (total === 32) assert.equal(result.status, 200);
    else await checkFailure(result);
  }
});

test("serialized XML size is measured in UTF-8 bytes after escaping", async () => {
  const plain = await communitySitemap(base, range, async () => page(1, null, [entry]));
  const remaining = 256 * 1024 - Buffer.byteLength(await plain.text());
  const fits = { ...entry, path: entry.path + "x".repeat(remaining) };
  const exact = await communitySitemap(base, range, async () => page(1, null, [fits]));
  assert.equal(exact.status, 200);
  assert.equal(Buffer.byteLength(await exact.text()), 256 * 1024);
  await checkFailure(await communitySitemap(base, range, async () => page(1, null, [{ ...fits, path: fits.path + "é&" }])));
});

test("deadline prevents starting another batch but allows an in-flight complete batch to finish", async () => {
  for (const next of [null, "more"]) {
    let now = 0;
    let calls = 0;
    const result = await communitySitemap(base, range, async () => {
      calls++;
      now = 8001;
      return page(1, next, [entry]);
    }, () => now);
    assert.equal(calls, 1);
    if (next) await checkFailure(result);
    else assert.equal(result.status, 200);
  }
});

test("a required read error discards entries from previous batches", async () => {
  await checkFailure(await communitySitemap(base, range, async ({ after } = {}) =>
    after ? { kind: "unavailable" } : page(1, "more", [entry])));
});

test("a complete shard is shared for 5 minutes, a failed one is not", async () => {
  const complete = await communitySitemap(base, range, async () => page(1, null, [entry]));
  assert.equal(complete.status, 200);
  assert.equal(complete.headers.get("cache-control"), "public, max-age=0, s-maxage=300");
  await checkFailure(await communitySitemap(base, range, async () => ({ kind: "unavailable" }) as const));
});
