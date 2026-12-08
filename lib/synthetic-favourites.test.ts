import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { createProblemStatsApi } from "./community/problem-stats-api";
import { demoFavouritesSchema, problemStatSchema } from "./community/problem-stats-contracts";
import registry from "./community/synthetic-favourite-seeds.json";
import { syntheticFavouriteCount, syntheticFavouriteCountsEnabled, reviewerFavouriteCountsEnabled } from "./community/synthetic-favourites";
import { problemKeySchema } from "./unified-arena";
import { applyFavouriteOverride, applyReviewerFavouriteOffset } from "./favourite-toggle";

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

test("reviewer display is production-only, verified-session-only and fails closed", () => {
  const reviewer = { id: "reviewer", emailVerified: true };
  const env = { VERCEL_ENV: "production", REVIEWER_DEMO_FAVOURITE_IDS: '["reviewer"]' };
  assert.equal(reviewerFavouriteCountsEnabled(reviewer, env), true);
  for (const user of [null, { id: "other", emailVerified: true }, { id: "reviewer", emailVerified: false }, { id: "reviewer" }]) {
    assert.equal(reviewerFavouriteCountsEnabled(user, env), false);
  }
  for (const bad of [undefined, "", "reviewer", '"reviewer"', '["reviewer",null]', '["reviewer"," "]', '["*"]']) {
    assert.equal(reviewerFavouriteCountsEnabled(reviewer, { ...env, REVIEWER_DEMO_FAVOURITE_IDS: bad }), false);
  }
  assert.equal(reviewerFavouriteCountsEnabled(reviewer, { ...env, VERCEL_ENV: "preview" }), false);
  assert.equal(reviewerFavouriteCountsEnabled(reviewer, { ...env, VERCEL_ENV: undefined }), false);
});

test("reviewer counter adds the offset after the real favourite toggle and never changes the input", () => {
  const real = { favourites: 2, favourite: false, reviewerFavouriteOffset: 38 };
  assert.equal(applyReviewerFavouriteOffset(real).favourites, 40);
  assert.equal(applyReviewerFavouriteOffset(applyFavouriteOverride(real, true)).favourites, 41);
  assert.equal(real.favourites, 2);
  const saved = { ...real, favourites: 3, favourite: true };
  assert.equal(applyReviewerFavouriteOffset(applyFavouriteOverride(saved, false)).favourites, 40);
  assert.equal(applyReviewerFavouriteOffset({ favourites: 2, favourite: false }).favourites, 2);
  assert.equal(applyReviewerFavouriteOffset({ ...real, favourites: Number.MAX_SAFE_INTEGER }).favourites, Number.MAX_SAFE_INTEGER);
});

test("statistics return a separate offset only for a designated verified account and retain real counts", async () => {
  const key = "authored:6e0c4168-0fb8-41b2-9697-eb71cc456c3e";
  let user: { id: string; emailVerified: boolean } | null = { id: "reviewer", emailVerified: true };
  let publicRow = true;
  let config: string | undefined = '["reviewer"]';
  const client = {
    async query(statement: string | { values: unknown[] }) {
      if (typeof statement === "string") return;
      assert.deepEqual(statement.values, [[key], [key.slice(9)], user?.id ?? null]);
      return { rows: publicRow ? [{ key, favourites: "2", favourite: false, solves: null }] : [] };
    },
    release() {},
  };
  const api = createProblemStatsApi({
    pool: { connect: async () => client } as unknown as Pool,
    user: async () => user,
    origin: () => true,
  }, () => false, account => reviewerFavouriteCountsEnabled(account, { VERCEL_ENV: "production", REVIEWER_DEMO_FAVOURITE_IDS: config }));
  const req = (account = user?.id) => new Request("https://test/api/community/problem-stats?" + new URLSearchParams({ keys: JSON.stringify([key]) }), { headers: account ? { "X-Community-Account": account } : {} });
  const real = { key, favourites: 2, favourite: false, solves: null };
  const response = await api(req());
  assert.equal(response.headers.get("Cache-Control"), "private, no-store, max-age=0");
  assert.deepEqual(await response.json(), { problems: [{ ...real, reviewerFavouriteOffset: 38 }] });
  assert.deepEqual(await (await api(req())).json(), { problems: [{ ...real, reviewerFavouriteOffset: 38 }] });
  assert.equal((await api(req("other"))).status, 409);
  config = undefined;
  assert.deepEqual(await (await api(req())).json(), { problems: [real] });
  config = '["reviewer"]';
  user = { id: "other", emailVerified: true };
  assert.deepEqual(await (await api(req())).json(), { problems: [real] });
  user = { id: "reviewer", emailVerified: false };
  assert.deepEqual(await (await api(req())).json(), { problems: [real] });
  user = null;
  assert.deepEqual(await (await api(req())).json(), { problems: [real] });
  user = { id: "reviewer", emailVerified: true };
  publicRow = false;
  assert.deepEqual(await (await api(req())).json(), { problems: [] });
});
