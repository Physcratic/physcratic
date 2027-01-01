"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, Lightbulb, Loader2, RotateCcw } from "lucide-react";
import { archiveAnswerLimit, type ArchiveMetadata, type ArchivePartResult } from "@/lib/archive-grading-contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { bareLabel } from "@/lib/part-colors";
import { displayUnit } from "@/lib/unit-display";
import { summariseCheck, summariseSavedCheck } from "@/lib/solve-feedback";
import { FeedbackBox, PartChip, ResultLine, StepHeading, answerCardClass, invalidFieldText } from "./solve-ui";
import { SolvedBanner, useJustSolved } from "./part-progress";
import { SnowBurst } from "@/components/festive";
import { CorrectBurst } from "@/lib/correct-burst";
import { MathAnswerField } from "./math-answer-field";
import { conditionPhrases, type PaletteItem } from "./answer-palette";
import { ConditionsLine } from "./inline-math";

export type AnswerPart = ArchiveMetadata["parts"][number];

const infinity: PaletteItem = { id: "infinity-part", label: "∞", name: "∞ infinity", insert: "\\infty", group: "other", readable: true };
/** A help line this short is shown under its box. Longer help goes into the notes at the end. */
export const shortHelp = 60;

/** The line under the Check heading. It names the worked solution only when the page has one the student can open. */
export function checkIntro(workedSolution: boolean) {
  return workedSolution ? "Only final answers are checked. Review your reasoning and any self-review parts with the worked solution." : "Only final answers are checked.";
}
/** Above a request error. Typed answers are never cleared by a failed check. */
export const checkErrorTitle = "Could not check your answers";
export const checkErrorKept = "Your answers are still in the boxes.";

/** A part is correct while its answer is the one a check marked correct. The bar, the cards and the Solved note all read this. */
export function partIsCorrect(correctAnswers: Readonly<Record<string, string>>, answers: Readonly<Record<string, string>>, partId: string) {
  return correctAnswers[partId] !== undefined && correctAnswers[partId] === answers[partId];
}

/** Settings a caller can give one part's box. Arena and the archive give none, so their boxes keep the defaults. */
export type AnswerFieldOptions = {
  /** Replaces the archive input limit. Null means no limit on the box. */
  maxLength?: number | null;
  /** How long the maths field waits for its editor before it offers the plain box. */
  loadTimeoutMs?: number;
  checkSymbols?: boolean;
  /** Marks the box invalid for a reason the result does not give, such as a draft that cannot be sent. */
  invalid?: boolean;
  /** More ids that describe the box. */
  describedBy?: string;
  /** Shown between the part's label and its box, such as the part's hints. */
  before?: ReactNode;
  /** Shown under the box, before its result line. */
  after?: ReactNode;
  /** Show the part's help under its box whatever its length, linked to the box, instead of in the notes. */
  inlineHelp?: boolean;
  /** A typeset replacement for inline numeric help. The same help id continues to describe the field. */
  inlineHelpContent?: ReactNode;
  /** Replaces the words of a self-review part's note. */
  note?: ReactNode;
};

