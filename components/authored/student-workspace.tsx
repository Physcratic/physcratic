"use client";
import { PublicSolutionPanel, PublicSolutionUnavailable } from "./public-solution-panel";
import { PublicHints } from "./public-hints";
import type { PublicSolution } from "@/lib/authored-public-solution-contracts";
import { DocumentCard, ProblemDocumentTabs, ProblemFrame } from "@/components/physics/problem-frame";
import { Card, CardContent } from "@/components/ui/card";
import { publicSolutionPolicy } from "@/lib/authored-solution-policy";
import { PublicStatement } from "./public-statement";
import { useSWRConfig } from "swr";
import { PointsLine } from "@/components/practice-points/points-line";
import { isPracticePointsKey, useProblemPoints, useSolveMoment } from "@/hooks/use-practice-points";
import { SolveResult } from "@/components/practice-points/solve-result";
import { shownRating } from "@/lib/practice-points-next";
import { practicePointsCopy } from "@/lib/practice-points-contracts";
import { ReaderCompletion } from "@/components/personal-completions/reader-completion";
import {ProblemStatsPanel} from '@/components/community/problem-stats';
import {ReportControl} from '@/components/community/report-controls';
import {Discussions} from '@/components/community/discussions';
import { ProblemHeading } from "@/components/physics/problem-heading";
import { PublicAuthorName } from "./public-author-name";
import { AnswerWorkspace } from "@/components/physics/answer-workspace";
import { ProblemRoom } from "@/components/physics/problem-room";
import { WorkedSolution } from "./worked-solution";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { bareLabel } from "@/lib/part-colors";
import { FeedbackBox, PartChip, SolveSteps, StepNumber } from "@/components/physics/solve-ui";
import { AnswerCheckForm, type AnswerFieldOptions } from "@/components/physics/answer-check-form";
import { Input } from "@/components/ui/input";
import { FieldDescription, FieldLabel } from "@/components/ui/field";
import { InlineMath } from "@/components/physics/inline-math";
import { answerLimits, answerPart, answerableParts, bufferText, manualNote, savedResults, summaryOffersTryAgain, unitsLimit, withText } from "@/lib/authored-answer-form";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/authoring/editor-fields";
import {
  StudentSolverSession,
  solverBase,
  publicStudentRevision,
  studentRequest,
  studentReadError,
  StudentRequestError,
  submissionInfoSchema,
  formKey,
  expressionDraftError,
  type PublicRevision,
  type Viewer,
  type AnswerBuffer,
} from "@/lib/authored-student";
import type { AuthoredAttempt } from "@/lib/authored-attempt-contracts";
/** The saved receipt holds a part's result, so the form keeps no correct answers. A Solved note for one part of many would mislead. */
const noAnswers: Readonly<Record<string, string>> = Object.freeze({});
/** A saved attempt the checker could not judge for an access reason has no archive label, so it keeps this box. */
const accessOutcome = {
  label: "Ungraded",
  text: "Your answer was saved without an automatic correctness decision. Manual answers are ungraded.",
};
function answerText(a: AuthoredAttempt["answer"]) {
  return a.kind === "numeric"
    ? `${a.value} ${a.units || "(dimensionless)"}`
    : a.kind === "expression"
      ? a.expression
      : a.text || "(empty manual answer)";
}
function short(id: string) {
  return id.slice(0, 8);
}
function download(value: string, name: string) {
  const url = URL.createObjectURL(
      new Blob([value], { type: "application/json" }),
    ),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Availability = "loading" | "ready" | "stale" | "unavailable" | "error";
export function StudentWorkspace({
  problemId,
  viewer,
  statsEnabled=false,
  commentsEnabled=false,
  moderationEnabled=false,
  initialRevision,
  attributionEnabled=false,
  publicSolutionsEnabled=false,
  initialSolution,
  completionsEnabled = false,
  pointsEnabled = false,
}: {
  problemId: string;
  viewer: Viewer;
  statsEnabled?:boolean;
  commentsEnabled?:boolean;
  moderationEnabled?:boolean;
  /** The published revision read on the server, so the statement is in the HTML before any script runs. */
  initialRevision?: PublicRevision | null;
  attributionEnabled?: boolean;
  publicSolutionsEnabled?: boolean;
  initialSolution?: PublicSolution | null;
  completionsEnabled?: boolean;
  pointsEnabled?: boolean;
}) {
  const [revision, setRevision] = useState<PublicRevision | null>(initialRevision ?? null),
    [availability, setAvailability] = useState<Availability>(initialRevision ? "ready" : "loading"),
    [publicMessage, setPublicMessage] = useState(""),
    [authDenied, setAuthDenied] = useState(false);
  const [readingTab, setReadingTab] = useState("statement");
  const hadInitial = useRef(Boolean(initialRevision));
  const revisionRef = useRef(revision),
    requestId = useRef(0),
    needsReload = useRef(false),
    replacing = useRef(false),
    publicController = useRef<AbortController | undefined>(undefined),
    alive = useRef(true);
  const load = useCallback(
    async (replace = false) => {
      if (!replace && (replacing.current || needsReload.current)) return;
      replacing.current = replace;
      const serial = ++requestId.current;
      publicController.current?.abort();
      const controller = new AbortController();
      publicController.current = controller;
      if (replace) setAvailability("loading");
      try {
        const next = publicStudentRevision(
          await studentRequest(`${solverBase}/${problemId}`, {
            signal: controller.signal,
          }),
          problemId,
        );
        if (!alive.current || serial !== requestId.current) return;
        if (!replace && needsReload.current) return;
        if (
          !replace &&
          revisionRef.current &&
          next.id !== revisionRef.current.id
        ) {
          needsReload.current = true;
          setAvailability("stale");
          setPublicMessage(
            "A new revision is published. Your old input stays separate. Reload the current problem before a new submission.",
          );
          return;
        }
        needsReload.current = false;
        revisionRef.current = next;
        setRevision(next);
        setAvailability("ready");
        setPublicMessage("");
      } catch (e) {
        if (
          !alive.current ||
          controller.signal.aborted ||
          serial !== requestId.current
        )
          return;
        if (e instanceof StudentRequestError && e.status === 404) {
          needsReload.current = true;
          setAvailability("unavailable");
          setPublicMessage(
            "This problem is unpublished, deleted or unavailable. Its statement is hidden. Your own saved attempts and local work remain available.",
          );
        } else {
          setAvailability("error");
          setPublicMessage(
            "We could not confirm the current publication. New submissions are paused. Your local work is retained.",
          );
        }
      } finally {
        if (serial === requestId.current) replacing.current = false;
      }
    },
    [problemId],
  );
  useEffect(() => {
    alive.current = true;
    // With a server-rendered revision, check it quietly: a newer publication shows the existing "stale" notice.
    void load(!hadInitial.current);
    hadInitial.current = false;
    const focus = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    const timer = setInterval(focus, 30000);
    return () => {
      alive.current = false;
      publicController.current?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [load]);
  const invalidate = useCallback(() => {
    needsReload.current = true;
    setAvailability("stale");
    setPublicMessage(
      "The publication could not accept that revision. Reload the current problem before a new submission.",
    );
  }, []);
  const accountKey = "id" in viewer ? viewer.id : viewer.state;
  useEffect(() => setAuthDenied(false), [accountKey, viewer.state]);
  const denyAuth = useCallback(() => setAuthDenied(true), []);
  // The frame both problem pages share: document tabs on the left, the answer column after the statement.
  // The Worked solution tab is there only for a revision sealed as public. A legacy revision keeps its per-part button.
  const solutionTab = availability === "ready" && revision?.solutionPolicy === publicSolutionPolicy;
  // The answer form names the worked solution only when the tab shows it. With public solutions off, the tab only says it is unavailable.
  const workedSolution = solutionTab && publicSolutionsEnabled;
  // Hints show exactly when the worked solution would: the flag, the public policy and the published current revision
  // the server read them for. They come from that same read, so a stale or newer revision shows none.
  // Open hints are kept here, for this revision only, because the answer column holding them changes once the session loads.
  const pointsAccount = pointsEnabled && availability === "ready" && viewer.state === "verified" && !authDenied ? viewer.id : undefined;
  const points = useProblemPoints(`authored:${problemId.toLowerCase()}`, pointsAccount);
  const solve = useSolveMoment(pointsAccount, `authored:${problemId.toLowerCase()}`);
  // From the after-solve result: the solution tab, with focus on the document.
  const readSolution = useCallback(() => {
    setReadingTab("solution");
    requestAnimationFrame(() => { const target = document.getElementById("problem-document"); target?.scrollIntoView({ block: "start" }); target?.focus({ preventScroll: true }); });
  }, []);
  const { note } = points;
  const [openHints, setOpenHints] = useState<{ revision: string; shown: Record<string, number> }>({ revision: "", shown: {} });
  const showHint = useCallback((partId: string, count: number) => setOpenHints(current => ({ revision: revision?.id ?? "", shown: { ...(current.revision === revision?.id ? current.shown : {}), [partId]: count } })), [revision?.id]);
  // Private notes for the score. They repeat once the session is known, so help opened before that still counts.
  useEffect(() => {
    if (openHints.revision === revision?.id) for (const [part, count] of Object.entries(openHints.shown)) note({ opened: "hint", part, count });
  }, [openHints, revision?.id, note]);
  useEffect(() => { if (readingTab === "solution" && workedSolution) note({ opened: "solution" }); }, [readingTab, workedSolution, note]);
  const hints = workedSolution && revision && initialSolution?.problemId === problemId && initialSolution.revisionId === revision.id
    ? <PublicHints key={revision.id} solution={initialSolution} shown={openHints.revision === revision.id ? openHints.shown : {}} onShownChange={showHint} note={points.earning ? practicePointsCopy.hint : undefined} /> : null;
  // The steps strip lists only what this page has: Read, Answer, Check once the answer form is there, and Solution with the tab.
  const frame = (statement: ReactNode, answer: ReactNode, hasCheck = false) => {
    const ready = availability === "ready" && revision;
    const show = [1, 2, ...(hasCheck ? [3] : []), ...(solutionTab ? [4] : [])] as (1 | 2 | 3 | 4)[];
    return <>
      {ready && <SolveSteps show={show} hrefs={{ 1: "#problem-document", 2: "#answer-workspace", 3: "#step-check", 4: "#problem-document" }} onNavigate={(step) => { if (step === 1) setReadingTab("statement"); if (step === 4) setReadingTab("solution"); }} />}
      <ProblemFrame
        document={<ProblemDocumentTabs id="problem-document" value={readingTab} onValueChange={setReadingTab} listLabel="Problem steps" solutionNote={points.earning && workedSolution ? practicePointsCopy.solution : undefined} statementLabel={<><StepNumber>1</StepNumber>Problem statement</>} solutionLabel={solutionTab ? <><StepNumber>{show.length}</StepNumber>Worked solution</> : undefined}
          statement={ready ? <DocumentCard title="Problem statement" description={null}>{statement}</DocumentCard> : statement}
          solution={solutionTab && revision ? (publicSolutionsEnabled ? <PublicSolutionPanel key={revision.id} problemId={problemId} revisionId={revision.id} onStale={invalidate} initialSolution={initialSolution} /> : <PublicSolutionUnavailable />) : undefined} />}
        answer={answer}
      />
    </>;
  };
  return (
    <ProblemRoom>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
          <ProblemHeading title={availability === "ready" ? revision?.content.title ?? "Physics problem" : "Physics problem"} source="Community-authored problem" estimate={availability === "ready" ? revision?.content.estimatedDifficulty : null} tags={availability === "ready" ? [...(revision?.content.topicTags ?? []), ...(revision?.content.methodTags ?? [])] : []}>
            {availability === "ready" && revision && (attributionEnabled ? <PublicAuthorName key={`${problemId}:${revision.id}`} problemId={problemId} revisionId={revision.id} /> : <p className="min-h-6 text-sm text-muted-foreground">Published by Community author</p>)}
            {pointsEnabled && availability === "ready" && <PointsLine points={points} badge={false} />}
          </ProblemHeading>
          {completionsEnabled && availability === "ready" && revision && viewer.state === "verified" && !authDenied &&
            <ReaderCompletion key={viewer.id} account={viewer.id} problemKey={`authored:${problemId}`} />}
          {availability !== "ready" && <Button
            type="button"
            variant="outline"
            onClick={() => void load(true)}
            disabled={availability === "loading"}
          >
            {availability === "stale"
              ? "Reload current problem"
              : "Recheck publication"}
          </Button>}
        </div>
        {moderationEnabled && availability === "ready" && <ReportControl subject={{kind:'problem',key:`authored:${problemId}`}}/>}
        {statsEnabled && availability === "ready" && <ProblemStatsPanel problemKey={`authored:${problemId}`}/>}
        {availability === "loading" && (
          <p role="status">Loading the current published problem…</p>
        )}
        {publicMessage && (
          <div
            role="alert"
            className="rounded-lg border border-amber-600 bg-amber-500/5 p-5 text-sm leading-relaxed"
          >
            {publicMessage}
          </div>
        )}
        {viewer.state === "verified" && !authDenied ? (
          <PrivateWorkspace
            key={`${accountKey}:${problemId}`}
            userId={viewer.id}
            problemId={problemId}
            revision={revision}
            availability={availability}
            invalidate={invalidate}
            denyAuth={denyAuth}
            frame={frame}
            hints={hints}
            workedSolution={workedSolution}
            pointsNote={points.earning ? practicePointsCopy.partSolution : undefined}
            onSolution={(part) => note({ opened: "solution", part })}
            afterAnswer={pointsEnabled && <SolveResult {...solve} rating={shownRating(revision?.content.estimatedDifficulty)} onReadSolution={workedSolution ? readSolution : undefined} badges={points.newBadges} />}
          />
        ) : (
          frame(
            <PublicStatement
              revision={availability === "ready" ? revision : null}
              problemId={problemId}
            />,
            <AnswerWorkspace id="answer-workspace" className="scroll-mt-4"><Card className="min-w-0 shadow-none"><CardContent className="space-y-4 pt-6">
              <h2 className="text-lg font-semibold">
                {viewer.state === "unverified"
                  ? "Verify your email to submit"
                  : "Sign in to practise"}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {viewer.state === "loading"
                  ? "Checking your account. Published problem content stays available."
                  : viewer.state === "error" || authDenied
                    ? "We could not verify your session. Refresh the page to retry. Submissions are paused."
                    : viewer.state === "unverified"
                      ? "Use your email verification link, then sign in again. No answer will be sent until your account is verified."
                      : "Published statements and public attachments are open to everyone. A verified account is required to submit answers."}
              </p>
              <Button asChild className="min-h-11">
                <a href={`/sign-in?returnTo=${encodeURIComponent(`/dashboard/authored/${problemId}`)}`}>Sign in to submit</a>
              </Button>
            </CardContent></Card>{hints}</AnswerWorkspace>
          )
        )}
        {commentsEnabled && availability === "ready" && <Discussions moderationEnabled={moderationEnabled} problemKey={`authored:${problemId}`}/>}
    </ProblemRoom>
  );
}
function PrivateWorkspace({
  userId,
  problemId,
  revision,
  availability,
  invalidate,
  denyAuth,
  frame,
  hints,
  workedSolution,
  pointsNote,
  onSolution,
  afterAnswer,
}: {
  userId: string;
  problemId: string;
  revision: PublicRevision | null;
  availability: Availability;
  invalidate: () => void;
  denyAuth: () => void;
  /** Places the statement and the answer column in the shared problem frame. */
  frame: (statement: ReactNode, answer: ReactNode, hasCheck?: boolean) => ReactNode;
  /** The author's hints when the worked solution is public, or null. */
  hints: ReactNode;
  /** The Worked solution tab shows the solution, not only a note that it is unavailable. */
  workedSolution: boolean;
  /** One line about practice points beside a per-part solution button. */
  pointsNote?: string;
  /** A per-part solution was revealed. */
  onSolution: (partId: string) => void;
  /** The after-solve result, at the end of the answer column. */
  afterAnswer?: ReactNode;
}) {
  const { mutate } = useSWRConfig();
  const [session] = useState(() => {
    let storage;
    try {
      storage = window.sessionStorage;
    } catch {}
    return new StudentSolverSession(problemId, userId, storage);
  });
  const state = useSyncExternalStore(
    session.subscribe,
    session.snapshot,
    session.snapshot,
  );
  const [selected, setSelected] = useState("");
  const [info, setInfo] = useState<ReturnType<
      typeof submissionInfoSchema.parse
    > | null>(null),
    [infoError, setInfoError] = useState("");
  const infoSerial = useRef(0),
    infoAbort = useRef<AbortController | undefined>(undefined),
    mounted = useRef(true),
    resultRef = useRef<HTMLDivElement>(null),
    partTitle = useRef<HTMLHeadingElement>(null),
    seenResult = useRef<string | null>(null),
    retryFocus = useRef("");
  const revisionId = revision?.id;
  // Only the parts a student answers. A lead-in's text is in the statement, and it has no box and no attempt.
  const parts =
      answerableParts(revision?.content.sections.map((s) => ({
        parts: s.parts.map((p) => ({ ...p, sectionTitle: s.title })),
      })) ?? []),
    part = parts.find((p) => p.id === selected) ?? parts[0];
  const cancelInfo = useCallback(() => {
    infoSerial.current++;
    infoAbort.current?.abort();
  }, []);
  useEffect(() => {
    session.activate();
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.dispose();
      cancelInfo();
    };
  }, [session, cancelInfo]);
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => {
      if (
        state.book.pending ||
        Object.keys(state.book.buffers).length ||
        state.rawRecovery !== null
      ) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [state.book, state.rawRecovery]);
  const firstPartId = parts[0]?.id ?? "";
  useEffect(() => {
    setSelected(firstPartId);
  }, [revisionId, firstPartId]);
  const refreshInfo = useCallback(async () => {
    if (!revisionId || availability !== "ready") return;
    const serial = ++infoSerial.current;
    infoAbort.current?.abort();
    const controller = new AbortController();
    infoAbort.current = controller;
    setInfoError("");
    setInfo(null);
    try {
      const data = submissionInfoSchema.parse(
        await studentRequest(`${solverBase}/${problemId}/submission-info`, {
          signal: controller.signal,
        }),
      );
      if (!mounted.current || serial !== infoSerial.current) return;
      if (data.problemId !== problemId || data.revisionId !== revisionId) {
        invalidate();
        return;
      }
      setInfo(data);
    } catch (e) {
      if (!mounted.current || serial !== infoSerial.current) return;
      if (e instanceof StudentRequestError && [401, 403].includes(e.status))
        denyAuth();
      setInfoError(studentReadError(e));
      if (e instanceof StudentRequestError && [404, 409].includes(e.status))
        invalidate();
    }
  }, [revisionId, availability, problemId, invalidate, denyAuth]);
  useEffect(() => {
    void refreshInfo();
    return cancelInfo;
  }, [refreshInfo, cancelInfo]);
  useEffect(() => {
    const a = state.lastResult;
    if (!a || seenResult.current === a.id) return;
    seenResult.current = a.id;
    void mutate(key => Array.isArray(key) && key[1] === userId && ["/api/problem-progress", "/api/dashboard"].includes(key[0]));
    void mutate(key => isPracticePointsKey(key, userId));
    setInfo((current) =>
      current && a.revisionId === current.revisionId
        ? {
            ...current,
            parts: current.parts.map((p) =>
              p.partId === a.partId &&
              BigInt(p.attemptsUsed) < BigInt(a.attemptNumber)
                ? { ...p, attemptsUsed: a.attemptNumber }
                : p,
            ),
          }
        : current,
    );
    if (part?.id === a.partId && revisionId === a.revisionId)
      requestAnimationFrame(() => resultRef.current?.focus());
  }, [state.lastResult, part?.id, revisionId, mutate, userId]);
  useEffect(() => {
    if ([401, 403].includes(state.lastStatus)) denyAuth();
  }, [state.lastStatus, denyAuth]);
  useEffect(() => {
    const pending = state.book.pending;
    if (
      [404, 409].includes(state.lastStatus) &&
      pending?.body.revisionId === revision?.id
    )
      invalidate();
  }, [state.lastStatus, state.book.pending, revision?.id, invalidate]);
  const jump = (partId: string) => {
    setSelected(partId);
    requestAnimationFrame(() => {
      document
        .getElementById("answer-workspace")
        ?.scrollIntoView({ block: "start" });
      partTitle.current?.focus({ preventScroll: true });
    });
  };
  const key = revision && part ? formKey(revision.id, part.id) : "",
    buffer =
      revision && part
        ? session.buffer(revision.id, part.id, part.answerMode)
        : null,
    receipt = state.book.receipts[key],
    pending = state.book.pending,
    pendingHere = Boolean(
      pending &&
        revision &&
        part &&
        pending.body.revisionId === revision.id &&
        pending.body.partId === part.id,
    ),
    ready = availability === "ready" && info?.revisionId === revision?.id;
  // Try again clears the saved attempt, which enables the fields again. Focus then goes to this part's answer field.
  useEffect(() => {
    if (!retryFocus.current) return;
    if (retryFocus.current !== key) {
      retryFocus.current = "";
      return;
    }
    if (receipt) return;
    retryFocus.current = "";
    requestAnimationFrame(() => {
      partTitle.current
        ?.closest("section")
        ?.querySelector<HTMLElement>("math-field, textarea:not(:disabled), input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not(:disabled)")
        ?.focus();
    });
  }, [key, receipt]);
  const tryAgain = () => {
    if (!revision || !part) return;
    retryFocus.current = key;
    session.startAnother(revision.id, part.id);
  };
  const [, clock] = useState(0);
  useEffect(() => {
    if (!state.retryAt) return;
    const timer = setInterval(() => clock((x) => x + 1), 1000);
    return () => clearInterval(timer);
  }, [state.retryAt]);
  const remaining = Math.max(0, Math.ceil((state.retryAt - Date.now()) / 1000));
  // The saved attempt drawn with the archive's words. Access outcomes have no archive label and keep their own box.
  const partInfo = part ? info?.parts.find((p) => p.partId === part.id) : undefined,
    results = receipt ? savedResults(receipt.attempt, partInfo?.unit ?? "") : null,
    verdict = Boolean(results),
    offersTryAgain = results ? summaryOffersTryAgain(results) : false,
    checkPart = part ? answerPart(part, parts.indexOf(part), partInfo?.symbols ?? [], partInfo?.unit ?? "") : null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="min-h-11 text-xs underline"
          onClick={() =>
            download(
              state.rawRecovery ?? JSON.stringify(state.book, null, 2),
              `physcratic-local-work-${problemId}.json`,
            )
          }
        >
          Download my local work
        </button>
      </div>
      {state.recoveryNotice && (
        <p role="status" className="text-sm text-muted-foreground">
          {state.recoveryNotice}
        </p>
      )}
      {state.storageWarning && (
        <p
          role="alert"
          className="rounded-lg border border-amber-600 p-4 text-sm"
        >
          {state.storageWarning}
        </p>
      )}
      {state.rawRecovery !== null && (
        <p role="alert" className="rounded-lg border p-4 text-sm">
          A preserved recovery copy could not be read. Download it before
          replacing anything. New submissions are paused.
        </p>
      )}
      {pending && (
        <section
          aria-label="Original submission recovery"
          className="space-y-3 rounded-lg border border-amber-600 bg-amber-500/5 p-5"
        >
          <h2 className="font-semibold">
            {state.busy
              ? "Saving submission…"
              : "Resolve the original submission"}
          </h2>
          <p className="text-sm leading-relaxed">
            Original revision{" "}
            <code>{short(pending.body.revisionId)}</code>, part{" "}
            <code>{short(pending.body.partId)}</code>. A
            retry sends this original answer and key. It never changes revisions
            or creates a new intended attempt.
          </p>
          <p className="break-words whitespace-pre-wrap rounded-md bg-background p-3 text-sm">
            {answerText(pending.body.answer)}
          </p>
          {state.error && (
            <p role="alert" className="text-sm">
              {state.error}
            </p>
          )}
          {pending.rejected ? (
            <Button
              type="button"
              variant="outline"
              disabled={state.busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Close this rejected submission? Your local answer stays tied to its original revision. A new attempt needs a fresh explicit submit.",
                  )
                )
                  session.closeRejected();
              }}
            >
              Keep local work and close rejected submission
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={state.busy || remaining > 0}
              onClick={() => void session.retry()}
            >
              {state.busy
                ? "Saving…"
                : remaining
                  ? `Retry original in ${remaining}s`
                  : "Retry original submission"}
            </Button>
          )}
        </section>
      )}
      {!pending && state.error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive p-4 text-sm"
        >
          {state.error}
        </p>
      )}
        {frame(
          <PublicStatement
            revision={availability === "ready" ? revision : null}
            problemId={problemId}
            onAnswer={jump}
          />,
          <AnswerWorkspace id="answer-workspace" className="scroll-mt-4">
            <section className="space-y-5 rounded-xl border bg-card p-5">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  aria-hidden="true"
                  className="size-5 text-muted-foreground"
                />
                <h2
                  ref={partTitle}
                  tabIndex={-1}
                  className="text-lg font-semibold"
                >
                  Submit an answer
                </h2>
              </div>
              {part && (parts.length > 1 || part.sectionTitle) && <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{parts.length > 1 && <PartChip>Part {bareLabel(part.label) || parts.indexOf(part) + 1}</PartChip>}{part.sectionTitle}</p>}
              {availability === "ready" && revision && part && buffer && checkPart ? (
                <>
                  {parts.length > 1 && <Field label="Choose part">
                    {(id) => (
                      <select
                        id={id}
                        className={inputClass}
                        value={part.id}
                        onChange={(e) => setSelected(e.target.value)}
                      >
                        {parts.map((p, i) => (
                          <option key={p.id} value={p.id}>
                            {i + 1}. {p.sectionTitle || "Section"}, Part{" "}
                            {bareLabel(p.label) || i + 1}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>}
                  {receipt && !verdict && (
                    <div
                      ref={resultRef}
                      tabIndex={-1}
                      role="status"
                      aria-live="polite"
                      className="focus:outline-none"
                    >
                      <FeedbackBox
                        titleAs="h3"
                        tone="neutral"
                        title={`${accessOutcome.label}, saved attempt ${receipt.attempt.attemptNumber}`}
                      >
                        <p>{accessOutcome.text}</p>
                        <p className="break-words text-xs">
                          {attemptRecord(receipt.attempt)}
                        </p>
                        <div className="pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11 bg-background"
                            disabled={state.busy || Boolean(pending) || !ready}
                            onClick={tryAgain}
                          >
                            Try again
                          </Button>
                        </div>
                      </FeedbackBox>
                    </div>
                  )}
                  <AnswerCheckForm
                    parts={[checkPart]}
                    answers={{ [part.id]: bufferText(buffer) }}
                    onAnswerChange={(_, value) => session.edit(revision.id, part.id, withText(buffer, value))}
                    check={() => {
                      if (ready) void session.submit(revision.id, part.id, part.answerMode);
                    }}
                    results={results}
                    saved
                    correctAnswers={noAnswers}
                    correctMessages={noAnswers}
                    busy={state.busy}
                    error=""
                    reasoningBoxes
                    locked={receipt ? "Attempt already saved" : pendingHere || state.rawRecovery !== null}
                    checkDisabled={!ready || Boolean(pending) || Boolean(receipt) || state.rawRecovery !== null}
                    onTryAgain={tryAgain}
                    tryAgainDisabled={state.busy || Boolean(pending) || !ready}
                    focusableCheckHeading
                    workedSolution={workedSolution}
                    showCheckIntro={false}
                    fieldOptions={(_, fieldId) => fieldOptions(buffer, fieldId, state.busy || Boolean(receipt) || pendingHere || state.rawRecovery !== null, (next) => session.edit(revision.id, part.id, next), manualNote(checkPart.help, workedSolution))}
                    notices={receipt && verdict && (
                      <div ref={resultRef} tabIndex={-1} role="status" className="focus:outline-none">
                        <p className="break-words text-sm text-muted-foreground">
                          Saved attempt {receipt.attempt.attemptNumber}. {attemptRecord(receipt.attempt)}
                        </p>
                      </div>
                    )}
                    footer={receipt && verdict && !offersTryAgain && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={state.busy || Boolean(pending) || !ready}
                        onClick={tryAgain}
                      >
                        {receipt.attempt.status === "correct" ? "Start another attempt" : "Try again"}
                      </Button>
                    )}
                  />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Load the current publication to answer a part. Your input and
                  original retry records are retained.
                </p>
              )}
              {availability !== "ready" && (
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  Current publication must be reloaded before a new submission.
                </p>
              )}
              {infoError && (
                <div role="alert" className="space-y-2 text-sm">
                  <p>{infoError}</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void refreshInfo()}
                  >
                    Recheck submission access
                  </Button>
                </div>
              )}
              {availability === "ready" && !info && !infoError && (
                <p role="status" className="text-sm text-muted-foreground">
                  Checking submission access…
                </p>
              )}
              {info && Number(info.parts.find((p) => p.partId === part?.id)?.attemptsUsed ?? "0") > 0 && (
                <p className="text-sm text-muted-foreground">
                  {info.parts.find((p) => p.partId === part?.id)?.attemptsUsed} saved{" "}
                  {info.parts.find((p) => p.partId === part?.id)?.attemptsUsed === "1" ? "attempt" : "attempts"} on this part.
                </p>
              )}
              {state.message && (
                <p
                  role="status"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {state.message}
                </p>
              )}
            </section>
            {availability === "ready" && revision && !revision.solutionPolicy && part && <WorkedSolution key={`${revision.id}:${part.id}`} partLabel={bareLabel(part.label) || String(parts.indexOf(part) + 1)} problemId={problemId} revisionId={revision.id} partId={part.id} onStale={invalidate} onAuth={denyAuth} pointsNote={pointsNote} onOpened={() => onSolution(part.id)} />}
            {hints}
            {afterAnswer}
          </AnswerWorkspace>,
          Boolean(availability === "ready" && revision && part && buffer),
        )}
    </div>
  );
}
/** The server record line of a saved attempt. */
function attemptRecord(a: AuthoredAttempt) {
  return `${a.solutionEvidence ? "" : a.assisted ? "Assisted (server record). " : "Unassisted (server record). "}Submitted answer: ${answerText(a.answer)}`;
}
/** Input limits match the stored buffer. A numeric part adds its Units box and an expression its draft error. */
function fieldOptions(buffer: AnswerBuffer, fieldId: string, off: boolean, onChange: (next: AnswerBuffer) => void, note: string): AnswerFieldOptions {
  const maxLength = answerLimits[buffer.kind];
  if (buffer.kind === "numeric")
    return {
      maxLength,
      inlineHelp: true,
      inlineHelpContent: <>Enter <InlineMath latex={"1.5\\times 10^{5}"} fallback="1.5 × 10⁵" /> as 1.5e5 and <InlineMath latex={"2\\times 10^{-3}"} fallback="2 × 10⁻³" /> as 2e-3.</>,
      after: (
        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor={`${fieldId}-units`}>Units</FieldLabel>
          <Input id={`${fieldId}-units`} className="h-11 min-w-0" value={buffer.units} maxLength={unitsLimit} autoComplete="off" spellCheck={false} disabled={off} aria-describedby={`${fieldId}-units-help`} onChange={(e) => onChange({ ...buffer, units: e.target.value })} />
          <FieldDescription id={`${fieldId}-units-help`}>Empty if dimensionless</FieldDescription>
        </div>
      ),
    };
  if (buffer.kind === "expression") {
    const error = expressionDraftError(buffer.expression);
    return {
      maxLength,
      inlineHelp: true,
      loadTimeoutMs: 10000,
      checkSymbols: !error,
      invalid: Boolean(error),
      describedBy: `${fieldId}-limit`,
      after: <p id={`${fieldId}-limit`} role="status" aria-live="polite" className="text-sm text-destructive empty:hidden">{error}</p>,
    };
  }
  return { maxLength, note };
}
