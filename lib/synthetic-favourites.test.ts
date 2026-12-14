import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { createProblemStatsApi } from "./community/problem-stats-api";
import { demoFavouritesSchema, reviewerFavouritesSchema, problemStatSchema } from "./community/problem-stats-contracts";
import registry from "./community/synthetic-favourite-seeds.json";
import arena from "./arena/index.json";
import { syntheticFavouriteCount, syntheticFavouriteCountsEnabled, productionReviewerFavouritesEnabled, reviewerFavouriteCountForPublishedProblem } from "./community/synthetic-favourites";
import { problemKeySchema } from "./unified-arena";
import { applyFavouriteOverride, applyReviewerFavourites } from "./favourite-toggle";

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

test("combined demo display requires an explicit production-only opt-in", () => {
  const env = { VERCEL_ENV: "production", PRODUCTION_DEMO_FAVOURITES_ENABLED: "true" };
  assert.equal(productionReviewerFavouritesEnabled(env), true);
  for (const flag of [undefined, "", "false", "1", "TRUE"]) {
    assert.equal(productionReviewerFavouritesEnabled({ ...env, PRODUCTION_DEMO_FAVOURITES_ENABLED: flag }), false);
  }
  for (const target of [undefined, "preview", "development", "integration"]) {
    assert.equal(productionReviewerFavouritesEnabled({ ...env, VERCEL_ENV: target }), false);
  }
});

test("combined demo counter adds the offset after the real favourite toggle and never changes the input", () => {
  const real = { favourites: 2, favourite: false, reviewerFavourites: 38 };
  assert.equal(applyReviewerFavourites(real).favourites, 40);
  assert.equal(applyReviewerFavourites(applyFavouriteOverride(real, true)).favourites, 41);
  assert.equal(real.favourites, 2);
  const saved = { ...real, favourites: 3, favourite: true };
  assert.equal(applyReviewerFavourites(applyFavouriteOverride(saved, false)).favourites, 40);
  assert.equal(applyReviewerFavourites({ favourites: 2, favourite: false }).favourites, 2);
  assert.equal(applyReviewerFavourites({ ...real, favourites: Number.MAX_SAFE_INTEGER }).favourites, Number.MAX_SAFE_INTEGER);
});

test("combined demo GET includes a separate offset for guests and accounts while retaining real counts", async () => {
  const key = "authored:6e0c4168-0fb8-41b2-9697-eb71cc456c3e";
  let user: { id: string; emailVerified: boolean } | null = { id: "reviewer", emailVerified: true };
  let publicRow = true;
  let config: string | undefined = "true";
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
  }, () => false, () => productionReviewerFavouritesEnabled({ VERCEL_ENV: "production", PRODUCTION_DEMO_FAVOURITES_ENABLED: config }));
  const req = (account = user?.id) => new Request("https://test/api/community/problem-stats?" + new URLSearchParams({ keys: JSON.stringify([key]) }), { headers: account ? { "X-Community-Account": account } : {} });
  const real = { key, favourites: 2, favourite: false, solves: null };
  const response = await api(req());
  assert.equal(response.headers.get("Cache-Control"), "private, no-store, max-age=0");
  assert.deepEqual(await response.json(), { problems: [{ ...real, reviewerFavourites: 38 }] });
  assert.deepEqual(await (await api(req())).json(), { problems: [{ ...real, reviewerFavourites: 38 }] });
  assert.equal((await api(req("other"))).status, 409);
  config = undefined;
  assert.deepEqual(await (await api(req())).json(), { problems: [real] });
  config = "true";
  user = { id: "other", emailVerified: true };
  assert.deepEqual(await (await api(req())).json(), { problems: [{ ...real, reviewerFavourites: 38 }] });
  user = { id: "reviewer", emailVerified: false };
  assert.deepEqual(await (await api(req())).json(), { problems: [{ ...real, reviewerFavourites: 38 }] });
  user = null;
  assert.deepEqual(await (await api(req())).json(), { problems: [{ ...real, reviewerFavourites: 38 }] });
  assert.equal((await api(req("reviewer"))).status, 409);
  config = "false";
  assert.deepEqual(await (await api(req())).json(), { problems: [real] });
  config = "true";
  user = { id: "reviewer", emailVerified: true };
  publicRow = false;
  assert.deepEqual(await (await api(req())).json(), { problems: [] });
});

