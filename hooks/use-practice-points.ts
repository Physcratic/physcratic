"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  practiceBadgesKey, practiceProblemKey, practiceSummaryKey, readPracticeBadges, readPracticeProblem, readPracticeSummary, savePracticeSetting, sendPracticeNote,
} from "@/lib/practice-points-client";
import { practicePointsPath, type PracticeNote } from "@/lib/practice-points-contracts";
import type { ProblemKey } from "@/lib/unified-arena";
import { newPracticeBadges, type PracticeBadgeId } from "@/lib/practice-badges";
import { warnBeforeSolution } from "@/lib/solution-warning";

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
  // A solution opened on this page. The server answer catches up after the note, and this keeps the warning to once.
  const [solutionOpened, setSolutionOpened] = useState<string | null>(null);
  /** Says that help was opened. It never delays the help, and a failure is silent. */
  const note = useCallback((opened: { opened: "hint"; part: string; count: number } | { opened: "solution"; part?: string }) => {
    if (!account) return;
    if (opened.opened === "solution") setSolutionOpened(`${account}:${problemKey}`);
    const body: PracticeNote = { key: problemKey, ...opened }, id = JSON.stringify([account, body]);
    if (sent.current.has(id)) return;
    sent.current.add(id);
    sendPracticeNote(account, body)
      .then(() => mutate(practiceProblemKey(account, problemKey)))
      .catch(() => { sent.current.delete(id); });
  }, [account, problemKey, mutate]);
  const newBadges = useNewBadges(account, data?.badges);
  const warnSolution = warnBeforeSolution({
    // Pages pass an account only to a verified signed-in student with practice points on.
    signedIn: Boolean(account), pointsEnabled: Boolean(account), solvedForPoints: Boolean(data?.award),
    available: data ? data.available : null, openedBefore: solutionOpened === `${account}:${problemKey}`,
  });
  return { data, note, newBadges, earning: Boolean(data && !data.award && data.available), warnSolution };
}
export type ProblemPoints = ReturnType<typeof useProblemPoints>;

/** Matches every practice point read of one account, for a refresh after a saved answer. */
export const isPracticePointsKey = (key: unknown, account: string) => Array.isArray(key) && key[0] === practicePointsPath && key[1] === account;
