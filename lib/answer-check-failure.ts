import { ReceiptMismatch } from "./practice-check-client";
import { requestFailureMessage } from "./request-failure";
import { answerSaveRetry, failureCopy } from "./request-failure-copy";

/** The server said it will not save this check. The same request would be refused again, so it is not retried on a timer. */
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
  if (reason instanceof SaveRejected || reason instanceof ReceiptMismatch) return reason.message;
  if (!saving) return requestFailureMessage(reason, failureCopy.answerCheck);
  return `${requestFailureMessage(reason, failureCopy.answerSave)} ${answerSaveRetry}`;
}

export function serverWords(body: unknown) {
  return body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "";
}
