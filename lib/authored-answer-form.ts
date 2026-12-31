import type { ArchiveMetadata, ArchivePartResult } from "./archive-grading-contracts";
import type { AuthoredAttempt } from "./authored-attempt-contracts";
import type { GradeEvaluation } from "./authored-grading-contracts";
import type { AnswerBuffer } from "./authored-student";
import { describeAuthoredResult } from "./authored-feedback";
import { canonicalUnit } from "./numeric-units";
import { bareLabel } from "./part-colors";
import { publishedLeadIns } from "./part-groups";
import { summariseSavedCheck } from "./solve-feedback";

/**
 * How a community part is drawn by the shared answer form (components/physics/answer-check-form.tsx). Display only:
 * the community page keeps its own grading, requests, saved attempts and stored statuses.
 */
type FormPart = ArchiveMetadata["parts"][number];

const labels: Record<AnswerBuffer["kind"], string> = {
  numeric: "Numerical answer",
  expression: "Expression answer",
  manual: "Manual answer",
};
const help: Record<AnswerBuffer["kind"], string> = {
  numeric: "Enter 1.5 × 10⁵ as 1.5e5 and 2 × 10⁻³ as 2e-3.",
  expression: "Type / for a fraction, ^ for a power, or sqrt for a square root. You can also type supported LaTeX.",
  manual: "Your answer is saved to your account but not checked automatically. Up to 4000 characters.",
};
/** The longest text each box takes. They match the stored buffer, so a typed edit is never refused. Null is no limit. */
export const answerLimits: Readonly<Record<AnswerBuffer["kind"], number | null>> = { numeric: 80, expression: null, manual: 4000 };
export const unitsLimit = 80;

/** One community part as the form draws it. A manual answer is the archive's self-review box with its reasoning field. */
export function answerPart(part: { id: string; label: string; answerMode: AnswerBuffer["kind"] }, index: number, symbols: readonly string[], unit = ""): FormPart {
  return {
    id: part.id,
    sourcePart: bareLabel(part.label) || String(index + 1),
    label: labels[part.answerMode],
    kind: part.answerMode === "manual" ? "self-review" : part.answerMode,
    // Shown beside the box, as on Arena. Only a number part has one.
    unit: part.answerMode === "numeric" ? unit : "",
    symbols: [...symbols],
    symbolConditions: [],
    help: help[part.answerMode],
  };
}

/**
 * The parts a student answers, in reading order. A lead-in is left out: its text is part of the problem, it has no box,
 * and no answer is ever sent for it. Every other part is kept as it was.
 */
export function answerableParts<P extends { id: string; label: string; answerMode: AnswerBuffer["kind"] }>(sections: readonly { parts: readonly P[] }[]): P[] {
  const leadIns = publishedLeadIns(sections);
  return sections.flatMap((s) => s.parts.filter((p) => !leadIns.has(p.id)));
}

/** The note above a manual answer. It points to the worked solution only when the problem publishes one. */
export function manualNote(help: string, hasWorkedSolution: boolean): string {
  return hasWorkedSolution ? `${help} You can compare it with the worked solution.` : help;
}

/** The text in the part's box. Units have their own box. */
export function bufferText(buffer: AnswerBuffer): string {
  return buffer.kind === "numeric" ? buffer.value : buffer.kind === "expression" ? buffer.expression : buffer.text;
}

/** The buffer with the box's new text. Units are kept. */
export function withText(buffer: AnswerBuffer, value: string): AnswerBuffer {
  return buffer.kind === "numeric" ? { ...buffer, value } : buffer.kind === "expression" ? { ...buffer, expression: value } : { ...buffer, text: value };
}

/**
 * The form's result for a saved attempt, with the archive's words. Null when the attempt was not judged for an access
 * reason (not authorised, revision unavailable). Those keep the page's own box.
 */
export function savedResults(attempt: Pick<AuthoredAttempt, "partId" | "status" | "reason"> & Partial<Pick<AuthoredAttempt, "answer">>, unit = ""): ArchivePartResult[] | null {
  // The attempt API only stores matching status and reason pairs.
  const verdict = describeAuthoredResult({ status: attempt.status, reason: attempt.reason } as GradeEvaluation);
  return verdict ? [{ partId: attempt.partId, status: verdict.status, message: verdict.message ?? unitMessage(attempt, unit) }] : null;
}

/** Words for a number whose unit was not accepted, so the reason is never shown by colour alone. */
export const missingUnitMessage = "Add the unit. This part needs one.";
/** Any standard spelling of the problem's unit is accepted (lib/numeric-units.ts), so the words do not ask for an exact label. */
export const wrongUnitMessage = "Check the unit. Any standard spelling works, capitals count.";
/** For a unit label the shared rule cannot read (kg/m s), where only that exact label is accepted. */
export const exactUnitMessage = "The unit does not match. Type it exactly as the problem asks, with the same capitals.";
/**
 * `unit` is the unit the page shows beside the box, blank when the part has none or the author hid it.
 * A hidden unit gets the general words, so nothing about it is given away.
 */
function unitMessage(attempt: Pick<AuthoredAttempt, "reason"> & Partial<Pick<AuthoredAttempt, "answer">>, unit: string): string {
  if (attempt.reason !== "units-mismatch" && attempt.reason !== "units-unsupported") return "";
  if (attempt.answer?.kind === "numeric" && !attempt.answer.units.trim()) return missingUnitMessage;
  return canonicalUnit(unit) === null ? exactUnitMessage : wrongUnitMessage;
}

/** The summary already offers Try again. Otherwise the page adds its own button to start another attempt. */
export function summaryOffersTryAgain(results: readonly ArchivePartResult[]): boolean {
  return summariseSavedCheck(results).needsAnotherTry;
}
