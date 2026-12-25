import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays, awardPoints, changeGoal, communityRating, goalOn, knownTimeZone, levelFactor, localDay, mayChangeZone, partScore,
  practiceStreak, practiceWeek, studentLevel, weekStart,
} from "./practice-points";

const beginner = 700, strong = 2000;
const one = (rating: number, level: number | null, wrongAnswers: number, hintsOpened = 0) =>
  awardPoints({ rating, level, parts: [{ wrongAnswers, hintsOpened }] });

test("the approved worked examples hold for 0, 1 and 3 wrong answers", () => {
  const table: [number, number, number[], number[]][] = [
    [900, beginner, [90, 81, 63], [72, 65, 50]],
    [900, strong, [18, 16, 13], [14, 13, 10]],
    [1200, beginner, [120, 108, 84], [96, 86, 67]],
    [1200, strong, [40, 36, 28], [32, 29, 22]],
    [1800, beginner, [180, 162, 126], [144, 130, 101]],
    [1800, strong, [180, 162, 126], [144, 130, 101]],
  ];
  for (const [rating, level, plain, hinted] of table) {
    assert.deepEqual([0, 1, 3].map(wrong => one(rating, level, wrong)), plain, `${rating} at ${level}`);
    assert.deepEqual([0, 1, 3].map(wrong => one(rating, level, wrong, 1)), hinted, `${rating} at ${level} with a hint`);
    assert.equal(awardPoints({ rating, level, parts: [{ wrongAnswers: 0, solutionOpened: true }] }), 0);
  }
});

test("each part is scored on its own and the problem pays the average", () => {
  assert.equal(awardPoints({ rating: 1200, level: beginner, parts: [{ wrongAnswers: 0 }, { wrongAnswers: 1, hintsOpened: 2 }] }), 92);
  assert.equal(awardPoints({ rating: 1200, level: beginner, parts: [{ wrongAnswers: 0 }, { wrongAnswers: 0, solutionOpened: true }] }), 60);
  assert.equal(awardPoints({ rating: 1200, level: beginner, parts: [] }), 0);
});

test("wrong answers and hints have a floor", () => {
  assert.equal(partScore({ wrongAnswers: 6 }), partScore({ wrongAnswers: 600 }));
  assert.equal(partScore({ wrongAnswers: 600 }), 0.4);
  assert.equal(partScore({ wrongAnswers: 0, hintsOpened: 3 }), 0.5);
  assert.equal(partScore({ wrongAnswers: 0, hintsOpened: 30 }), 0.5);
});

test("small ratings, large ratings and the author limit stay in range", () => {
  assert.equal(one(0, null, 0), 10);
  assert.equal(one(4000, null, 0), 400);
  assert.equal(one(9000, null, 0), 400);
  assert.equal(awardPoints({ rating: 1200, level: null, parts: [{ wrongAnswers: 0 }], authorLimited: true }), 24);
  assert.deepEqual([null, Number.NaN, -5, 1200.4, 2600].map(communityRating), [500, 500, 0, 1200, 1800]);
});

test("the level starts after five solves that earned points", () => {
  assert.equal(studentLevel([1800, 1800, 1800, 1800]), null);
  assert.equal(studentLevel([500, 1000, 1100, 1200, 1300, 1400]), 1200);
  assert.deepEqual([null, 1200, 1500, 2100, 5000].map(level => levelFactor(1200, level)), [1, 1, 1, 0.2, 0.2]);
  assert.ok(Math.abs(levelFactor(1200, 1875) - 0.5) < 1e-12);
});

// 21 December 2026 is a Monday.
test("weeks start on Monday across a year end", () => {
  assert.equal(weekStart("2026-12-21"), "2026-12-21");
  assert.equal(weekStart("2026-12-27"), "2026-12-21");
  assert.equal(weekStart("2027-01-01"), "2026-12-28");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});

test("an unfinished today keeps the streak and a solved today adds to it", () => {
  assert.deepEqual(practiceStreak([], "2026-12-22"), { count: 0, covered: [], freezeUsed: false });
  assert.equal(practiceStreak(["2026-12-21"], "2026-12-22").count, 1);
  assert.equal(practiceStreak(["2026-12-21", "2026-12-22", "2026-12-22"], "2026-12-22").count, 2);
});

