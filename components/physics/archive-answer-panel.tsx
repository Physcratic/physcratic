"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSWRConfig } from "swr";
import { authClient } from "@/lib/auth-client";
import { PracticeCheckJournal, practiceSessionStorage } from "@/lib/practice-check-client";
import { ReadableRequestError, RequestFailure, confirmReply } from "@/lib/request-failure";
import { SaveRejected, answerInputMessages, checkFailureMessage, isFinalRefusal, pendingSaveLine, problemUpdatedMessage, serverWords } from "@/lib/answer-check-failure";
import { practiceCheckInputSchema, practiceCheckReceiptSchema, type PracticeCheckRequest } from "@/lib/practice-check-contracts";
import { PendingSaveRetrier, parseRetryAfter, type RetryStatus, type SaveOutcome } from "@/lib/pending-save-retry";
import useSWRImmutable from "swr/immutable";
import { RotateCcw } from "lucide-react";
import { archiveMetadataSchema, archiveGradeResponseSchema, type ArchiveGradeResponse, type ArchiveMetadata } from "@/lib/archive-grading-contracts";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { StepHeading } from "./solve-ui";
import { bareLabel } from "@/lib/part-colors";
import { PartProgressBar } from "./part-progress";
import { AnswerCheckForm, partIsCorrect } from "./answer-check-form";
import { markSolved } from "./solved-problems";
import { Skeleton } from "@/components/ui/skeleton";

async function loadMetadata(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("The answer fields could not be loaded.");
  return archiveMetadataSchema.parse(await response.json());
}

/**
 * Steps 2 and 3 of a problem: type an answer for each part, then check it. AnswerCheckForm draws the fields, the
 * results and the summary. This panel loads the fields, keeps the practice journal, sends checks and retries a pending save.
 * `onSeeHint` and `nextHref` are optional. Without them the matching buttons are left out, so a screen with
 * no hint or no next problem shows neither. `beforeBox` puts something, such as a part's hints, between a part's label and its box.
 * `stepNumbers` numbers the Answer and Check headings 2 and 3, for pages that show the steps strip.
 * Whether a check was saved is said once, in the result. Saved checks use the same trusted grader as guest checks.
 * A problem counts as solved in this browser when every part with an answer box is correct.
 */
type PanelProps = { problemId: string; onCorrect?: () => void; onSeeHint?: (sourcePart?: string) => void; nextHref?: string; resetToken?: number; saveProgress?: boolean; beforeBox?: (part: ArchiveMetadata["parts"][number]) => ReactNode; stepNumbers?: boolean };
export function ArchiveAnswerPanel(props: PanelProps) {
  const { data, error, mutate } = useSWRImmutable(`/corpus/grading/${encodeURIComponent(props.problemId)}.json`, loadMetadata);
  const session = authClient.useSession();
  const boundary = useRef({ ready: false, account: "guest", epoch: 0 });
  const account = session.error ? "guest" : session.data?.user.id ?? "guest";
  if (boundary.current.ready && boundary.current.account !== account) {
    boundary.current.epoch++; boundary.current.account = account;
  }
  if (!session.isPending || account !== "guest") {
    boundary.current.ready = true; boundary.current.account = account;
  }
  const saveAccount = props.saveProgress !== false && !session.isPending && !session.error && session.data?.user.emailVerified ? account : undefined;
  // The heading is the one the loaded panel shows, so it is in the server HTML and nothing moves when the fields arrive.
  if (!data && !error) return <section aria-labelledby="step-answer-title" className="flex min-w-0 flex-col gap-6"><StepHeading step={props.stepNumbers === false ? undefined : 2} id="step-answer-title">Answer</StepHeading><div role="status" className="flex min-w-0 flex-col gap-4"><span className="sr-only">Loading answer fields…</span><Skeleton className="h-11 w-full" /></div></section>;
  if (error || !data || data.problemId !== props.problemId) return <Alert variant="destructive"><AlertTitle>Answer fields unavailable</AlertTitle><AlertDescription><Button variant="outline" className="min-h-11" onClick={() => mutate()}>Retry loading fields</Button></AlertDescription></Alert>;
  return <ArchiveAnswerWorkspace key={`${boundary.current.epoch}:${data.problemId}:${data.version}`} {...props} data={data} account={account} saveAccount={saveAccount} resolving={session.isPending} refreshMetadata={() => { void mutate(); }} />;
}

