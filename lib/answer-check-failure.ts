import { ReceiptMismatch } from "./practice-check-client";
import { requestFailureMessage } from "./request-failure";
import { answerSaveRetry, failureCopy } from "./request-failure-copy";

/** The server said it will not save this check. The same request would be refused again, so the retrier stops instead of backing off. */
export class SaveRejected extends Error {}

/** What the student reads before checking, about their own input. It is shown under the boxes with no title. */
export const answerInputMessages = {
  empty: "Type an answer first.",
  unsupported: "One answer is too long or uses characters we can't check. Shorten it and try again.",
  noBackup: "We can't keep a backup in this browser, so we can't save this check. Use Check without saving and copy your answers before you leave.",
  chooseDraft: "Choose which draft to use before saving.",
} as const;
/**
 * The reply named other parts or another version than the fields on screen. Refresh answer fields is shown with it.
 * Refreshing to a new version opens that version's empty backup, so the typed answers are copied first.
 */
export const problemUpdatedMessage = "This problem was updated. Copy your answers, then press Refresh answer fields and check again.";

/**
 * The words for a failed check. A save the server refused for good, or a reply for other answers, shows its own words.
 * Anything else goes through the shared request failure helper, so browser text never reaches the screen. A saved
 * check that is still pending adds answerSaveRetry, because the pending save retrier sends it again.
 */
export function checkFailureMessage(reason: unknown, saving: boolean) {
  if (isFinalRefusal(reason)) return (reason as Error).message;
  if (!saving) return requestFailureMessage(reason, failureCopy.answerCheck);
  return `${requestFailureMessage(reason, failureCopy.answerSave)} ${answerSaveRetry}`;
}

export function serverWords(body: unknown) {
  return body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "";
}

/** The server refused this save for good, or replied for other answers. Sending the same pending check again cannot help. */
export function isFinalRefusal(reason: unknown) {
  return reason instanceof SaveRejected || reason instanceof ReceiptMismatch;
}

/**
 * The line under the boxes while a saved check is pending. After a final refusal the pending check stays in this tab,
 * but it was not saved, so the line says that and points to Check without saving, which the panel shows with it.
 */
export function pendingSaveLine({ syncing, checking, checkSaves, stalled, refused }: {
  /** The retrier is sending the pending save. */
  syncing: boolean;
  /** A check is running. */
  checking: boolean;
  /** That check saves. Check without saving does not, so it keeps the line as it was. */
  checkSaves: boolean;
  stalled: boolean;
  refused: boolean;
}) {
  if (syncing || (checking && checkSaves)) return "Saving your answer…";
  if (refused) return "This check wasn't saved. You can still use Check without saving.";
  if (stalled) return "Your answer is still saved on this device. Press Check to send it again.";
  return "Your answer is saved on this device and will sync when you are back online.";
}
