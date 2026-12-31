import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { achievementDefinitions, achievementIdSchema, badgeIdSchema, showcaseSchema } from "./community/achievements";
import { addDays, practiceStreak } from "./practice-points";
import {
  awardCounts, badgeProgressText, bestPracticeStreak, earnedPracticeBadges, mainTopics, newBadgeMessage, newPracticeBadges,
  practiceBadgeDefinitions, practiceBadgeFacts, practiceBadgeIds, practiceBadgeStates, practiceTopicIds, type BadgeAward,
} from "./practice-badges";
import { practiceBadgesSchema, practiceProblemSchema } from "./practice-points-contracts";

const run = (start: string, length: number) => Array.from({ length }, (_, index) => addDays(start, index));
const award = (value: Partial<BadgeAward> = {}): BadgeAward => ({ rating: 1200, points: 50, solutionOpened: false, topics: ["Mechanics"], ...value });
const facts = (awards: BadgeAward[], solvedDays: string[] = []) => practiceBadgeFacts({ awards, solvedDays });
const state = (id: string, awards: BadgeAward[], days: string[] = []) => practiceBadgeStates(facts(awards, days)).find(badge => badge.id === id)!;
const repeat = (count: number, value: Partial<BadgeAward> = {}) => Array.from({ length: count }, () => award(value));

test("the eight badges have the approved plain names and keep the seven community badges as they are", () => {
  assert.deepEqual(practiceBadgeDefinitions.map(badge => badge.name),
    ["7-day streak", "30-day streak", "100-day streak", "10 solved", "50 solved", "100 solved", "Tough Ten", "All Rounder"]);
  assert.deepEqual(achievementDefinitions.map(badge => badge.name),
    ["First Spark", "Problem Weaver", "Equation Architect", "Master Problem Setter", "First Breakthrough", "Persistent Solver", "Olympiad Pathfinder"]);
  for (const badge of practiceBadgeDefinitions) assert.doesNotMatch(badge.name + badge.description, /[\u2013\u2014;\u00b7\u2022]/);
});

test("streak badges use the best streak ever, so a broken streak keeps them", () => {
  assert.equal(bestPracticeStreak([]), 0);
  assert.equal(bestPracticeStreak(["2026-12-21", "2026-12-21"]), 1);
  // Monday 21 December to Sunday 27 December, then a long break.
  const week = run("2026-12-21", 7);
  assert.equal(bestPracticeStreak(week), 7);
  assert.equal(bestPracticeStreak([...week, "2027-02-01"]), 7);
  assert.equal(state("practice-streak-7", [], [...week, "2027-02-01"]).earned, true);
  assert.equal(state("practice-streak-7", [], run("2026-12-21", 6)).earned, false);
  assert.equal(badgeProgressText(state("practice-streak-30", [], run("2026-12-21", 23))), "23 of 30");
  assert.equal(state("practice-streak-100", [], run("2026-01-01", 100)).earned, true);
  assert.equal(state("practice-streak-100", [], run("2026-01-01", 99)).earned, false);
});

test("a covered missed day keeps the streak alive but adds nothing, and a second miss that week breaks it", () => {
  // Thursday 24 December missed and covered.
  const covered = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"];
  assert.equal(bestPracticeStreak(covered), 7);
  // Two misses in one week: the streak starts again from the 26th.
  assert.equal(bestPracticeStreak(["2026-12-21", "2026-12-22", "2026-12-24", "2026-12-26", "2026-12-27"]), 3);
});

test("the best streak matches the highest daily count of the live streak rule", () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let round = 0; round < 200; round++) {
    const days = run("2026-01-05", 90).filter(() => random() < 0.75);
    const expected = Math.max(0, ...days.map(day => practiceStreak(days.filter(item => item <= day), day).count));
    assert.equal(bestPracticeStreak(days), expected, days.join(","));
  }
});

test("solved badges count distinct solves that earned points, without the solution opened first", () => {
  assert.equal(awardCounts({ points: 0, solutionOpened: false }), false);
  assert.equal(awardCounts({ points: 40, solutionOpened: true }), false);
  assert.equal(awardCounts({ points: 40, solutionOpened: false }), true);
  const opened = repeat(5, { solutionOpened: true, points: 20 }), zero = repeat(5, { points: 0 });
  assert.equal(state("practice-solved-10", [...repeat(9), ...opened, ...zero]).earned, false);
  assert.equal(state("practice-solved-10", repeat(10)).earned, true);
  assert.equal(badgeProgressText(state("practice-solved-50", repeat(23))), "23 of 50");
  assert.equal(state("practice-solved-50", repeat(50)).earned, true);
  assert.equal(state("practice-solved-100", repeat(99)).earned, false);
  assert.equal(state("practice-solved-100", repeat(100)).earned, true);
});