/** One plain line naming the symbols the boxes use. Only key only problems have one. Without it nothing shows. The boxes point at its id. */
export function NotationLine({ text, id }: { text?: string; id?: string }) {
  return text ? <p id={id} className="text-sm leading-relaxed text-muted-foreground">{text}</p> : null;
}

function ArchiveAnswerWorkspace({ problemId, onCorrect, onSeeHint, nextHref, resetToken, saveProgress, beforeBox, stepNumbers = true, data, account, saveAccount, resolving, refreshMetadata }: PanelProps & { data: ArchiveMetadata; account: string; saveAccount?: string; resolving: boolean; refreshMetadata: () => void }) {
  /** Unique per panel, so two panels on one page never share a notation id. */
  const notationId = `${useId()}-notation`;
  /** The first checkable box of each lettered part. Only it gets `beforeBox`, so a part with two boxes shows its hints once. */
  const firstBoxes = new Set(data.parts.filter((part, index, all) => part.kind !== "self-review" && all.findIndex((other) => other.kind !== "self-review" && bareLabel(other.sourcePart) === bareLabel(part.sourcePart)) === index).map((part) => part.id));
  const fieldOptions = data.referenceNotation || beforeBox ? (part: ArchiveMetadata["parts"][number]) => ({ describedBy: data.referenceNotation ? notationId : undefined, before: firstBoxes.has(part.id) ? beforeBox?.(part) : undefined }) : undefined;
  const [journal, setJournal] = useState(() => new PracticeCheckJournal(account, problemId, data.version, practiceSessionStorage()));
  const [answers, setAnswers] = useState<Record<string, string>>(() => journal.book.answers);
  const currentAnswers = useRef(answers);
  /** Answers a check marked correct. They stay on screen, but are not kept for a reload. */
  const correctAnswers = useRef<Record<string, string>>({});
  /** The grader's message for each part in `correctAnswers`, so a correct part keeps saying why while other parts are edited. */
  const correctMessages = useRef<Record<string, string>>({});
  const worthKeeping = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).filter(([id, latex]) => correctAnswers.current[id] !== latex));
  const typedWhileResolving = useRef(false);
  const [conflict, setConflict] = useState(false);
  const [result, setResult] = useState<ArchiveGradeResponse | null>(null);
  /** input: about what was typed, shown under the boxes with no title. Otherwise the request failed. */
  const [failure, setFailure] = useState({ text: "", input: false });
  const error = failure.text;
  const setError = (text: string, input = false) => setFailure({ text, input });
  const [resultSaved, setResultSaved] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [, redraw] = useState(0);
  const { mutate } = useSWRConfig();
  const pending = useRef<AbortController | null>(null);
  /** A quiet retry of the pending save. It never disables the answer boxes. */
  const syncing = useRef<AbortController | null>(null);
  const [syncStatus, setSyncStatus] = useState<RetryStatus>("idle");
  /** The last save attempt ended in a final refusal. Only the words under the boxes change. */
  const [refused, setRefused] = useState(false);
  /** The running check saves. Check without saving sets this false. */
  const [checkSaves, setCheckSaves] = useState(false);
  const retrierRef = useRef<PendingSaveRetrier | null>(null);
  const syncRef = useRef<() => Promise<SaveOutcome>>(async () => "skipped");
  /** What a 429 on a save asked for with Retry-After. The retrier takes it once when it sets the next timer. */
  const retryAfter = useRef<number | undefined>(undefined);
  const live = useRef({ journal, account, saveAccount, conflict });
  live.current = { journal, account, saveAccount, conflict };
  const previousReset = useRef(resetToken);
  useEffect(() => () => { pending.current?.abort(); syncing.current?.abort(); }, []);
  useEffect(() => {
    if (journal.account === account) return;
    pending.current?.abort(); pending.current = null; syncing.current?.abort(); syncing.current = null; setBusy(false); setResult(null); setFailure({ text: "", input: false }); setSaveMessage(""); correctAnswers.current = {}; correctMessages.current = {};
    const next = new PracticeCheckJournal(account, problemId, data.version, practiceSessionStorage());
    setJournal(next); setRefused(false);
    if (journal.account === "guest" && typedWhileResolving.current && Object.keys(currentAnswers.current).length) {
      if (next.book.pending || Object.keys(next.book.answers).length || next.warning) setConflict(true);
      else next.edit(currentAnswers.current);
    } else { currentAnswers.current = next.book.answers; setAnswers(next.book.answers); }
    typedWhileResolving.current = false;
  }, [account, journal, problemId, data.version]);
  useLayoutEffect(() => {
    if (previousReset.current === resetToken) return;
    previousReset.current = resetToken;
    pending.current?.abort(); pending.current = null; syncing.current?.abort(); syncing.current = null; setBusy(false);
    currentAnswers.current = {}; correctAnswers.current = {}; correctMessages.current = {}; if (!conflict) journal.edit({}); setAnswers({}); setResult(null); setFailure({ text: "", input: false }); setSaveMessage(""); redraw(n => n + 1);
  }, [resetToken, journal, conflict]);

  /** One POST and its checks. `request` is the journal's snapshot when the check is saved, and null for a check without saving. Null back means it was cancelled. */
  async function postCheck(request: PracticeCheckRequest | null, answersToCheck: { partId: string; latex: string }[], controller: AbortController) {
    if (request) retryAfter.current = undefined;
    const response = await fetch(request ? "/api/practice-checks" : "/api/archive-grade", {
      method: "POST", headers: { "Content-Type": "application/json", ...(request ? { "X-Practice-Account": account } : {}) }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      cache: "no-store", credentials: "same-origin", body: request ? JSON.stringify(request) : JSON.stringify({ problemId, version: data.version, answers: answersToCheck }),
    });
    // Read before the body, so a 429 with a body that is not JSON still counts. A network error leaves nothing stale either.
    if (request) retryAfter.current = response.status === 429 ? parseRetryAfter(response.headers.get("Retry-After")) : undefined;
    // A host error page (502, 504) is not JSON. It reads as an unreadable reply, never as the parser's own text.
    let body: unknown = null;
    let parsed = true;
    try { body = await response.json(); } catch (reason) { if (controller.signal.aborted) return null; if ((reason as { name?: unknown } | null)?.name === "TimeoutError") throw reason; parsed = false; }
    if (controller.signal.aborted) return null;
    if (!response.ok) {
      const words = serverWords(body);
      if (request && words && (body as { saveState?: unknown }).saveState === "rejected") throw new SaveRejected(words);
      throw new ReadableRequestError(words, response.status);
    }
    if (!parsed) throw new RequestFailure("unreadable", response.status);
    const { receipt, checked } = confirmReply(() => {
      const receipt = request ? practiceCheckReceiptSchema.parse(body) : null;
      return { receipt, checked: archiveGradeResponseSchema.parse(receipt ? { problemId: receipt.attempt.problemId, version: receipt.attempt.version, results: receipt.attempt.results } : body) };
    });
    if (checked.problemId !== problemId || checked.version !== data.version || checked.results.length !== data.parts.length || new Set(checked.results.map(p => p.partId)).size !== data.parts.length || checked.results.some(p => !data.parts.some(part => part.id === p.partId))) throw new ReadableRequestError(problemUpdatedMessage);
    return { receipt, checked };
  }

  /** What happens once the server answered, for a normal check and for a quiet retry alike. Typed answers are never replaced here. */
  function finishCheck(checked: ArchiveGradeResponse, receipt: ReturnType<typeof practiceCheckReceiptSchema.parse> | null, checkedInput: { partId: string; latex: string }[]) {
    if (receipt) {
      journal.accept(receipt);
      // If the tab could not clear its backup, the next send of it is a safe replay of this saved check. The student needs no note.
      setSaveMessage("Saved to your account. Your dashboard will update.");
      void mutate(key => Array.isArray(key) && key[1] === account && ["/api/practice-progress", "/api/problem-progress", "/api/dashboard", "/api/practice-points"].includes(key[0]));
    }
    // A check that is not saved says so once, in the result box ("Nothing is saved."), so no second line here.
    const gradedAnswers = receipt?.attempt.answers ?? checkedInput;
    const visible = data.parts.filter(part => part.kind !== "self-review" && currentAnswers.current[part.id]?.trim()).map(part => ({ partId: part.id, latex: currentAnswers.current[part.id] }));
    if (gradedAnswers.length !== visible.length || gradedAnswers.some(answer => !visible.some(current => current.partId === answer.partId && current.latex === answer.latex))) {
      setResult(null);
      setSaveMessage(receipt ? "The original pending check is saved. Your current answers have not been checked." : "The earlier answers were checked without saving. Your current answers have not been checked.");
      return;
    }
    setResultSaved(Boolean(receipt));
    setResult(checked);
    for (const item of checked.results) if (item.status === "correct" && currentAnswers.current[item.partId]) { correctAnswers.current[item.partId] = currentAnswers.current[item.partId]; correctMessages.current[item.partId] = item.message; }
    if (!conflict && journal.account === account) journal.edit(worthKeeping(currentAnswers.current));
    if (checked.results.every(part => part.status === "correct")) onCorrect?.();
    if (account === "guest" && checked.results.some(part => part.status === "correct") && checked.results.every(part => part.status === "correct" || part.status === "self-review")) markSolved(problemId);
  }

  async function checkAnswers(withoutSaving = false) {
    if (pending.current || syncing.current) return;
    const input = { problemId, version: data.version, answers: data.parts.filter(part => part.kind !== "self-review" && answers[part.id]?.trim()).map(part => ({ partId: part.id, latex: answers[part.id] })) };
    const shouldSave = !withoutSaving && Boolean(saveAccount);
    if (shouldSave && (conflict || journal.account !== account)) { setError(answerInputMessages.chooseDraft, true); return; }
    let request: PracticeCheckRequest | null = null;
    if (!input.answers.length) { setError(answerInputMessages.empty, true); return; }
    if (!practiceCheckInputSchema.safeParse(input).success) { setError(answerInputMessages.unsupported, true); return; }
    try {
      if (shouldSave) request = journal.begin(input);
      if (shouldSave && !request) { setError(answerInputMessages.noBackup, true); redraw(n => n + 1); return; }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not prepare the check.", true); return; }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true); setCheckSaves(Boolean(request)); setError(""); setResult(null); setSaveMessage(""); if (request) setRefused(false); redraw(n => n + 1);
    try {
      const sent = await postCheck(request, input.answers, controller);
      if (!sent) return;
      finishCheck(sent.checked, sent.receipt, input.answers);
    } catch (reason) {
      if (!controller.signal.aborted) { setError(checkFailureMessage(reason, shouldSave)); if (shouldSave && isFinalRefusal(reason)) setRefused(true); }
    } finally {
      if (!controller.signal.aborted) { pending.current = null; setBusy(false); redraw(n => n + 1); }
    }
  }

  /**
   * One quiet attempt to send the pending saved check again. It never disables the answer boxes, never clears what is
   * on screen and never touches typed answers. The request is the journal's own snapshot with its idempotency key.
   */
  async function syncPending(): Promise<SaveOutcome> {
    const now = live.current;
    const request = now.journal.retry();
    if (!request || !now.saveAccount || now.conflict || now.journal.account !== now.account || pending.current || syncing.current) return "skipped";
    const controller = new AbortController();
    syncing.current = controller;
    setRefused(false);
    try {
      const sent = await postCheck(request, [], controller);
      if (!sent) return "skipped";
      finishCheck(sent.checked, sent.receipt, []);
      redraw(n => n + 1);
      return "saved";
    } catch (reason) {
      if (controller.signal.aborted) return "skipped";
      if (isFinalRefusal(reason)) { setError((reason as Error).message); setRefused(true); return "rejected"; }
      return "failed";
    } finally {
      if (syncing.current === controller) syncing.current = null;
    }
  }
  syncRef.current = syncPending;
  const pendingNow = Boolean(journal.book.pending);
  useEffect(() => {
    const retrier = new PendingSaveRetrier({
      hasPending: () => { const now = live.current; return Boolean(now.journal.book.pending && now.saveAccount && !now.conflict && now.journal.account === now.account); },
      attempt: () => syncRef.current(),
      setTimer: (run, ms) => window.setTimeout(run, ms),
      clearTimer: (handle) => window.clearTimeout(handle as number),
      now: () => Date.now(),
      onStatus: setSyncStatus,
      takeRetryAfter: () => { const asked = retryAfter.current; retryAfter.current = undefined; return asked; },
    });
    retrierRef.current = retrier;
    const detach = retrier.attach(window, document);
    retrier.arm();
    return () => { detach(); retrier.dispose(); retrierRef.current = null; };
  }, []);
  useEffect(() => { retrierRef.current?.arm(); }, [pendingNow, saveAccount, conflict, journal]);

  // The bar and the form read the same rule for a correct part.
  const barParts = data.parts.filter((part) => part.kind !== "self-review").map((part) => ({ id: part.id, correct: partIsCorrect(correctAnswers.current, answers, part.id) }));
  const set = (partId: string, value: string) => { const next = { ...currentAnswers.current, [partId]: value }; currentAnswers.current = next; if (resolving) typedWhileResolving.current = true; setAnswers(next); if (!conflict) journal.edit(worthKeeping(next)); redraw(n => n + 1); setResult(null); setError(""); setSaveMessage(""); };

  return <section id="step-answer" aria-labelledby="step-answer-title" className="flex min-w-0 scroll-mt-24 flex-col gap-6">
    <header className="flex flex-col gap-2">
      <StepHeading step={stepNumbers ? 2 : undefined} id="step-answer-title">Answer</StepHeading>
      <NotationLine text={data.referenceNotation} id={notationId} />
      <PartProgressBar parts={barParts} />
    </header>
    {data?.problemId === problemId && <AnswerCheckForm
      parts={data.parts} answers={answers} onAnswerChange={set} fieldOptions={fieldOptions} stepNumbers={stepNumbers}
      check={() => {
        // A pending save is sent again first. Typed answers are checked on the next press once it is saved.
        if (journal.book.pending && saveAccount && !conflict && journal.account === account) { void retrierRef.current?.trigger("check"); return; }
        void checkAnswers();
      }}
      results={result?.results ?? null} saved={resultSaved} correctAnswers={correctAnswers.current} correctMessages={correctMessages.current}
      busy={busy} error={failure.input ? "" : error} inputError={failure.input ? error : ""} checkDisabled={Boolean(saveAccount && (conflict || journal.account !== account))} reasoningBoxes={saveProgress === false}
      errorAction={<Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={refreshMetadata}>Refresh answer fields</Button>}
      notices={<>
        {conflict && <Alert><AlertTitle>Choose your draft</AlertTitle><AlertDescription>Another recovery entry exists for this account. Choose the answer fields to keep. Pending saves stay unchanged. Until you choose, copy new edits before leaving or reloading.
          <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={() => { journal.edit(currentAnswers.current); setConflict(false); redraw(n => n + 1); }}>Keep current draft</Button><Button type="button" variant="outline" className="min-h-11" onClick={() => { currentAnswers.current = journal.book.answers; setAnswers(journal.book.answers); setConflict(false); setResult(null); }}>Restore account draft</Button></div>
        </AlertDescription></Alert>}
        {journal.warning && <p role="status" className="text-sm text-destructive">{journal.warning}</p>}
        {journal.book.pending && <Alert><AlertTitle>Pending save</AlertTitle><AlertDescription>Editing or clearing fields does not change the check that is waiting to be saved.</AlertDescription></Alert>}
        {saveMessage && <p role="status" className="text-sm">{saveMessage}</p>}
      </>}
      footer={<>
        {journal.book.pending && saveAccount && !conflict && <p role="status" aria-live="polite" className="flex min-h-11 w-full items-center text-sm text-muted-foreground">{pendingSaveLine({ syncing: syncStatus === "saving", checking: busy, checkSaves, stalled: syncStatus === "stalled", refused })}</p>}
        {saveAccount && (journal.book.pending || journal.warning || error || conflict) && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => { void checkAnswers(true); }}>Check without saving</Button>}
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => { currentAnswers.current = {}; correctAnswers.current = {}; correctMessages.current = {}; setAnswers({}); if (!conflict) journal.edit({}); redraw(n => n + 1); setResult(null); setError(""); }}><RotateCcw data-icon="inline-start" />Clear answers</Button>
      </>}
      onSeeHint={onSeeHint} nextHref={nextHref} />}
  </section>;
}
