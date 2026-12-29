/**
 * Private practice badges. Pure rules only, worked out from practice point awards and streak days.
 * They are not showcase options and never appear on a public profile.
 */
import { addDays, weekStart } from "./practice-points";
import { canonicalPhysicsTagId, physicsTopics } from "./physics-taxonomy";

export type PracticeTopicId = (typeof physicsTopics)[number]["id"];
export const practiceTopicIds = physicsTopics.map(topic => topic.id) as PracticeTopicId[];
/** Solves needed in each main topic for All Rounder. */
export const topicTarget = 5;
/** Lowest problem rating that counts for Tough Ten. */
export const toughRating = 2000;

export const practiceBadgeDefinitions = [
  { id: "practice-streak-7", name: "7-day streak", family: "streak", threshold: 7, description: "Solve at least one part on 7 days in a row. Your best streak counts." },
  { id: "practice-streak-30", name: "30-day streak", family: "streak", threshold: 30, description: "Solve at least one part on 30 days in a row. Your best streak counts." },
  { id: "practice-streak-100", name: "100-day streak", family: "streak", threshold: 100, description: "Solve at least one part on 100 days in a row. Your best streak counts." },
  { id: "practice-solved-10", name: "10 solved", family: "solved", threshold: 10, description: "Solve 10 different problems that earn points." },
  { id: "practice-solved-50", name: "50 solved", family: "solved", threshold: 50, description: "Solve 50 different problems that earn points." },
  { id: "practice-solved-100", name: "100 solved", family: "solved", threshold: 100, description: "Solve 100 different problems that earn points." },
  { id: "practice-tough-10", name: "Tough Ten", family: "tough", threshold: 10, description: `Solve 10 problems rated ${toughRating} or higher.` },
  { id: "practice-all-rounder", name: "All Rounder", family: "topics", threshold: practiceTopicIds.length, description: `Solve ${topicTarget} problems in each of the six main topics.` },
] as const;
export type PracticeBadgeId = (typeof practiceBadgeDefinitions)[number]["id"];
export type PracticeBadgeFamily = (typeof practiceBadgeDefinitions)[number]["family"];
export const practiceBadgeIds = practiceBadgeDefinitions.map(badge => badge.id) as PracticeBadgeId[];

/** One saved award, with the main topics of the problem version that was solved. */
export type BadgeAward = { rating: number; points: number; solutionOpened: boolean; topics: readonly string[] };

/** Same rule as the points: a solve counts only when it earned points and the solution was not opened first. */
export const awardCounts = (award: Pick<BadgeAward, "points" | "solutionOpened">) => award.points > 0 && !award.solutionOpened;

/** The main topic ids in a list of stored topic labels or ids, once each. Unknown and method tags are dropped. */
export function mainTopics(values: unknown): PracticeTopicId[] {
  if (!Array.isArray(values)) return [];
  const found = new Set<PracticeTopicId>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const id = canonicalPhysicsTagId(value, "topic");
    if (id && (practiceTopicIds as string[]).includes(id)) found.add(id as PracticeTopicId);
  }
  return practiceTopicIds.filter(id => found.has(id));
}

/**
 * The longest streak ever, with the same rule as practiceStreak: the first missed day of each Monday to Sunday week
 * is covered and adds nothing. Equal to the highest count practiceStreak gave at the end of any solved day.
 */
export function bestPracticeStreak(solvedDays: Iterable<string>) {
  const days = [...new Set(solvedDays)].sort();
  const last = days.at(-1);
  if (last === undefined) return 0;
  const solved = new Set(days);
  let best = 0, count = 0, next = 0;
  let coveredWeek: string | null = null;
  for (let day = days[0]; day <= last; day = addDays(day, 1)) {
    if (solved.has(day)) {
      best = Math.max(best, ++count);
      continue;
    }
    const week = weekStart(day);
    if (coveredWeek !== week) {
      coveredWeek = week;
      continue;
    }
    count = 0;
    // A day before the last solved day was missed, so a later solved day exists. Skip the gap.
    while (days[next] <= day) next++;
    day = addDays(days[next], -1);
  }
  return best;
}

export type PracticeBadgeFacts = { bestStreak: number; solved: number; tough: number; topics: Record<PracticeTopicId, number> };

export function practiceBadgeFacts({ awards, solvedDays }: { awards: readonly BadgeAward[]; solvedDays: Iterable<string> }): PracticeBadgeFacts {
  const counted = awards.filter(awardCounts);
  const topics = Object.fromEntries(practiceTopicIds.map(id => [id, 0])) as Record<PracticeTopicId, number>;
  for (const award of counted) for (const id of mainTopics(award.topics)) topics[id]++;
  return {
    bestStreak: bestPracticeStreak(solvedDays),
    solved: counted.length,
    tough: counted.filter(award => award.rating >= toughRating).length,
    topics,
  };
}

/** How far a badge has come, on the same scale as its threshold. */
export function badgeValue(family: PracticeBadgeFamily, facts: PracticeBadgeFacts) {
  switch (family) {
    case "streak": return facts.bestStreak;
    case "solved": return facts.solved;
    case "tough": return facts.tough;
    case "topics": return practiceTopicIds.filter(id => facts.topics[id] >= topicTarget).length;
  }
}

export type PracticeBadgeState = { id: PracticeBadgeId; earned: boolean; value: number; threshold: number };

export function practiceBadgeStates(facts: PracticeBadgeFacts): PracticeBadgeState[] {
  return practiceBadgeDefinitions.map(badge => {
    const value = badgeValue(badge.family, facts);
    return { id: badge.id, earned: value >= badge.threshold, value: Math.min(value, badge.threshold), threshold: badge.threshold };
  });
}

export const earnedPracticeBadges = (facts: PracticeBadgeFacts) => practiceBadgeStates(facts).filter(badge => badge.earned).map(badge => badge.id);

export const practiceBadgeName = (id: PracticeBadgeId) => practiceBadgeDefinitions.find(badge => badge.id === id)!.name;

/** Badges in `after` that were not in `before`, in definition order. */
export function newPracticeBadges(before: readonly string[], after: readonly string[]): PracticeBadgeId[] {
  return practiceBadgeIds.filter(id => after.includes(id) && !before.includes(id));
}

/** The one short line shown after a solve that earned badges. */
export function newBadgeMessage(ids: readonly PracticeBadgeId[]): string | null {
  if (ids.length === 0) return null;
  const names = ids.map(practiceBadgeName);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `New badge${ids.length === 1 ? "" : "s"}: ${list}. See your badges in Settings.`;
}

/** Progress in words, for example "23 of 50". */
export function badgeProgressText(state: Pick<PracticeBadgeState, "earned" | "value" | "threshold">) {
  return state.earned ? "Earned" : `${state.value} of ${state.threshold}`;
}