test("new published community problems have stable reviewer counts from 5 to 10, without changing the registry", () => {
  for (const [key, count] of Object.entries(registry)) {
    assert.equal(reviewerFavouriteCountForPublishedProblem(key), count);
  }
  const values = new Set<number>();
  for (let i = 1; i <= 100; i++) {
    const key = "authored:00000000-0000-4000-8000-" + i.toString(16).padStart(12, "0");
    assert.equal(syntheticFavouriteCount(key), undefined);
    const seed = reviewerFavouriteCountForPublishedProblem(key)!;
    assert.ok(Number.isInteger(seed) && seed >= 5 && seed <= 10);
    assert.equal(reviewerFavouriteCountForPublishedProblem(key), seed);
    values.add(seed);
  }
  assert.equal(values.size, 6);
  assert.equal(reviewerFavouriteCountForPublishedProblem("arena:later"), undefined);
  assert.equal(reviewerFavouritesSchema.parse(5), 5);
  assert.equal(reviewerFavouritesSchema.safeParse(4).success, false);
  assert.equal(demoFavouritesSchema.safeParse(5).success, false);
});

test("reviewer fallback is limited to successful published-row reads with reviewer mode on", async () => {
  const key = "authored:00000000-0000-4000-8000-000000000001";
  let published = true, reviewer = true, preview = false;
  const real = { key, favourites: 2, favourite: false, solves: null };
  const client = {
    async query(statement: string | { values: unknown[] }) {
      if (typeof statement === "string") return;
      assert.deepEqual(statement.values, [[key], [key.slice(9)], null]);
      return { rows: published ? [{ ...real, favourites: "2" }] : [] };
    },
    release() {},
  };
  const api = createProblemStatsApi({
    pool: { connect: async () => client } as unknown as Pool,
    user: async () => null,
    origin: () => true,
  }, () => preview, () => reviewer);
  const read = async () => (await api(new Request("https://test/api/community/problem-stats?" + new URLSearchParams({ keys: JSON.stringify([key]) })))).json();
  const expected = { problems: [{ ...real, reviewerFavourites: reviewerFavouriteCountForPublishedProblem(key) }] };
  assert.deepEqual(await read(), expected);
  assert.deepEqual(await read(), expected);
  reviewer = false;
  assert.deepEqual(await read(), { problems: [real] });
  preview = true;
  assert.deepEqual(await read(), { problems: [real] });
  reviewer = true;
  published = false;
  assert.deepEqual(await read(), { problems: [] });
});

test("every current Arena problem has its frozen seed or a stable reviewer-only count from 5 to 10", () => {
  const newKey = "arena:arena-crate-on-a-braking-truck";
  assert.equal(syntheticFavouriteCount(newKey), undefined);
  assert.ok(arena.problems.some(problem => `arena:${problem.id}` === newKey));
  for (const problem of arena.problems) {
    const key = `arena:${problem.id}`;
    const stored = syntheticFavouriteCount(key);
    const reviewer = reviewerFavouriteCountForPublishedProblem(key);
    if (stored !== undefined) {
      assert.equal(reviewer, stored);
    } else {
      assert.ok(reviewer !== undefined && Number.isInteger(reviewer) && reviewer >= 5 && reviewer <= 10);
      assert.equal(reviewerFavouriteCountForPublishedProblem(key), reviewer);
    }
  }
  assert.equal(reviewerFavouriteCountForPublishedProblem("arena:later"), undefined);
  assert.equal(reviewerFavouriteCountForPublishedProblem("authored:invalid"), undefined);
});

test("a newly catalogued Arena problem gets a reviewer count only in reviewer mode", async () => {
  const key = "arena:arena-crate-on-a-braking-truck";
  let reviewer = true, preview = false;
  const real = { key, favourites: 2, favourite: false, solves: null };
  const client = {
    async query(statement: string | { values: unknown[] }) {
      if (typeof statement === "string") return;
      assert.deepEqual(statement.values, [[key], [], null]);
      return { rows: [{ ...real, favourites: "2" }] };
    },
    release() {},
  };
  const api = createProblemStatsApi({
    pool: { connect: async () => client } as unknown as Pool,
    user: async () => null,
    origin: () => true,
  }, () => preview, () => reviewer);
  const read = async () => (await api(new Request("https://test/api/community/problem-stats?" + new URLSearchParams({ keys: JSON.stringify([key]) })))).json();
  const expected = { problems: [{ ...real, reviewerFavourites: reviewerFavouriteCountForPublishedProblem(key) }] };
  assert.deepEqual(await read(), expected);
  assert.deepEqual(await read(), expected);
  reviewer = false;
  assert.deepEqual(await read(), { problems: [real] });
  preview = true;
  assert.deepEqual(await read(), { problems: [real] });
});
