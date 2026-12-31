"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  practiceBadgesKey, practiceProblemKey, practiceSummaryKey, readPracticeBadges, readPracticeProblem, readPracticeSummary, savePracticeSetting, sendPracticeNote,
} from "@/lib/practice-points-client";
import { practicePointsPath, type PracticeNote } from "@/lib/practice-points-contracts";
import { streakMilestone } from "@/lib/practice-points";
import { solveEvents, todaySolved, type MomentState } from "@/lib/practice-points-moment";
import type { ProblemKey } from "@/lib/unified-arena";
import { newPracticeBadges, type PracticeBadgeId } from "@/lib/practice-badges";

/** Stores the browser's time zone once it is known. The server accepts a change at most once every seven days. */
function useTimeZone(account: string | undefined, saved: { timeZone: string; zoneMayChange: boolean } | undefined) {
  const { mutate } = useSWRConfig();
  const tried = useRef<string | null>(null);
  const current = saved?.timeZone, open = saved?.zoneMayChange;
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!account || !open || !zone || zone === current || tried.current === account) return;
    tried.current = account;
    savePracticeSetting(account, { timeZone: zone })
      .then(summary => mutate(practiceSummaryKey(account), summary, { revalidate: false }))
      .catch(() => { /* The day stays on the saved zone and the next visit tries again. */ });
  }, [account, current, open, mutate]);
}

export function usePracticeSummary(account: string | undefined) {
  const summary = useSWR(account ? practiceSummaryKey(account) : null, readPracticeSummary, { shouldRetryOnError: false });
  useTimeZone(account, summary.data);
  return summary;
}

/** Private badge progress for Settings. */
export function usePracticeBadges(account: string | undefined) {
  return useSWR(account ? practiceBadgesKey(account) : null, readPracticeBadges, { shouldRetryOnError: false });
}

/**
 * Badges that appeared while this problem was open, so the page can say so once after the solve. The first answer from
 * the server is the starting point, so badges earned earlier never show here.
 */
function useNewBadges(account: string | undefined, earned: readonly string[] | undefined) {
  const start = useRef<{ account: string; earned: readonly string[] } | null>(null);
  const [fresh, setFresh] = useState<PracticeBadgeId[]>([]);
  useEffect(() => {
    if (!account || !earned) return;
    if (start.current?.account !== account) {
      start.current = { account, earned };
      setFresh([]);
      return;
    }
    const added = newPracticeBadges(start.current.earned, earned);
    if (added.length) setFresh(added);
  }, [account, earned]);
  return fresh;
}

/** The private score state of one problem. `account` is the signed-in verified student, or undefined to do nothing. */
export function useProblemPoints(problemKey: ProblemKey, account: string | undefined) {
  const { data } = useSWR(account ? practiceProblemKey(account, problemKey) : null, readPracticeProblem, { shouldRetryOnError: false });
  const { mutate } = useSWRConfig();
  useTimeZone(account, data);
  const sent = useRef(new Set<string>());
  /** Says that help was opened. It never delays the help, and a failure is silent. */
  const note = useCallback((opened: { opened: "hint"; part: string; count: number } | { opened: "solution"; part?: string }) => {
    if (!account) return;
    const body: PracticeNote = { key: problemKey, ...opened }, id = JSON.stringify([account, body]);
    if (sent.current.has(id)) return;
    sent.current.add(id);
    sendPracticeNote(account, body)
      .then(() => mutate(practiceProblemKey(account, problemKey)))
      .catch(() => { sent.current.delete(id); });
  }, [account, problemKey, mutate]);
  const newBadges = useNewBadges(account, data?.badges);
  return { data, note, newBadges, earning: Boolean(data && !data.award && data.available) };
}
export type ProblemPoints = ReturnType<typeof useProblemPoints>;

/** Matches every practice point read of one account, for a refresh after a saved answer. */
export const isPracticePointsKey = (key: unknown, account: string) => Array.isArray(key) && key[0] === practicePointsPath && key[1] === account;

export type SolveMoment = { kind: "solved" | "part"; milestone: number | null; id: number };
const milestoneStorageKey = "physcratic-practice-milestone";

/** A milestone shows once per account and day on this device. Blocked storage only means it may show again. */
function unseenMilestone(account: string, day: string, streak: number) {
  const milestone = streakMilestone(streak), mark = `${account}:${day}`;
  if (milestone === null) return null;
  try {
    if (localStorage.getItem(milestoneStorageKey) === mark) return null;
    localStorage.setItem(milestoneStorageKey, mark);
  } catch { /* Shown anyway. */ }
  return milestone;
}

/**
 * The after-solve moment. It reads the same keys the problem line and the Lobby card read, and waits until both
 * refreshes after a save are back, so it shows only what the server stored. A failed read opens nothing.
 */
export function useSolveMoment(account: string | undefined, problemKey: ProblemKey) {
  const options = { shouldRetryOnError: false };
  const problem = useSWR(account ? practiceProblemKey(account, problemKey) : null, readPracticeProblem, options);
  const summary = useSWR(account ? practiceSummaryKey(account) : null, readPracticeSummary, options);
  const award = problem.data ? problem.data.award !== null : undefined;
  const today = summary.data ? todaySolved(summary.data) : undefined;
  const seen = useRef<MomentState>({});
  const found = useRef({ solved: false, part: false });
  const [moment, setMoment] = useState<SolveMoment | null>(null);
  useEffect(() => {
    seen.current = {};
    found.current = { solved: false, part: false };
    setMoment(null);
  }, [account, problemKey]);
  useEffect(() => {
    const events = solveEvents(seen.current, { award, today });
    if (award !== undefined) seen.current.award = award;
    if (today !== undefined) seen.current.today = today;
    found.current.solved ||= events.solved;
    found.current.part ||= events.firstPartToday;
    if (!account || !(found.current.solved || found.current.part) || problem.isValidating || summary.isValidating) return;
    const data = summary.data;
    const milestone = found.current.part && data ? unseenMilestone(account, data.today.day, data.streak) : null;
    setMoment({ kind: found.current.solved ? "solved" : "part", milestone, id: Date.now() });
    found.current = { solved: false, part: false };
  }, [account, award, today, problem.isValidating, summary.isValidating, summary.data]);
  const close = useCallback(() => setMoment(null), []);
  return { moment, close, award: problem.data?.award ?? null, summary: summary.data };
}
