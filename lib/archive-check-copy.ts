/**
 * What the archive answer panel (components/physics/archive-answer-panel.tsx) says when a check does not finish.
 * Kept apart from the panel so each cause has a test. Words only: grading, saving and retries stay in the panel.
 */
export const checkFailureText = {
  /** The request threw before any reply, for example offline. */
  offline: "Can't connect. Check your internet and try again.",
  /** The 15 second limit on a check ran out. This is not the same as being offline. */
  timeout: "The checker took too long. Try again.",
  /** The reply was not JSON, for example a 502 or 504 page from the host. */
  unreadable: "The checker didn't answer properly. Try again in a minute.",
  /** The reply was JSON but not a check of this problem as it is now, for example after the answer key changed. */
  updated: "This problem was updated. Press Refresh answer fields, then check again.",
  /** An error reply that gave no words of its own. */
  fault: "The checker had a problem. Try again.",
} as const;

/** Problems with what is on this page. The panel shows these under the boxes with no title. */
export const localCheckText = {
  empty: "Type an answer first.",
  tooLong: "One answer is too long or uses characters we can't check. Shorten it and try again.",
  noBackup: "This browser won't let us keep a backup, so we can't save this check. Use Check without saving and copy your answers before you leave.",
  chooseDraft: "Choose which draft to use before saving.",
} as const;

/**
 * Added after a saved check that failed for a passing reason. The panel sends it again on a timer a few times, then
 * waits for the next Check press, the browser coming back online or the tab being shown again (lib/pending-save-retry.ts).
 */
export const unsavedSuffix = " We haven't saved it yet. We'll try a few more times while this page is open, or you can check without saving.";

/** True for the AbortSignal.timeout reason, which fetch and response.json() reject with when the limit runs out. */
export function isTimeout(reason: unknown): boolean {
  return (reason as { name?: unknown } | null)?.name === "TimeoutError";
}

/** The words for a request that threw before a reply came back. */
export function connectionText(reason: unknown): string {
  return isTimeout(reason) ? checkFailureText.timeout : checkFailureText.offline;
}

/** The words for a reply body that could not be read as JSON. A timeout while reading it is still a timeout. */
export function unreadableText(reason: unknown): string {
  return isTimeout(reason) ? checkFailureText.timeout : checkFailureText.unreadable;
}

/** The server's own words for an error reply, or ours when it gave none. */
export function errorReplyText(body: unknown): string {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === "string" ? error : checkFailureText.fault;
}

/**
 * The whole message for a check that failed. A save the server rejected is tried once more and then waits for a new
 * signal, so it gets no promise. A check without saving gets none either.
 */
export function failedCheckText(message: string, saving: boolean, rejected: boolean): string {
  return saving && !rejected ? message + unsavedSuffix : message;
}