export type AnswerCheckFormProps = {
  /** One part or all parts of the problem. Self-review parts are shown but never checked. */
  parts: readonly AnswerPart[];
  answers: Readonly<Record<string, string>>;
  onAnswerChange: (partId: string, value: string) => void;
  /** Runs on Check. It is given the typed answers and puts its outcome back through `results`, `saved` and `error`. */
  check: (answers: Readonly<Record<string, string>>) => void | Promise<void>;
  /** The grader's results for the last check, or null when nothing is shown. */
  results: readonly ArchivePartResult[] | null;
  /** The results were saved to the account, which changes the summary wording. */
  saved?: boolean;
  /** Answers a check marked correct, and the grader's message for each. A part keeps its result while its answer is unchanged. */
  correctAnswers: Readonly<Record<string, string>>;
  correctMessages: Readonly<Record<string, string>>;
  busy: boolean;
  /** A failed request: the server or the connection. Shown with a title, the note that answers are kept, and errorAction. */
  error: string;
  /** Shown at the end of the error, for example a button that reloads the fields. */
  errorAction?: ReactNode;
  /** A problem with what was typed, such as an empty box. Shown under the boxes with no title. */
  inputError?: string;
  /** The page has a worked solution the student can open. Arena and the archive leave it out and always have one. */
  workedSolution?: boolean;
  /** Hide the general Check introduction for readers that do not need it. */
  showCheckIntro?: boolean;
  /** Check is disabled for a reason the form does not know about. Busy always disables it. */
  checkDisabled?: boolean;
  /** Self-review parts get a box for the student's reasoning. */
  reasoningBoxes?: boolean;
  /** Status lines shown above the error. */
  notices?: ReactNode;
  /** Shown after the Check button in its row. */
  footer?: ReactNode;
  /** See hint in the result box. It is given the label of the first part that is not correct yet. */
  onSeeHint?: (sourcePart?: string) => void;
  nextHref?: string;
  /** Number the Check heading as step 3. Pages without a steps strip leave it plain. */
  stepNumbers?: boolean;
  /** Settings for one part's box, given its id. */
  fieldOptions?: (part: AnswerPart, fieldId: string) => AnswerFieldOptions | undefined;
  /** The boxes take no edits, for example while a saved attempt is shown. Unlike busy, Check keeps its label, or reads this text when it is one. */
  locked?: boolean | string;
  /** Runs on Try again before focus moves to the first part that is not correct. */
  onTryAgain?: () => void;
  /** Try again cannot start another attempt right now, for example while a submission is pending. */
  tryAgainDisabled?: boolean;
  /** The Check heading takes focus, so a link to #step-check moves focus there. */
  focusableCheckHeading?: boolean;
};

/**
 * Step 3 and the answer boxes of step 2: a field for each part, the Check button, each part's result line, the summary
 * and the error. It holds no answers or results of its own. Whoever renders it decides how a check is sent and kept.
 * An expression is typed in one maths field with a palette under it. A number is a plain box.
 */
