import type { GradeEvaluation } from "./authored-grading-contracts";
import { describePartResult, type FeedbackStatus, type FeedbackTone } from "./solve-feedback";

/**
 * Maps a community problem's per part grading result onto the archive's words and tones from solve-feedback, so both
 * kinds of problem can show the same label for the same outcome. Pure and display only: it never changes a stored
 * status, a grade or a reason. Nothing imports it yet.
 */
export type AuthoredFeedback = {
  /** The archive status whose label and tone are shown. */
  status: FeedbackStatus;
  tone: FeedbackTone;
  label: string;
  /** A fixed message to show under the label, when the outcome has one. */
  message?: string;
};

/** What a student sees when their answer could not be read. */
export const unreadableAnswerMessage = "Could not read this answer. Check the symbols, brackets and units, then try again.";

/** The archive status for each community outcome. A missing entry has no archive label. */
function archiveStatus(result: GradeEvaluation): FeedbackStatus | null {
  switch (result.status) {
    case "correct":
      return "correct";
    case "incorrect":
      return "incorrect";
    case "needs-review":
      return "inconclusive";
    case "ungraded":
      if (result.reason === "manual") return "self-review";
      if (result.reason === "invalid-input") return "invalid";
      // not-authorized and revision-unavailable are access problems, not a verdict on the answer.
      return null;
  }
}

/**
 * The archive label for one community part result, or null when the outcome is about access rather than the answer
 * (ungraded because the student is not authorised or the revision is unavailable). Callers keep their own handling
 * for null.
 */
export function describeAuthoredResult(result: GradeEvaluation): AuthoredFeedback | null {
  const status = archiveStatus(result);
  if (status === null) return null;
  const { tone, label } = describePartResult(status);
  return status === "invalid" ? { status, tone, label, message: unreadableAnswerMessage } : { status, tone, label };
}
