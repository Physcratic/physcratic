/**
 * One plain sentence for the first thing wrong with a written solution, from the schema's issues.
 * The schema's own messages ("Too big: expected string to have <=12000 characters") never reach the student.
 */
type Issue = { path: readonly PropertyKey[]; code: string; message: string };

export const submissionIssueText = {
  empty: "Add your working, a final answer or a file before saving.",
  confirm: "Confirm the transcription of your files before saving.",
  tooLarge: "Your files are too large together. Remove one before saving.",
  duplicate: "A file is attached twice. Remove the copy before saving.",
  working: "Your working is too long. Shorten it before saving.",
  finalAnswer: "Your final answer is too long. Shorten it before saving.",
  transcription: "Check the transcription of your files. It can't be empty or longer than the working limit.",
  evidence: "Check your attached files and attach them again.",
  other: "This attempt couldn't be saved as sent. Reload the problem, then save again. Your working is kept in this tab.",
} as const;

export function submissionIssueMessage(issues: readonly Issue[]): string {
  const issue = issues[0];
  if (!issue) return submissionIssueText.other;
  if (issue.code === "custom") {
    if (issue.message.startsWith("Provide reasoning")) return submissionIssueText.empty;
    if (issue.message.startsWith("Confirm the extracted")) return submissionIssueText.confirm;
    if (issue.message.startsWith("Attachments exceed")) return submissionIssueText.tooLarge;
    if (issue.message.startsWith("Duplicate evidence")) return submissionIssueText.duplicate;
  }
  const field = issue.path[0];
  if (field === "working") return submissionIssueText.working;
  if (field === "finalAnswer") return submissionIssueText.finalAnswer;
  if (field === "transcription") return submissionIssueText.transcription;
  if (field === "evidence") return submissionIssueText.evidence;
  return submissionIssueText.other;
}
