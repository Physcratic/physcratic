/**
 * Private practice points. Pure rules only, no database and no clock.
 * Points never read or change a contest rating or the individual rating.
 */
export const practiceGoals = [30, 60, 120] as const;
export type PracticeGoal = (typeof practiceGoals)[number];
export const defaultPracticeGoal: PracticeGoal = 30;
export const communityRatingCap = 1800;
export const communityRatingDefault = 500;
/** Awards from one author in 24 hours that still pay in full. */
export const authorDailyAwards = 5;
export const maximumAward = 400;

export type PartEvidence = {
  /** Distinct incorrect answers before the part was first correct. */
  wrongAnswers: number;
  hintsOpened?: number;
  /** The worked solution was opened before the part was correct. */
  solutionOpened?: boolean;
};

export function partScore({ wrongAnswers, hintsOpened = 0, solutionOpened = false }: PartEvidence) {
  if (solutionOpened) return 0;
  return Math.max(0.4, 1 - 0.1 * wrongAnswers) * Math.max(0.5, 1 - 0.2 * hintsOpened);
}

/** Average rating of the five highest rated solves that earned points, or null before five. */
export function studentLevel(earnedRatings: readonly number[]) {
  if (earnedRatings.length < 5) return null;
  const top = [...earnedRatings].sort((a, b) => b - a).slice(0, 5);
  return Math.round(top.reduce((sum, rating) => sum + rating, 0) / 5);
}

/** Full value up to 300 below the level, then a straight line to 20% at 900 below. */
export function levelFactor(rating: number, level: number | null) {
  if (level === null) return 1;
  return Math.min(1, Math.max(0.2, 1 - (level - rating - 300) / 750));
}

export function communityRating(estimate: number | null) {
  return estimate === null || !Number.isFinite(estimate) ? communityRatingDefault : Math.min(communityRatingCap, Math.max(0, Math.round(estimate)));
}

export function awardPoints({ rating, level, parts, authorLimited = false }: {
  rating: number;
  level: number | null;
  parts: readonly PartEvidence[];
  authorLimited?: boolean;
}) {
  if (parts.length === 0) return 0;
  const average = parts.reduce((sum, part) => sum + partScore(part), 0) / parts.length;
  const points = Math.max(10, rating / 10) * levelFactor(rating, level) * average * (authorLimited ? 0.2 : 1);
  // The small offset keeps exact halves from rounding down after binary division.
  return Math.min(maximumAward, Math.round(points + 1e-9));
}

/* Calendar days are plain YYYY-MM-DD text. Comparing dates, not 24 hour gaps, makes clock changes harmless. */
export function localDay(time: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(time);
  const value = (type: string) => parts.find(part => part.type === type)!.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/** The name to store for a browser time zone, or null when it is not one the server knows. */
export function knownTimeZone(value: string) {
  if (value.length > 64 || !/^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+)*$/.test(value) || /^[+-]/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export function addDays(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** The Monday that starts the week of this day. */
export function weekStart(day: string) {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/**
 * Consecutive days with a solved part. The first missed day of a running streak in each Monday to Sunday
 * week is covered. It adds nothing to the count. An unfinished today never breaks the streak.
 */
export function practiceStreak(solvedDays: Iterable<string>, today: string) {
  const days = [...new Set(solvedDays)].sort();
  const solved = new Set(days);
  const covered: string[] = [];
  const last = days.at(-1);
  const end = last && last > today ? last : today;
  let count = 0;
  let next = 0;
  let coveredWeek: string | null = null;
  for (let day = days[0]; day !== undefined && day <= end; day = addDays(day, 1)) {
    if (solved.has(day)) {
      count++;
      continue;
    }
    if (day >= today) continue;
    const week = weekStart(day);
    if (coveredWeek !== week) {
      coveredWeek = week;
      covered.push(day);
      continue;
    }
    count = 0;
    // Nothing to keep alive until the next solved day, so skip the gap.
    while (next < days.length && days[next] <= day) next++;
    if (next === days.length) break;
    day = addDays(days[next], -1);
  }
  return { count, covered, freezeUsed: coveredWeek === weekStart(today) };
}

export type PracticeWeekDay = {
  day: string;
  points: number;
  state: "solved" | "freeze" | "missed" | "today" | "next";
};

/** Monday to Sunday of the current week, in words the card can print. */
export function practiceWeek(days: readonly { day: string; points: number; partsSolved: number }[], today: string): PracticeWeekDay[] {
  const byDay = new Map(days.map(day => [day.day, day]));
  const covered = new Set(practiceStreak(days.filter(day => day.partsSolved > 0).map(day => day.day), today).covered);
  const start = weekStart(today);
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index);
    const saved = byDay.get(day);
    const state = (saved?.partsSolved ?? 0) > 0 ? "solved"
      : covered.has(day) ? "freeze"
      : day === today ? "today"
      : day > today ? "next" : "missed";
    return { day, points: saved?.points ?? 0, state };
  });
}

export type GoalSettings = { dailyGoal: PracticeGoal; previousGoal: PracticeGoal; goalFrom: string | null };

export function goalOn(settings: GoalSettings | null, day: string): PracticeGoal {
  if (!settings) return defaultPracticeGoal;
  return settings.goalFrom !== null && day < settings.goalFrom ? settings.previousGoal : settings.dailyGoal;
}

/** A new goal starts tomorrow. Today keeps the goal it began with. */
export function changeGoal(settings: GoalSettings | null, goal: PracticeGoal, today: string): GoalSettings {
  return { dailyGoal: goal, previousGoal: goalOn(settings, today), goalFrom: addDays(today, 1) };
}

/** The first zone is always accepted. Later changes wait seven days. */
export function mayChangeZone(changedAt: Date | null, now: Date) {
  return changedAt === null || now.getTime() - changedAt.getTime() >= 7 * 86_400_000;
}

/** Streak lengths the after-solve moment marks. */
export const streakMilestones = [1, 3, 7, 14, 30] as const;

export function streakMilestone(count: number) {
  return (streakMilestones as readonly number[]).includes(count) ? count : null;
}
