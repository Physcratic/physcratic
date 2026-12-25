"use client";

import { useCallback, useEffect, useRef } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  practiceProblemKey, practiceSummaryKey, readPracticeProblem, readPracticeSummary, savePracticeSetting, sendPracticeNote,
} from "@/lib/practice-points-client";
import { practicePointsPath, type PracticeNote } from "@/lib/practice-points-contracts";
import type { ProblemKey } from "@/lib/unified-arena";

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
  return { data, note, earning: Boolean(data && !data.award && data.available) };
}
export type ProblemPoints = ReturnType<typeof useProblemPoints>;

/** Matches every practice point read of one account, for a refresh after a saved answer. */
export const isPracticePointsKey = (key: unknown, account: string) => Array.isArray(key) && key[0] === practicePointsPath && key[1] === account;