export function AnswerCheckForm({ parts, answers, onAnswerChange, check, results, saved = false, correctAnswers, correctMessages, busy, error, errorAction, inputError = "", workedSolution = true, showCheckIntro = true, checkDisabled = false, reasoningBoxes = false, notices, footer, onSeeHint, nextHref, fieldOptions, locked = false, onTryAgain, tryAgainDisabled, focusableCheckHeading = false, stepNumbers = true }: AnswerCheckFormProps) {
  const fieldPrefix = useId();
  const summary = results ? (saved ? summariseSavedCheck(results) : summariseCheck(results)) : null;
  const gradable = parts.filter((part) => part.kind !== "self-review");
  const isCorrect = (partId: string) => partIsCorrect(correctAnswers, answers, partId);
  const solved = gradable.length > 0 && gradable.every((part) => isCorrect(part.id));
  const justSolved = useJustSolved(solved);
  // Christmas theme only (app/globals.css): one short burst when a check the person asked for finds a newly correct part.
  const celebration = useRef<CorrectBurst | null>(null);
  celebration.current ??= new CorrectBurst();
  const [bursts, setBursts] = useState(0);
  useEffect(() => { if (results && celebration.current?.settle(results)) setBursts((count) => count + 1); }, [results]);
  useEffect(() => { if (error || inputError) celebration.current?.cancel(); }, [error, inputError]);
  /** The first part still empty, outlined. Only when there is more than one part to choose from. */
  const nextPartId = gradable.length > 1 ? gradable.find((part) => !answers[part.id]?.trim())?.id : undefined;
  /** The first checkable part the last check did not mark correct. Try again and See hint both go to it. */
  const firstToRevisit = () => parts.find((part) => part.kind !== "self-review" && results?.find((item) => item.partId === part.id)?.status !== "correct");
  const tryAgain = () => {
    // Moves focus only. It keeps the typed answers and the result, and nothing is counted or reset here.
    const target = firstToRevisit();
    const focus = () => { if (target) document.getElementById(`${fieldPrefix}-${target.id}`)?.focus(); };
    if (!onTryAgain) return focus();
    // The caller may unlock the boxes, so focus waits for that render.
    onTryAgain();
    requestAnimationFrame(focus);
  };
  const off = busy || Boolean(locked);
  const fieldId = (partId: string) => `${fieldPrefix}-${partId}`;
  const optionsFor = new Map(parts.map((part) => [part.id, fieldOptions?.(part, fieldId(part.id))]));
  /** Numeric help this short, or any help a caller asks for, sits under its box. */
  const helpUnderBox = (part: AnswerPart) => Boolean(optionsFor.get(part.id)?.inlineHelp) || (part.kind === "numeric" && part.help.length <= shortHelp);
  const notes = parts.filter((part) => part.kind !== "self-review" && part.help && !helpUnderBox(part));

  return <form onSubmit={(event) => { event.preventDefault(); celebration.current?.ask(parts.filter((part) => isCorrect(part.id)).map((part) => part.id)); void check(answers); }} className="flex min-w-0 flex-col gap-6" onKeyDown={(event) => {
    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
  }}>
    <FieldGroup className="gap-4">
      {parts.map((part, position) => {
        const id = fieldId(part.id);
        const options = optionsFor.get(part.id);
        const inlineHelp = Boolean(options?.inlineHelp) && Boolean(part.help);
        const limit = options && "maxLength" in options ? options.maxLength ?? undefined : archiveAnswerLimit;
        const describedBy = options?.describedBy ? ` ${options.describedBy}` : "";
        const feedback = results?.find((item) => item.partId === part.id) ?? (isCorrect(part.id) ? { partId: part.id, status: "correct" as const, message: correctMessages[part.id] ?? "" } : undefined);
        const invalid = feedback?.status === "invalid" || feedback?.status === "incorrect" || Boolean(options?.invalid);
        // 8 between a label and its box, so the label sits closer to its own box than to the card above.
        const card = `${answerCardClass(part.id === nextPartId)} [&>[data-slot=field]]:gap-2`;
        if (part.kind === "self-review") return <div key={part.id} className={`${card} flex flex-col gap-4`}><Alert className="rounded-none border-0 bg-transparent p-0"><AlertTitle className="flex flex-wrap items-center gap-2"><PartChip>{bareLabel(part.sourcePart)}</PartChip>{part.label}</AlertTitle><AlertDescription>{options?.note ?? <>Check this one yourself. {part.help} Compare your reasoning with the worked solution. It is not graded.</>}</AlertDescription></Alert>{reasoningBoxes && <Field><FieldLabel htmlFor={id}>Your reasoning for {bareLabel(part.sourcePart)}</FieldLabel><textarea id={id} className="min-h-28 w-full rounded-md border border-input bg-background p-3 text-base" value={answers[part.id] ?? ""} maxLength={limit} onChange={event => onAnswerChange(part.id, event.target.value)} disabled={off} /></Field>}</div>;
        const conditions = conditionPhrases(part.symbolConditions);
        return <div key={part.id} data-tour={position === 0 ? "answer-box" : undefined} className={card}><Field data-invalid={invalid} data-disabled={off} className={invalidFieldText}>
          <FieldLabel id={`${id}-label`} htmlFor={id} className="flex-wrap items-center"><PartChip>{bareLabel(part.sourcePart)}</PartChip><span className="min-w-0 text-base font-medium [overflow-wrap:anywhere]">{part.label}{part.unit && <span className="font-normal text-muted-foreground"> ({displayUnit(part.unit)})</span>}</span></FieldLabel>
          <ConditionsLine phrases={conditions} />
          {options?.before}
          {/* An expression field loads its editor when it comes near the screen. A caller with a stall deadline loads at once,
              so the deadline still counts from the page. */}
          {part.kind === "numeric"
            ? <>
              <div className="flex min-w-0 items-center gap-2">
                <Input id={id} className="h-11 min-w-0 flex-1 md:text-base" inputMode="decimal" value={answers[part.id] ?? ""} maxLength={limit} autoComplete="off" spellCheck={false} disabled={off} placeholder="Number" aria-invalid={invalid} aria-describedby={`${id}-help ${id}-result${describedBy}`} onChange={(event) => onAnswerChange(part.id, event.target.value)} />
                {/* A long unit wraps beside the box instead of pushing the page sideways. The box keeps at least 60% of the row. */}
                {part.unit && <span aria-hidden="true" className="min-w-0 max-w-[40%] break-words text-sm text-muted-foreground">{displayUnit(part.unit)}</span>}
              </div>
              {helpUnderBox(part) && <FieldDescription id={`${id}-help`}>{options?.inlineHelpContent ?? part.help}</FieldDescription>}
            </>
            : <MathAnswerField id={id} labelId={`${id}-label`} value={answers[part.id] ?? ""} onChange={(latex) => onAnswerChange(part.id, latex)} symbols={part.symbols} extraItems={part.kind === "special" ? [infinity] : undefined} upgradeOnBlur loadNearView={options?.loadTimeoutMs === undefined} undoConversions disabled={off} invalid={invalid} describedBy={`${id}-result${inlineHelp ? ` ${id}-help` : ""}${describedBy}`} maxLength={options && "maxLength" in options ? options.maxLength ?? null : archiveAnswerLimit} loadTimeoutMs={options?.loadTimeoutMs} checkSymbols={options?.checkSymbols} />}
          {inlineHelp && part.kind !== "numeric" && <FieldDescription id={`${id}-help`}>{part.help}</FieldDescription>}
          {options?.after}
          {feedback && <ResultLine id={`${id}-result`} status={feedback.status} message={feedback.message} />}
        </Field></div>;
      })}
    </FieldGroup>
    {inputError && <p role="alert" className="flex items-start gap-2 text-sm text-danger-ink"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{inputError}</p>}
    {notes.length > 0 && <details className="min-w-0 rounded-lg border p-4"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Notes for each part</summary><ul className="flex flex-col gap-2 pt-4 text-sm leading-relaxed text-muted-foreground">{notes.map((part) => <li key={part.id} id={part.kind === "numeric" ? `${fieldId(part.id)}-help` : undefined}><strong className="font-medium text-foreground">{bareLabel(part.sourcePart)} {part.label}.</strong> {part.help}</li>)}</ul></details>}
    <div className="flex min-w-0 flex-col gap-4">
      <StepHeading step={stepNumbers ? 3 : undefined} as="h3" id="step-check" tabIndex={focusableCheckHeading ? -1 : undefined} className={focusableCheckHeading ? "scroll-mt-24 focus:outline-none" : undefined}>Check</StepHeading>
      {showCheckIntro && <p className="text-sm text-muted-foreground">{checkIntro(workedSolution)}</p>}
      {notices}
      {error && <Alert variant="destructive"><AlertTitle>{checkErrorTitle}</AlertTitle><AlertDescription>{error} {checkErrorKept} {errorAction}</AlertDescription></Alert>}
      <div className="relative flex flex-wrap gap-2">
        {bursts > 0 && <SnowBurst key={bursts} />}
        <Button type="submit" data-tour="check-button" className="min-h-11 px-6" disabled={busy || checkDisabled}>{busy && <Loader2 className="animate-spin" data-icon="inline-start" />}{busy ? "Checking…" : typeof locked === "string" ? locked : "Check answer"}</Button>
        {footer}
      </div>
      {justSolved && <SolvedBanner />}
      <div aria-live="polite" aria-atomic="true" className="min-w-0">
        {summary && <FeedbackBox tone={summary.tone} title={summary.headline}>
          <p>{summary.detail}</p>
          <div className="flex flex-wrap gap-2 pt-2">
            {summary.needsAnotherTry && <Button type="button" variant="outline" className="min-h-11 bg-background" disabled={tryAgainDisabled} onClick={tryAgain}><RotateCcw data-icon="inline-start" />Try again</Button>}
            {summary.needsAnotherTry && onSeeHint && <Button type="button" variant="outline" className="min-h-11 bg-background" onClick={() => onSeeHint(firstToRevisit()?.sourcePart)}><Lightbulb data-icon="inline-start" className="text-amber" />See hint</Button>}
            {summary.allCorrect && nextHref && <Button asChild className="min-h-11"><Link href={nextHref}>Next problem<ArrowRight data-icon="inline-end" /></Link></Button>}
          </div>
        </FeedbackBox>}
      </div>
    </div>
  </form>;
}
