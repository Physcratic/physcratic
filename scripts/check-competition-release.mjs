/** Read-only smoke check for a local production build or an already approved preview.
 * Usage: node scripts/check-competition-release.mjs URL closed|discovery|rankings|both
 * No contest registration, submission, credentials, or provider mutations.
 */
import assert from "node:assert/strict";

const [address, mode] = process.argv.slice(2);
const origin = new URL(address);
assert.ok(["closed", "discovery", "rankings", "both"].includes(mode), "Expected release mode");
assert.ok(!origin.username && !origin.password && origin.pathname === "/" && !origin.search && !origin.hash);
assert.ok(origin.protocol === "https:" || (origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)));
const rankings = ["rankings", "both"].includes(mode);
const discovery = ["discovery", "both"].includes(mode);

async function read(path) {
  return fetch(new URL(path, origin), { redirect: "error", signal: AbortSignal.timeout(15000) });
}
const result = await read("/api/rankings?page=1");
assert.equal(result.status, rankings ? 200 : 404, "Rankings API release gate");
assert.match(result.headers.get("cache-control") ?? "", /no-store/);
if (rankings) {
  const data = await result.json();
  assert.ok(Array.isArray(data.rankings));
  if (process.env.COMPETITION_TEST_EXPECTED_HANDLE) {
    assert.deepEqual(data.rankings.map(({ handle, rank }) => ({ handle, rank })),
      [{ handle: process.env.COMPETITION_TEST_EXPECTED_HANDLE, rank: 1 }], "Only the consenting fixture player appears");
  }
  const allowed = new Set(["rank","handle","rating","change","contests","updatedAt"]);
  for (const row of data.rankings) {
    assert.ok(typeof row.handle === "string" && row.handle.trim() && Number.isInteger(row.rank));
    assert.ok(Object.keys(row).every(field => allowed.has(field)), "Unexpected field in public ranking");
  }
}
const dashboard = await read("/api/dashboard");
assert.equal(dashboard.status, 200, "Guest dashboard discovery data loads");
const data = await dashboard.json();
assert.ok(Array.isArray(data.contests), "Contest collection");
if (!discovery) assert.deepEqual(data.contests, [], "Closed discovery returns no contests");
if (process.env.COMPETITION_TEST_EXPECTED_HANDLE) {
  assert.deepEqual(data.contests.map(({ id, rated, registrationOpen, interactive }) =>
    ({ id, rated, registrationOpen, interactive })), discovery ? [
    { id: "ci-upcoming", rated: false, registrationOpen: false, interactive: true },
    { id: "ci-past", rated: false, registrationOpen: false, interactive: true },
  ] : [], "Upcoming then past, with paused registration and filtered draft, cancelled, demo, excluded and rated fixtures");
  assert.equal((await read("/api/contests/ci-excluded")).status, 404, "Excluded rated rooms follow the rated switch");
}
const page = await read("/dashboard?view=rankings");
assert.equal(page.status, 200);
const html = await page.text();
assert.equal(html.includes('id="ranking-search"'), rankings, "Rankings search reflects the API gate");
assert.ok(!html.includes(">Sample contest results<"), "Synthetic results must stay off hosted pages");
const contests = await read("/dashboard?view=contests");
assert.equal(contests.status, 200);
assert.equal((await contests.text()).includes('id="published-contests-title"'), !discovery, "Contest list release gate");
console.log("PASS contest discovery and rankings release smoke (" + mode + ")");
