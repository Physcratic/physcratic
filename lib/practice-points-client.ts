import {
  practiceBadgesSchema, practicePointsPath, practiceProblemSchema, practiceSummarySchema, type PracticeNote, type PracticeSetting,
} from "./practice-points-contracts";
import type { ProblemKey } from "./unified-arena";

export const practiceSummaryKey = (account: string) => [practicePointsPath, account] as const;
export const practiceBadgesKey = (account: string) => [practicePointsPath, account, "badges"] as const;
export const practiceProblemKey = (account: string, key: ProblemKey) => [practicePointsPath, account, key] as const;

async function request(account: string, options: { query?: string; method?: "POST" | "PUT"; body?: unknown } = {}): Promise<unknown> {
  const response = await fetch(practicePointsPath + (options.query ?? ""), {
    method: options.method ?? "GET", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000),
    // A note about opened help should still arrive when the student leaves the page.
    keepalive: options.method === "POST",
    headers: { "X-Practice-Account": account, ...(options.body !== undefined && { "Content-Type": "application/json" }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) throw new Error(`Practice points request failed with ${response.status}.`);
  return response.json();
}

export const readPracticeSummary = async ([, account]: ReturnType<typeof practiceSummaryKey>) =>
  practiceSummarySchema.parse(await request(account));
export const readPracticeBadges = async ([, account]: ReturnType<typeof practiceBadgesKey>) =>
  practiceBadgesSchema.parse(await request(account, { query: "?view=badges" }));
export async function readPracticeProblem([, account, key]: ReturnType<typeof practiceProblemKey>) {
  const problem = practiceProblemSchema.parse(await request(account, { query: `?${new URLSearchParams({ key })}` }));
  if (problem.key !== key) throw new Error("Unexpected practice problem.");
  return problem;
}
export const savePracticeSetting = async (account: string, setting: PracticeSetting) =>
  practiceSummarySchema.parse(await request(account, { method: "PUT", body: setting }));
export const sendPracticeNote = async (account: string, note: PracticeNote) => { await request(account, { method: "POST", body: note }); };
