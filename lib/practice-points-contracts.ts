import { z } from "zod";
import type { ProblemKey } from "./unified-arena";
import { practiceGoals } from "./practice-points";
import { practiceBadgeIds, practiceTopicIds } from "./practice-badges";

export const practicePointsPath = "/api/practice-points";
/** Hint and solution notes and settings share one allowance. */
export const practicePointWritesPerMinute = 60;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.int().nonnegative();
const goal = z.literal([...practiceGoals]);
export const practiceKeySchema = z.string().max(128)
  .regex(/^(?:arena:arena-[a-z0-9]+(?:-[a-z0-9]+)*|authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/)
  .transform(value => value as ProblemKey);
const part = z.string().max(100).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);

export const practiceNoteSchema = z.union([
  z.strictObject({ key: practiceKeySchema, opened: z.literal("hint"), part, count: z.int().min(1).max(100) }),
  /** Without a part, the whole worked solution. */
  z.strictObject({ key: practiceKeySchema, opened: z.literal("solution"), part: part.optional() }),
]);
export type PracticeNote = z.input<typeof practiceNoteSchema>;
export const practiceSettingSchema = z.union([
  z.strictObject({ dailyGoal: goal }),
  z.strictObject({ timeZone: z.string().min(1).max(64) }),
]);
export type PracticeSetting = z.input<typeof practiceSettingSchema>;

export const practiceSummarySchema = z.strictObject({
  total: count,
  streak: count,
  freezeUsed: z.boolean(),
  today: z.strictObject({ day, points: count, goal }),
  /** The goal that starts tomorrow, when it differs from today's. */
  nextGoal: goal.nullable(),
  week: z.array(z.strictObject({ day, points: count, state: z.enum(["solved", "freeze", "missed", "today", "next"]) })).length(7),
  timeZone: z.string(),
  zoneMayChange: z.boolean(),
});
export type PracticeSummary = z.infer<typeof practiceSummarySchema>;

export const practiceProblemSchema = z.strictObject({
  key: practiceKeySchema,
  award: z.strictObject({
    points: count, hintsOpened: count, solutionOpened: z.boolean(), authorLimited: z.boolean(),
  }).nullable(),
  /** Points left for a first solve with no further mistakes. Null when the problem cannot earn any. */
  available: count.nullable(),
  zoneMayChange: z.boolean(),
  timeZone: z.string(),
  /** Practice badges earned so far. Private to the student, so a change after a save can say what is new. */
  badges: z.array(z.enum(practiceBadgeIds)).max(practiceBadgeIds.length),
});
export type PracticeProblem = z.infer<typeof practiceProblemSchema>;

/** Private badge progress for Settings. Never part of a public profile or the showcase. */
export const practiceBadgesSchema = z.strictObject({
  badges: z.array(z.strictObject({ id: z.enum(practiceBadgeIds), earned: z.boolean(), value: count, threshold: z.int().positive() })).length(practiceBadgeIds.length),
  topics: z.array(z.strictObject({ id: z.enum(practiceTopicIds), solved: count })).length(practiceTopicIds.length),
});
export type PracticeBadges = z.infer<typeof practiceBadgesSchema>;

const points = (value: number) => `${value.toLocaleString("en-US")} ${value === 1 ? "point" : "points"}`;

/** The line under the title of a problem that can earn points. */
export function practicePointsLine({ award, available }: Pick<PracticeProblem, "award" | "available">): string | null {
  if (!award) {
    if (available === null) return null;
    return available > 0 ? `${points(available)} for a first solve` : "No points left for this problem, because the solution was opened first.";
  }
  if (award.points === 0) {
    return award.solutionOpened ? "Solved. No points, because the solution was opened first." : "Solved. No points this time.";
  }
  const help = [
    award.hintsOpened > 0 && (award.hintsOpened === 1 ? "one hint used" : `${award.hintsOpened} hints used`),
    award.solutionOpened && "the solution opened for some parts",
  ].filter(Boolean).join(" and ");
  return `Solved. ${points(award.points)}${help ? `, with ${help}` : ""}.${award.authorLimited ? " Points are lower after five problems by the same author in a day." : ""}`;
}
export const practicePointsCopy = {
  hint: "A hint lowers the points for this part.",
  solution: "Opening the worked solution removes the points for parts you have not solved.",
  partSolution: "Opening this removes the points for this part, unless you have solved it.",
} as const;