test("Tough Ten needs 10 solves rated 2000 or higher without the solution opened first", () => {
  assert.equal(state("practice-tough-10", repeat(9, { rating: 2000 })).earned, false);
  assert.equal(state("practice-tough-10", [...repeat(9, { rating: 2400 }), award({ rating: 1999 })]).earned, false);
  assert.equal(state("practice-tough-10", [...repeat(9, { rating: 2400 }), award({ rating: 2100, solutionOpened: true })]).earned, false);
  assert.equal(state("practice-tough-10", [...repeat(9, { rating: 2400 }), award({ rating: 2000 })]).earned, true);
});

test("All Rounder needs 5 counted solves in each of the six main topics", () => {
  assert.deepEqual(mainTopics(["Modern physics", "Electricity", "mechanics", "Energy", 4, "Optics", "Optics"]),
    ["mechanics", "electromagnetism", "optics", "modern-physics"]);
  assert.deepEqual(mainTopics(null), []);
  const labels = ["Mechanics", "Electromagnetism", "Waves", "Thermodynamics", "Optics", "Modern physics"];
  const all = labels.flatMap(topic => repeat(5, { topics: [topic] }));
  assert.equal(state("practice-all-rounder", all).earned, true);
  assert.equal(badgeProgressText(state("practice-all-rounder", all.slice(1))), "5 of 6");
  // An opened solution never counts, so optics drops to four.
  const opened = all.map((item, index) => index === 20 ? { ...item, solutionOpened: true } : item);
  assert.equal(state("practice-all-rounder", opened).earned, false);
  // A community problem tagged with two topics counts for both.
  const both = [...labels.slice(0, 4).flatMap(topic => repeat(5, { topics: [topic] })), ...repeat(5, { topics: ["Optics", "Modern"] })];
  assert.equal(state("practice-all-rounder", both).earned, true);
  assert.deepEqual(Object.keys(facts([]).topics), practiceTopicIds);
});

test("one short message names only the badges that are new", () => {
  assert.deepEqual(newPracticeBadges([], []), []);
  assert.deepEqual(newPracticeBadges(["practice-solved-10"], ["practice-solved-10", "practice-streak-7"]), ["practice-streak-7"]);
  assert.equal(newBadgeMessage([]), null);
  assert.equal(newBadgeMessage(["practice-solved-10"]), "New badge: 10 solved. See your badges in Settings.");
  assert.equal(newBadgeMessage(["practice-streak-7", "practice-solved-10", "practice-tough-10"]),
    "New badges: 7-day streak, 10 solved and Tough Ten. See your badges in Settings.");
  const earned = earnedPracticeBadges(facts(repeat(10, { rating: 2200 }), run("2026-12-21", 7)));
  assert.deepEqual(earned, ["practice-streak-7", "practice-solved-10", "practice-tough-10"]);
});

test("practice badges are never showcase options, so a public profile can never carry one", () => {
  for (const id of practiceBadgeIds) {
    assert.equal(achievementIdSchema.safeParse(id).success, false, id);
    assert.equal(badgeIdSchema.safeParse(id).success, false, id);
    assert.equal(showcaseSchema.safeParse({ selectedIds: [id] }).success, false, id);
  }
  assert.equal(showcaseSchema.safeParse({ selectedIds: ["first-spark"] }).success, true);
});

test("public profile code never reads practice badges or practice tables", async () => {
  for (const file of ["lib/community/achievements-api.ts", "lib/community/achievements.ts", "lib/community/profile-api.ts",
    "app/u/[handle]/page.tsx", "components/community/profile-card.tsx", "components/community/achievement-badge.tsx",
    "components/community/achievement-settings.tsx"]) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /practice-badges|practice_point|practiceBadge/, file);
  }
  // The badge read stays behind the signed-in practice points API, which refuses requests without the account header.
  const api = await readFile("lib/practice-points-api.ts", "utf8");
  assert.match(api, /x-practice-account/);
  assert.match(api, /"Cache-Control": "private, no-store"/);
});

test("the private contracts accept the badge states and refuse unknown ids", () => {
  const value = facts(repeat(23), run("2026-12-21", 3));
  const parsed = practiceBadgesSchema.parse({ badges: practiceBadgeStates(value), topics: practiceTopicIds.map(id => ({ id, solved: value.topics[id] })) });
  assert.equal(parsed.badges.find(badge => badge.id === "practice-solved-50")!.value, 23);
  const problem = { key: "arena:arena-mind-the-gap", award: null, available: 40, zoneMayChange: false, timeZone: "UTC" };
  assert.equal(practiceProblemSchema.safeParse({ ...problem, badges: ["practice-solved-10"] }).success, true);
  assert.equal(practiceProblemSchema.safeParse({ ...problem, badges: ["first-spark"] }).success, false);
});
