import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { createProblemStatsApi } from "./community/problem-stats-api";
import { demoFavouritesSchema, problemStatSchema } from "./community/problem-stats-contracts";
import registry from "./community/synthetic-favourite-seeds.json";
import { syntheticFavouriteCount, syntheticFavouriteCountsEnabled } from "./community/synthetic-favourites";
import { problemKeySchema } from "./unified-arena";

test("demo counts require explicit opt-in and an eligible environment", () => {
  const on = { SYNTHETIC_FAVOURITE_COUNTS_ENABLED: "true" };
  assert.equal(syntheticFavouriteCountsEnabled({ ...on, VERCEL_ENV: "preview", NODE_ENV: "production" }), true);
  assert.equal(syntheticFavouriteCountsEnabled({ ...on, NODE_ENV: "development" }), true);
  for (const env of [
    {},
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "preview", SYNTHETIC_FAVOURITE_COUNTS_ENABLED: "1" },
    { ...on, NODE_ENV: "production" },
    { ...on, NODE_ENV: "test" },
    { ...on, NODE_ENV: "development", VERCEL_ENV: "production" },
    { ...on, NODE_ENV: "development", VERCEL: "1" },
    { ...on, VERCEL_ENV: "integration" },
  ]) assert.equal(syntheticFavouriteCountsEnabled(env), false);
});

test("the frozen registry contains only canonical keys and stored integers in range", () => {
  const keys = Object.keys(registry);
  assert.equal(keys.filter(key => key.startsWith("arena:")).length, 33);
  assert.equal(keys.filter(key => key.startsWith("authored:")).length, 12);
  assert.equal(syntheticFavouriteCount("authored:6e0c4168-0fb8-41b2-9697-eb71cc456c3e"), 38);
  for (const [key, count] of Object.entries(registry)) {
    assert.equal(problemKeySchema.parse(key), key.toLowerCase());
    assert.equal(demoFavouritesSchema.parse(count), count);
    assert.equal(syntheticFavouriteCount(key), count);
  }
  for (const key of ["constructor", "__proto__", "arena:later", "authored:00000000-0000-4000-8000-000000000000"]) {
    assert.equal(syntheticFavouriteCount(key), undefined);
  }
  for (const count of [5, 46, 6.5, "12", null]) assert.equal(demoFavouritesSchema.safeParse(count).success, false);
});

test("statistics expose an authored seed only with a published row and a successful read", async () => {
  const key = Object.keys(registry).find(key => key.startsWith("authored:"))!;
  const row = { key, favourites: "2", favourite: false, solves: "1" };
  let published = true;
  let fail = false;
  let rolledBack = false;
  const client = {
    async query(statement: string | { values: unknown[] }) {
      if (typeof statement === "string") {
        if (statement === "ROLLBACK") rolledBack = true;
        return;
      }
      assert.deepEqual(statement.values, [[key], [key.slice(9)], null]);
      if (fail) throw Error("private DB error");
      return { rows: published ? [row] : [] };
    },
    release() {},
  };
  const api = createProblemStatsApi({
    pool: { connect: async () => client } as unknown as Pool,
    user: async () => null,
    origin: () => true,
  }, () => true);
  // Uppercase UUID input must use the canonical lowercase registry key.
  const request = () => new Request("https://test/api/community/problem-stats?" + new URLSearchParams({
    keys: JSON.stringify(["authored:" + key.slice(9).toUpperCase()]),
  }));
  const first = await api(request());
  const expected = { problems: [{ key, favourites: 2, favourite: false, solves: 1, demoFavourites: syntheticFavouriteCount(key) }] };
  assert.equal(first.headers.get("Cache-Control"), "private, no-store, max-age=0");
  assert.deepEqual(await first.json(), expected);
  assert.deepEqual(await (await api(request())).json(), expected);
  assert.equal(problemStatSchema.safeParse(expected.problems[0]).success, true);

  published = false;
  assert.deepEqual(await (await api(request())).json(), { problems: [] });
  fail = true;
  const failed = await api(request());
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "Problem statistics are temporarily unavailable." });
  assert.equal(rolledBack, true);
});
