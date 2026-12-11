import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/rankings/route";
import { createRankingsReadHandler } from "./rankings-read-handler";

const request = (query = "") => new Request(`https://test.invalid/api/rankings?${query}`);
const empty = { rankings: [], pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 } };

test("the default rankings route is off independently of database availability", async () => {
  const response = await GET(request());
  assert.equal(response.status, 404);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});

test("disabled or invalid leaderboard requests never load the backend", async () => {
  let loads = 0;
  const load = async () => { loads++; throw Error("unexpected import"); };
  for (const [enabled, query, status] of [
    [false, "", 404], [false, "page=0", 404], [true, "page=0", 400], [true, "page=1.5", 400],
    [true, "page=1000001", 400], [true, `search=${"x".repeat(81)}`, 400],
  ] as const) {
    const response = await createRankingsReadHandler(() => enabled, load)(request(query));
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  }
  assert.equal(loads, 0);
});

test("valid reads consume allowance before listing and return retry guidance when exhausted", async () => {
  let remaining = 1;
  let lists = 0;
  const handle = createRankingsReadHandler(() => true, async () => ({
    reserve: async () => remaining-- > 0,
    list: async query => { lists++; assert.deepEqual(query, { page: 1, search: "" }); return empty; },
  }));
  const result = await handle(request());
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), empty);
  const limited = await handle(request("search=other"));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
  assert.match(limited.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(lists, 1);
});

test("budget and standings outages fail closed without exposing database or account details", async () => {
  for (const source of ["budget", "standings"]) {
    let lists = 0;
    const fail = () => { throw Error("PRIVATE_DATABASE_HOST PRIVATE_USER_ID"); };
    const response = await createRankingsReadHandler(() => true, async () => ({
      reserve: async () => source === "budget" ? fail() : true,
      list: async () => { lists++; return fail(); },
    }))(request());
    assert.equal(response.status, 503);
    assert.equal(lists, source === "budget" ? 0 : 1);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const text = await response.text();
    assert.match(text, /Please retry/);
    assert.doesNotMatch(text, /PRIVATE_|stack|userId/);
  }
});
