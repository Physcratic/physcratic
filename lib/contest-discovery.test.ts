import assert from "node:assert/strict";
import test from "node:test";
import { groupPublishedContests, moveContestProblem } from "./contest-discovery";
import { localCompetitionPreviewAllowed } from "./local-competition-preview";
import { formatContestDuration } from "./contest-contracts";
import type { PublishedContest } from "./dashboard-data";

test("local competition browsing always stays off in production", () => {
  for (const environment of [undefined, "test", "production", "development"])
    for (const flag of [undefined, "true", "0", "1"])
      assert.equal(localCompetitionPreviewAllowed(environment, flag), environment === "development" && flag === "1");
});

test("contest discovery moves events at exact start and exclusive close boundaries without mutating input", () => {
  const now = Date.parse("2026-12-06T10:00:00Z");
  const make = (id: string, offset: number, durationMinutes = 60): PublishedContest => ({ id, name: id, description: "Synthetic", startsAt: new Date(now + offset).toISOString(), durationMinutes, rated: false, registrationOpen: true, problemIds: [], creators: [], participants: 0, registered: false });
  const contests = [make("future-later", 60000), make("closed", -3600000), make("just-live", 0), make("future-first", 1), make("closes-first", -3599999), make("older", -7200000)];
  const original = contests.map(c => c.id);
  const groups = groupPublishedContests(contests, now);
  assert.deepEqual(groups.live.map(c => c.id), ["closes-first", "just-live"]);
  assert.deepEqual(groups.upcoming.map(c => c.id), ["future-first", "future-later"]);
  assert.deepEqual(groups.past.map(c => c.id), ["closed", "older"]);
  assert.deepEqual(contests.map(c => c.id), original);
});

test("problem ordering stays a permutation and ignores invalid moves", () => {
  const original = ["a", "b", "c"];
  assert.deepEqual(moveContestProblem(original, "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveContestProblem(original, "b", 1), ["a", "c", "b"]);
  for (const [id, direction] of [["a", -1], ["c", 1], ["missing", 1]] as const) assert.deepEqual(moveContestProblem(original, id, direction), original);
  assert.deepEqual(original, ["a", "b", "c"]);
});

test("contest duration copy handles singular units", () => {
  assert.equal(formatContestDuration(1440), "1 day");
  assert.equal(formatContestDuration(60), "1 hour");
  assert.equal(formatContestDuration(1), "1 minute");
  assert.equal(formatContestDuration(120), "2 hours");
  assert.equal(formatContestDuration(10080), "7 days");
});
