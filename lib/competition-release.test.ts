import assert from "node:assert/strict";
import test from "node:test";
import { competitionRelease } from "./competition-release";
import { GET as room } from "../app/api/contests/[id]/route";
import { POST as submit } from "../app/api/contests/[id]/submissions/route";
import { POST as join } from "../app/api/contests/registration/route";
import { POST as rating } from "../app/api/contests/[id]/rating/route";

test("release switches are independent, default closed and cannot inherit a local launch flag in production", () => {
  const env = { NODE_ENV: "production", NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS: "1" };
  assert.deepEqual(competitionRelease(env), { discovery: false, participation: false, rankings: false });
  assert.deepEqual(competitionRelease({ ...env, PHYSCRATIC_PUBLIC_CONTESTS: "1", PHYSCRATIC_PUBLIC_RANKINGS: "1" }),
    { discovery: true, participation: false, rankings: true });
  assert.equal(competitionRelease({ ...env, PHYSCRATIC_CONTEST_PARTICIPATION: "1" }).participation, false);
  assert.equal(competitionRelease({ ...env, PHYSCRATIC_PUBLIC_CONTESTS: "1", PHYSCRATIC_CONTEST_PARTICIPATION: "1" }).participation, true);
  assert.deepEqual(competitionRelease({ NODE_ENV: "development", NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS: "1" }),
    { discovery: true, participation: true, rankings: true });
  assert.equal(competitionRelease({ NODE_ENV: "development", NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS: "1",
    PHYSCRATIC_PUBLIC_RANKINGS: "0" }).rankings, false);
});

test("room, registration, answers and rating routes honor rollback before processing credentials or payload", async () => {
  const before = [process.env.PHYSCRATIC_PUBLIC_CONTESTS, process.env.PHYSCRATIC_CONTEST_PARTICIPATION];
  const ctx = { params: Promise.resolve({ id: "test-round" }) };
  const request = new Request("http://localhost/api/contests/test-round");
  try {
    process.env.PHYSCRATIC_PUBLIC_CONTESTS = "0";
    for (const r of await Promise.all([room(request, ctx), submit(request, ctx), join(request), rating(request, ctx)])) {
      assert.equal(r.status, 404);
      assert.match(r.headers.get("cache-control")!, /no-store/);
    }
    process.env.PHYSCRATIC_PUBLIC_CONTESTS = "1";
    process.env.PHYSCRATIC_CONTEST_PARTICIPATION = "0";
    for (const r of await Promise.all([join(request), submit(request, ctx)])) {
      assert.equal(r.status, 503);
      assert.equal(r.headers.get("retry-after"), "60");
    }
  } finally {
    for (const [i, key] of ["PHYSCRATIC_PUBLIC_CONTESTS", "PHYSCRATIC_CONTEST_PARTICIPATION"].entries()) {
      if (before[i] === undefined) delete process.env[key]; else process.env[key] = before[i];
    }
  }
});
