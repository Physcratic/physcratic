import "server-only";
import { archiveAnswerLimit, archiveGradeRequestSchema, type ArchiveGradeResponse, type ArchivePartResult } from "./archive-grading-contracts";
import { archiveVersion, getArchiveDefinition } from "./archive-grading/catalog";
import type { ArchiveDefinition, ArchiveKeyPart } from "./archive-grading/definitions";
import { AnswerReadError, readNumber } from "./answer-reader";
import { checkSampled, undecidedMessage } from "./sampled-check";

const MATCH = "Correct. Your answer matches the reference answer for every set of test values. Your derivation has not been graded.";
const DIFFERS = "Not correct. Your answer gives a different value from the reference answer for some test values. Check signs, factors and which symbols you used.";
const EXACT_RELATIVE = 1e-9;
const EXACT_FLOOR = 1e-12;

/** Checks one typed answer against one part's key. `problemId` fixes the random test values together with the part. */
export function checkArchivePart(part: ArchiveKeyPart, latex: string, problemId = ""): Omit<ArchivePartResult, "partId"> {
  if (part.kind === "self-review") return { status: "self-review", message: `Self-review: ${part.reason}` };
  if (!latex.trim()) return { status: "unanswered", message: "Unanswered. You can check this part later." };
  if (part.kind === "special") {
    // The one part whose answer is "unbounded" (a flat interface). Anything else must be a finite number.
    if (/^\+?\\infty$/.test(latex.replace(/\s/g, ""))) return { status: "correct", message: "Correct: the interface is flat, so its radius of curvature is unbounded." };
    try { readNumber(latex); } catch (reason) { return invalid(reason); }
    return { status: "incorrect", message: "A finite radius does not describe this equal-pressure interface. Review the curvature convention." };
  }
  if (part.kind === "numeric") {
    let value: number;
    try { value = readNumber(latex); } catch (reason) { return invalid(reason); }
    // Units are fixed by the field, never parsed or converted from user text.
    // The target and each listed alternative value are judged alike, each with this part's tolerance around itself.
    const exact = part.absTol === 0 && part.relTol === 0;
    const within = (reference: number) => Math.abs(value - reference) <= (exact ? Math.max(EXACT_FLOOR, EXACT_RELATIVE * Math.abs(reference)) : Math.max(part.absTol, part.relTol * Math.abs(reference)));
    return within(part.target) || numericAlternatives(part).some(within)
      ? { status: "correct", message: "Correct within this part’s numerical tolerance." }
      : { status: "incorrect", message: "Not quite. Check your calculation, sign, and the displayed unit, then retry." };
  }
  const outcome = checkSampled({
    seed: `${problemId}:${part.id}`,
    answer: latex,
    references: [part.canonical, ...part.alternatives],
    symbols: part.symbols.map((symbol) => ({ name: symbol.latex, assumptions: symbol.assumptions, aliases: symbol.aliases, min: symbol.min, max: symbol.max })),
    exclusions: part.exclusions,
    angleUnit: part.angleUnit,
    maxCharacters: archiveAnswerLimit,
  });
  if (outcome.status === "correct") return { status: "correct", message: MATCH };
  if (outcome.status === "incorrect") return { status: "incorrect", message: DIFFERS };
  if (outcome.status === "invalid") return { status: "invalid", message: outcome.message };
  return { status: "inconclusive", message: undecidedMessage(outcome.reason) };
}
/** A numeric part's alternative values, read like a typed answer. A key test checks every one is readable. */
export function numericAlternatives(part: Extract<ArchiveKeyPart, { kind: "numeric" }>): number[] {
  return part.alternatives.map((alternative) => readNumber(alternative));
}
function invalid(reason: unknown): Omit<ArchivePartResult, "partId"> {
  if (reason instanceof AnswerReadError) return { status: "invalid", message: reason.message };
  return { status: "invalid", message: "This could not be read as a maths expression. Simplify it and retry." };
}
/**
 * What the checker says when it cannot check a request. Nothing here refreshes or retries by itself: the answer panel
 * shows a Refresh answer fields button with each request error, and the student presses Check again.
 */
export const archiveGradeMessages = {
  unreadable: "We couldn't read this check. Reload the page and try again.",
  noChecks: "This problem has no automatic checks. Compare your answer with the worked solution.",
  updated: "This problem was updated since you opened it. Copy your answers, then press Refresh answer fields and check again.",
  timeLimit: "This one took too long to check. Try a simpler form of the same answer.",
} as const;
export class ArchiveGradeRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
/** `lookup` is only replaced by tests that grade a fixture key. The route always uses the built catalogue. */
export function gradeArchiveAnswers(input: unknown, lookup: (problemId: string) => ArchiveDefinition | undefined = getArchiveDefinition): ArchiveGradeResponse {
  const parsed = archiveGradeRequestSchema.safeParse(input);
  if (!parsed.success) throw new ArchiveGradeRequestError(archiveGradeMessages.unreadable, 400);
  const definition = lookup(parsed.data.problemId);
  if (!definition) throw new ArchiveGradeRequestError(archiveGradeMessages.noChecks, 404);
  const version = archiveVersion(definition);
  if (parsed.data.version !== version) throw new ArchiveGradeRequestError(archiveGradeMessages.updated, 409);
  const answers = new Map<string, string>();
  for (const answer of parsed.data.answers) {
    if (answers.has(answer.partId) || !definition.parts.some((part) => part.id === answer.partId)) throw new ArchiveGradeRequestError(archiveGradeMessages.unreadable, 400);
    answers.set(answer.partId, answer.latex);
  }
  const deadline = performance.now() + 1500;
  return { problemId: definition.problemId, version, results: definition.parts.map((part) => ({ partId: part.id,
    ...(performance.now() > deadline && answers.get(part.id)?.trim() && part.kind !== "self-review" ? { status: "inconclusive" as const, message: archiveGradeMessages.timeLimit } : checkArchivePart(part, answers.get(part.id) ?? "", definition.problemId)),
  })) };
}