test("the first missed day in a week is covered and the second ends the streak", () => {
  const first = practiceStreak(["2026-12-21", "2026-12-22", "2026-12-24"], "2026-12-25");
  assert.deepEqual(first, { count: 3, covered: ["2026-12-23"], freezeUsed: true });
  const second = practiceStreak(["2026-12-21", "2026-12-23", "2026-12-25"], "2026-12-25");
  assert.deepEqual(second, { count: 1, covered: ["2026-12-22"], freezeUsed: true });
  assert.equal(practiceStreak(["2026-12-21"], "2026-12-24").count, 0);
});

test("each week has its own freeze and it never carries over", () => {
  const sundayAndMonday = practiceStreak(["2026-12-19", "2026-12-22"], "2026-12-22");
  assert.deepEqual(sundayAndMonday, { count: 2, covered: ["2026-12-20", "2026-12-21"], freezeUsed: true });
  const perfectWeek = Array.from({ length: 7 }, (_, index) => addDays("2026-12-14", index));
  assert.equal(practiceStreak([...perfectWeek, "2026-12-24"], "2026-12-24").count, 1);
  assert.equal(practiceStreak(perfectWeek, "2026-12-21").freezeUsed, false);
});

test("missed days before a streak starts do not use the freeze", () => {
  const result = practiceStreak(["2026-01-05", "2026-12-24", "2026-12-26"], "2026-12-26");
  assert.deepEqual(result, { count: 2, covered: ["2026-01-06", "2026-12-25"], freezeUsed: true });
});

test("a later zone that moves today back keeps the saved day", () => {
  assert.equal(practiceStreak(["2026-12-21", "2026-12-22"], "2026-12-21").count, 2);
  assert.equal(practiceStreak(["2026-12-20", "2026-12-22"], "2026-12-21").count, 2);
});

test("the week row names every day", () => {
  const day = (date: string, points: number, partsSolved = 1) => ({ day: date, points, partsSolved });
  const week = practiceWeek([day("2026-12-21", 60), day("2026-12-22", 0), day("2026-12-24", 90), day("2026-12-26", 40, 0)], "2026-12-26");
  assert.deepEqual(week.map(item => [item.day.slice(-2), item.points, item.state]), [
    ["21", 60, "solved"], ["22", 0, "solved"], ["23", 0, "freeze"], ["24", 90, "solved"],
    ["25", 0, "missed"], ["26", 40, "today"], ["27", 0, "next"],
  ]);
});

test("the server clock and the stored zone set the day, clock changes included", () => {
  const time = new Date("2026-12-22T23:30:00Z");
  assert.equal(localDay(time, "UTC"), "2026-12-22");
  assert.equal(localDay(time, "Asia/Jakarta"), "2026-12-23");
  assert.equal(localDay(time, "America/Los_Angeles"), "2026-12-22");
  // Lisbon had a 23 hour day on 29 March 2026.
  assert.equal(localDay(new Date("2026-03-28T23:59:00Z"), "Europe/Lisbon"), "2026-03-28");
  assert.equal(localDay(new Date("2026-03-29T22:59:00Z"), "Europe/Lisbon"), "2026-03-29");
  assert.equal(localDay(new Date("2026-03-29T23:00:00Z"), "Europe/Lisbon"), "2026-03-30");
  assert.equal(knownTimeZone("Asia/Jakarta"), "Asia/Jakarta");
  for (const invalid of ["", "Mars/Olympus", "+07:00", "Asia/Jakarta'", "a".repeat(65), "+0700"]) assert.equal(knownTimeZone(invalid), null, invalid);
});

test("a new goal starts the next day and changing it twice keeps today", () => {
  assert.equal(goalOn(null, "2026-12-22"), 30);
  const first = changeGoal(null, 120, "2026-12-22");
  assert.deepEqual([goalOn(first, "2026-12-22"), goalOn(first, "2026-12-23")], [30, 120]);
  const second = changeGoal(first, 60, "2026-12-22");
  assert.deepEqual([goalOn(second, "2026-12-22"), goalOn(second, "2026-12-23")], [30, 60]);
  assert.equal(goalOn(changeGoal(second, 30, "2026-12-24"), "2026-12-24"), 60);
});

test("the zone changes at most once in seven days", () => {
  const changed = new Date("2026-12-01T10:00:00Z");
  assert.equal(mayChangeZone(null, changed), true);
  assert.equal(mayChangeZone(changed, new Date("2026-12-08T09:59:59Z")), false);
  assert.equal(mayChangeZone(changed, new Date("2026-12-08T10:00:00Z")), true);
});
