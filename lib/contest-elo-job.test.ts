import assert from "node:assert/strict";
import { test } from "node:test";
import { handleScheduledElo } from "./contest-elo-job";
import { arenaEloAlphaEnabled } from "./arena-elo";
import { arenaAlphaProblemOptions, arenaAlphaProblemSnapshot, ratedIdsAllowed } from "./contest-alpha-catalog";

const secret = "synthetic-test-secret-for-job-route-only";
const enabled = { NODE_ENV: "production", PHYSCRATIC_RATED_CONTESTS: "1", PHYSCRATIC_ELO_SCHEDULER: "1", CRON_SECRET: secret };
function request(auth = "") { return new Request("https://example.invalid/api/jobs/contest-elo", { headers: { Authorization: auth } }); }

test("hosted Elo and scheduler are independently off by default, with no database work", async () => {
  assert.equal(arenaEloAlphaEnabled({ NODE_ENV: "production", ARENA_ELO_ALPHA: "true", NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS: "1" }), false);
  assert.equal(arenaEloAlphaEnabled(enabled), true);
  assert.equal(arenaEloAlphaEnabled({ NODE_ENV: "development", ARENA_ELO_ALPHA: "true", PHYSCRATIC_RATED_CONTESTS: "0" }), false);
  for (const [env, auth, status] of [
    [{ ...enabled, PHYSCRATIC_RATED_CONTESTS: "0" }, "Bearer " + secret, 404],
    [{ ...enabled, PHYSCRATIC_ELO_SCHEDULER: "0" }, "Bearer " + secret, 404],
    [{ ...enabled, CRON_SECRET: "" }, "Bearer " + secret, 401],
    [enabled, "", 401], [enabled, "Bearer incorrect", 401],
  ] as const) {
    const response = await handleScheduledElo(request(auth), () => assert.fail("database reached"), () => assert.fail("unexpected metric"), env);
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
});

test("scheduled results expose only status and duration, with retriable busy and failure", async () => {
  for (const status of ["up-to-date", "replayed", "more-pending", "busy", "failed"] as const) {
    const metrics: object[] = [];
    const response = await handleScheduledElo(request("Bearer " + secret), async () => {
      if (status === "failed") throw new Error("private internal detail");
      return status;
    }, row => metrics.push(row), enabled);
    assert.deepEqual(await response.json(), { status });
    assert.equal(metrics.length, 1);
    assert.deepEqual(Object.keys(metrics[0]).sort(), ["elapsedMs", "job", "status"]);
    assert.equal(response.status, status === "busy" || status === "failed" ? 503 : 200);
    if (response.status === 503) assert.equal(response.headers.get("retry-after"), "60");
  }
});

test("only reviewed items can be selected on hosted builds and private fields stay in the snapshot", () => {

  const env: Record<string,string|undefined> = process.env;
  const original = [env.NODE_ENV, env.PHYSCRATIC_RATED_CATALOG_JSON];
  try {
    env.NODE_ENV = "production"; delete env.PHYSCRATIC_RATED_CATALOG_JSON;
    assert.deepEqual(arenaAlphaProblemOptions(), []);
    assert.equal(arenaAlphaProblemSnapshot("arena-alpha-field-cart"), null);
    assert.equal(ratedIdsAllowed(["arena-alpha-field-cart"]), false);
    const item = { id: "arena-rated-synthetic", title: "Synthetic", topic: "Mechanics", statement: "Example.", difficulty: 1200,
      reviewRef: "private-review-record", parts: [{ id: "speed", label: "Speed", points: 3, target: 12, unit: "m/s", absTol: 0.01, relTol: 0.01 }] };
    env.PHYSCRATIC_RATED_CATALOG_JSON = JSON.stringify([item]);
    const snapshot = arenaAlphaProblemSnapshot(item.id)!;
    assert.ok(snapshot);
    assert.equal(snapshot.definition.elo.parts[0].points, 3);
    assert.doesNotMatch(JSON.stringify([snapshot.metadata, arenaAlphaProblemOptions()]), /target|private-review-record|absTol/);
    for (const invalid of [[item, item], [{ ...item, id: "arena-alpha-synthetic" }], [{ ...item, reviewRef: "" }]]) {
      env.PHYSCRATIC_RATED_CATALOG_JSON = JSON.stringify(invalid);
      assert.throws(() => arenaAlphaProblemOptions(), /^Error: The reviewed contest catalog is invalid\.$/);
    }
  } finally {
    for (const [index, key] of ["NODE_ENV", "PHYSCRATIC_RATED_CATALOG_JSON"].entries()) {
      if (original[index] === undefined) delete env[key]; else env[key] = original[index];
    }
  }
});
