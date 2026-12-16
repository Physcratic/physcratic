"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Send } from "lucide-react";
import { ApiRequestError, fetchJson, shouldRetryApiRead } from "@/lib/api-client";
import { displayUnit } from "@/lib/unit-display";
import type {
  ContestAttemptView,
  ContestSubmissionInput,
  ContestProblemView,
} from "@/lib/contest-contracts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldLegend,
} from "@/components/ui/field";
import { LatexAnswerPreview } from "@/components/physics/latex-answer-preview";

export function ContestAnswerForm({
  contestId,
  problem,
  latest,
  disabled,
  closed,
  earned,
  onSending,
  onSaved,
}: {
  contestId: string;
  problem: ContestProblemView;
  latest?: ContestAttemptView;
  disabled: boolean;
  closed: boolean;
  earned: Set<string>;
  onSending: (sending: boolean) => void;
  onSaved: (attempt: ContestAttemptView & { replayed: boolean }) => Promise<unknown>;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      latest?.answers.map((answer) => [answer.partId, answer.latex]) ?? [],
    ),
  );
  const [saved, setSaved] = useState<ContestAttemptView | undefined>(latest);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<ContestSubmissionInput | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [holdingReceipt, setHoldingReceipt] = useState(false);
  const [pressArmed, setPressArmed] = useState(false);
  const pressUntil = useRef(0);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const receiptTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sending = useRef(false);
  const [editingRetry, setEditingRetry] = useState(false);
  const retry = closed || !editingRetry ? unconfirmed : null;
  // After close only the original request can recover a receipt. Show the
  // answers it actually contains, even if a later edit was never submitted.
  const visibleAnswers = retry
    ? Object.fromEntries(retry.answers.map(answer => [answer.partId, answer.latex]))
    : answers;

  useEffect(() => () => {
    clearTimeout(pressTimer.current);
    clearTimeout(receiptTimer.current);
  }, []);

  function releasePress() {
    clearTimeout(pressTimer.current);
    pressUntil.current = 0;
    setPressArmed(false);
  }

  function armPress() {
    if (closed || disabled) return;
    // Let a press begun just before the local countdown ends finish its click.
    // The server checks its own clock after locking and again before saving.
    pressUntil.current = performance.now() + 250;
    setPressArmed(true);
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(releasePress, 250);
  }

  async function send(input: ContestSubmissionInput) {
    if (sending.current || disabled) return;
    sending.current = true;
    setBusy(true);
    setEditingRetry(false);
    setError("");
    setConfirmed(false);
    setPendingCount(input.answers.length);
    onSending(true);
    try {
      const response = await fetchJson<{ attempt: ContestAttemptView & { replayed: boolean } }>(
        `/api/contests/${contestId}/submissions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      const attempt = response?.attempt;
      if (!attempt?.id || attempt.problemId !== problem.id ||
          !Array.isArray(attempt.answers) || !Array.isArray(attempt.results)) {
        throw new ApiRequestError("Missing submission receipt.", "invalid-response");
      }
      setSaved(attempt);
      setAnswers(Object.fromEntries(input.answers.map(answer => [answer.partId, answer.latex])));
      setUnconfirmed(null);
      setConfirmed(true);
      // Hold the confirmation on the submit control only. Typing stays available.
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setHoldingReceipt(true);
        clearTimeout(receiptTimer.current);
        receiptTimer.current = setTimeout(() => setHoldingReceipt(false), 150);
      }
      void onSaved(attempt).catch(() => {
        // The room owns refresh errors. The returned receipt is already durable.
      });
    } catch (reason) {
      if (shouldRetryApiRead(reason) ||
          (reason instanceof ApiRequestError && reason.kind === "invalid-response")) {
        setUnconfirmed(input);
        setError("The server did not confirm this submission. You can retry the same answers.");
      } else {
        setUnconfirmed(null);
        setError(reason instanceof Error ? reason.message : "Could not submit answers.");
      }
    } finally {
      onSending(false);
      sending.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || sending.current || holdingReceipt) return;
    if (retry) {
      void send(retry);
      return;
    }
    if (closed && performance.now() >= pressUntil.current) return;
    releasePress();
    const entries = problem.metadata.parts.flatMap((part) =>
      answers[part.id]?.trim() ? [{ partId: part.id, latex: answers[part.id] }] : [],
    );
    if (!entries.length) {
      setError("Enter at least one answer before submitting.");
      return;
    }
    const previous = unconfirmed;
    const sameAnswers = previous && JSON.stringify(previous.answers) === JSON.stringify(entries);
    void send(sameAnswers ? previous : {
      problemId: problem.id,
      version: problem.metadata.version,
      answers: entries,
      idempotencyKey: crypto.randomUUID(),
    });
  }
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-5"
      aria-label={`Answers for ${problem.title}`}
    >
      <FieldSet disabled={disabled || closed || busy || Boolean(retry)}>
        <FieldLegend>Final answers</FieldLegend>
        <FieldDescription>
          Use LaTeX or a number in the displayed unit.
        </FieldDescription>
        <FieldGroup>
          {problem.metadata.parts.map((part) => {
            const savedAnswer = saved?.answers.find(answer => answer.partId === part.id);
            const result = saved?.results.find(
              (item) => item.partId === part.id,
            );
            const marks = problem.marksByPart?.[part.id];
            const hasPoint =
              earned.has(`${problem.id}:${part.id}`) ||
              result?.status === "correct";
            return (
              <Field key={part.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FieldLabel htmlFor={`${problem.id}-${part.id}`}>
                    {part.label}
                    {part.unit ? ` (${displayUnit(part.unit)})` : ""}
                  </FieldLabel>
                  {marks !== undefined ? (
                    <Badge variant="secondary">
                      {marks} {marks === 1 ? "mark" : "marks"}{hasPoint ? " earned" : ""}
                    </Badge>
                  ) : hasPoint && (
                    <Badge variant="secondary">1 point earned</Badge>
                  )}
                </div>
                <FieldDescription id={`${problem.id}-${part.id}-help`}>
                  {part.help}
                  {part.symbols.length
                    ? ` Symbols: ${part.symbols.join(", ")}.`
                    : ""}
                </FieldDescription>
                <Input
                  id={`${problem.id}-${part.id}`}
                  aria-describedby={`${problem.id}-${part.id}-help`}
                  value={visibleAnswers[part.id] ?? ""}
                  maxLength={1024}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    setConfirmed(false);
                    setError("");
                    setAnswers({ ...answers, [part.id]: event.target.value });
                  }}
                />
                <LatexAnswerPreview value={visibleAnswers[part.id] ?? ""} />
                {result && savedAnswer?.latex === visibleAnswers[part.id] && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {result.message}
                  </p>
                )}
              </Field>
            );
          })}
        </FieldGroup>
      </FieldSet>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" aria-atomic="true" hidden={!busy && !confirmed}>
        {busy ? `Sending ${pendingCount} ${pendingCount === 1 ? "answer" : "answers"}…` :
          confirmed ? "Answers saved." : ""}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit"
          onPointerDown={armPress}
          onKeyDown={event => { if (!event.repeat && (event.key === " " || event.key === "Enter")) armPress(); }}
          onBlur={releasePress}
          onPointerCancel={releasePress}
          disabled={disabled || busy || holdingReceipt || (closed && !pressArmed && !retry)}>
          {confirmed ? <Check aria-hidden="true" /> : <Send aria-hidden="true" />}
          {busy ? "Submitting…" : retry ? "Retry same submission" :
            closed ? "Submissions closed" : "Submit answers"}
        </Button>
        {retry && !closed && !disabled && !busy && (
          <Button type="button" variant="outline" onClick={() => {
            setEditingRetry(true);
            setError("");
          }}>Edit answers</Button>
        )}
      </div>
      <details>
        <Button asChild variant="link">
          <summary>How contest answers are scored</summary>
        </Button>
        <FieldDescription>
          Your best correct result for each part counts. Derivations are ungraded.
          An inconclusive check earns no credit. You can retry while the contest is live.
        </FieldDescription>
      </details>
    </form>
  );
}
