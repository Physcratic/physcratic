"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BookOpen, Check, ChevronDown, CircleAlert, Eye, ImagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MathAnswerField } from "@/components/physics/math-answer-field";
import { PartChip } from "@/components/physics/solve-ui";
import { displayName } from "@/lib/answer-reader";
import { physicsTopics, resolvePhysicsTag } from "@/lib/physics-taxonomy";
import { addTag, hasTag } from "@/lib/studio-tags";
import type { EditorDraft } from "@/lib/problem-authoring-editor";
import { Field, inputClass } from "./editor-fields";
import { PartOptions } from "./advanced-part-options";
import { CaptionField, ExtraBlocksGroup, moreBlocksText } from "./simple-blocks";
import { DifficultyRatingField } from "./difficulty-rating-field";
import { MediaImage } from "./media-controls";
import { BlockOrder } from "./block-order";
import { useImageUpload } from "./image-upload";
import { RichMathText } from "./rich-math-text";
import { MediaAttachments, SolutionPdfField } from "./media-controls";
import { PROBLEM_OPTIONS_ERROR_ID, ProblemMoreOptions, SIMPLE_TEXT_SCOPE } from "./simple-more-options";
import { BlocksEditor } from "./editor-fields";
import { useConfirm } from "./confirm-sheet";
import { REVEAL_EVENT } from "@/components/tour/tours";
import { StepButton, StepNav, StudioBar, type StepStatus } from "./studio-flow";
import { STEP_NAMES, STUDIO_STEPS, blockerJump, fieldStep, stepSummary, type StudioStep } from "./studio-steps";
import {
  ADAPTED_RIGHTS_TEXT,
  RIGHTS_TEXT,
  UNITS,
  setQuestionBlocks,
  setSolutionBlocks,
  withFirstCaption,
  opensInPdfMode,
  extraBlocks,
  issueTarget,
  addPart,
  allParts,
  answerText,
  applyAnswer,
  blocksSpans,
  captionOf,
  boxOwnsAnswer,
  isHandGraded,
  isLeadIn,
  answersWithSubParts,
  formerLeadIns,
  contextPictureOf,
  ensureSimpleShape,
  mathSymbols,
  movePart,
  addSubPart,
  canMovePart,
  canRemovePart,
  groupOf,
  isNested,
  nextSubLabel,
  nextTopLetter,
  partNeedsAnswerOptions,
  problemOptionsHaveContent,
  pictureOf,
  setSimpleAnswerMode,
  setDefaultAnswer,
  privateFor,
  readAnswer,
  removeContextPicture,
  removePart,
  replacePartImages,
  moveBlockTo,
  splitTextAt,
  removePicture,
  replaceContextPicture,
  replacePicture,
  rightsState,
  setContextPictureAlt,
  setDifficulty,
  setIntro,
  setPictureAlt,
  setQuestion,
  setRights,
  setSolution,
  setSourceChoice,
  setSourceText,
  replaceWordingWithTick,
  setUnits,
  setHideUnit,
  sourceState,
  simpleIssues,
  hasSolutionPdf,
  describeTestResult,
  testAnswer,
  unitHint,
  type Key,
} from "./simple-model";

export const TITLE_PLACEHOLDER = "Bending Beams";

const labelClass = "block text-lg font-semibold leading-snug";
const fieldClass = `${inputClass} min-h-12 border-2 text-base focus-visible:border-ring`;

function ErrorLine({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-base text-destructive">
      <CircleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export type SimpleProps = {
  draft: EditorDraft;
  userId: string;
  edit: (fn: (d: EditorDraft) => void) => void;
  /** True while saving, uploading or recovering. */
  locked: boolean;
  /** True until the first draft is saved to the server. Pictures and Publish wait for it. */
  provisional: boolean;
  /** Messages from the publish rules that Simple has no field for. */
  otherIssues: string[];
  onPublish: () => void;
  publishing: boolean;
  /** Unpublishes the problem after asking. Given by the editor, which owns saving. */
  onUnpublish?: () => void;
  /** Opens the editor's Student preview. The Review step offers it. */
  onPreview?: () => void;
  /** The parts whose manual key a save in this editing session wrote through withLeadInKeys. */
  autoLeadIns?: ReadonlySet<string>;
};
const noAutoLeadIns: ReadonlySet<string> = new Set();

export function SimpleEditor(props: SimpleProps) {
  const { draft, userId, edit: putEdit, locked, provisional, otherIssues, onPublish, publishing, onUnpublish, onPreview, autoLeadIns = noAutoLeadIns } = props;
  // Every edit Simple makes is the author's. A draft the editor puts in place, such as a load, a saved copy or a restore,
  // does not come through here, so the lead-in reset below can tell the two apart.
  const byAuthor = useRef(false);
  const edit = useCallback((fn: (d: EditorDraft) => void) => { byAuthor.current = true; putEdit(fn); }, [putEdit]);
  const confirm = useConfirm();
  const workflowKey = `physcratic.studio.files.v1:${userId}:${draft.problemId}`;
  /** What the author typed for each answer, which can be ahead of the saved key when it cannot be read yet. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [attempted, setAttempted] = useState(false);
  const [fileFirst, setFileFirst] = useState(() => {
    try { const value = sessionStorage.getItem(workflowKey); if (value === "files" || value === "text") return value === "files"; } catch { /* View choice is optional. */ }
    return opensInPdfMode(draft);
  });
  useEffect(() => { try { sessionStorage.setItem(workflowKey, fileFirst ? "files" : "text"); } catch { /* Saved content and recovery remain authoritative. */ } }, [workflowKey, fileFirst]);
  const [workflowError, setWorkflowError] = useState("");
  const parts = allParts(draft);
  // Parts the author chose to hand-grade, kept in this browser only. It is a view choice, like the PDF choice above.
  const gradedKey = `physcratic.studio.explain.v1:${userId}:${draft.problemId}`;
  const [handGraded, setHandGraded] = useState<ReadonlySet<string>>(() => {
    try { return new Set<string>(JSON.parse(localStorage.getItem(gradedKey) ?? "[]")); } catch { return new Set<string>(); }
  });
  function markHandGraded(partId: string, on: boolean) {
    const next = new Set(handGraded);
    if (on) next.add(partId); else next.delete(partId);
    setHandGraded(next);
    try { localStorage.setItem(gradedKey, JSON.stringify([...next])); } catch { /* The choice only lasts for this visit. */ }
  }
  const issues = simpleIssues(draft, typed, fileFirst, handGraded);
  const shown = (field: string) => issues.find((i) => i.field === field && (attempted || touched[field]));
  const touch = (field: string) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  const rights = rightsState(draft);
  const blocked = issues.length > 0 || otherIssues.length > 0;
  // More options for the whole problem opens when the problem loads with saved content in it, and when Publish reports an error inside it.
  // Nothing else opens it, so once the author closes it, typing elsewhere never brings it back. Only the next Publish does.
  const optionsIssue = shown("options:problem")?.message;
  const [moreOpen, setMoreOpen] = useState(() => problemOptionsHaveContent(draft) || fileFirst);

  // A draft can have no part yet. Simple starts it with part a.
  const noParts = parts.length === 0;
  useEffect(() => {
    if (noParts && !locked) putEdit((d) => ensureSimpleShape(d));
  }, [noParts, locked, putEdit]);
  // A lead-in that loses its sub-parts keeps the manual key a save gave it. In the steps it goes back to an empty answer,
  // so the bar and Publish both ask for the final answer. Only when the author removed the sub-parts in this session and
  // this session's save wrote the key. A manual key that came with the draft is the author's, so it stays. In PDF mode a
  // saved manual key is the author's pick, so it stays too.
  const before = useRef(draft);
  useEffect(() => {
    const prev = before.current;
    if (prev === draft) return;
    before.current = draft;
    const authored = byAuthor.current;
    byAuthor.current = false;
    if (fileFirst || locked) return;
    const ids = formerLeadIns(prev, draft, { byAuthor: authored, written: autoLeadIns, marked: handGraded });
    if (ids.length) putEdit((d) => { for (const id of ids) setDefaultAnswer(d, id); });
  }, [draft, fileFirst, locked, handGraded, autoLeadIns, putEdit]);

  function answerChanged(partId: string, text: string) {
    setTyped((t) => ({ ...t, [partId]: text }));
    const read = readAnswer(text);
    edit((d) => applyAnswer(d, partId, read, text));
  }
  // The step on screen. It only changes when the author moves, never on an edit or an autosave.
  const [step, setStep] = useState<StudioStep>("question");
  /** Where focus goes after the next step change: the step heading, or the fields to focus, highest on the page first. */
  const [focusAfter, setFocusAfter] = useState<{ targets: string[] } | null>(null);
  const headings = useRef<Partial<Record<StudioStep, HTMLHeadingElement | null>>>({});
  const root = useRef<HTMLDivElement>(null);
  function goStep(to: StudioStep, targets: string[] = []) {
    setStep(to);
    setFocusAfter({ targets });
  }
  useEffect(() => {
    if (!focusAfter) return;
    const { targets } = focusAfter;
    setFocusAfter(null);
    requestAnimationFrame(() => {
      if (targets.length) return focusFields(targets);
      root.current?.scrollIntoView({ block: "start" });
      headings.current[step]?.focus({ preventScroll: true });
    });
  }, [focusAfter, step]);
  // The guided tour asks for the step its next target is on.
  useEffect(() => {
    const reveal = (event: Event) => {
      const to = (event as CustomEvent<string>).detail as StudioStep;
      if (STUDIO_STEPS.includes(to)) setStep(to);
    };
    window.addEventListener(REVEAL_EVENT, reveal);
    return () => window.removeEventListener(REVEAL_EVENT, reveal);
  }, []);
  /** Focuses the highest of these fields that is on screen. */
  function focusFields(targets: string[]) {
    const hosts = targets
      .map((target) => document.querySelector<HTMLElement>(`[data-simple-field="${CSS.escape(target)}"]`))
      .filter((host): host is HTMLElement => Boolean(host) && !host!.closest("[hidden]"))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const host = hosts[0];
    // For the whole problem's More options the error line takes focus, so it is read out, not the first field inside.
    const alert = host?.dataset.simpleField === "o:problem" ? document.getElementById(PROBLEM_OPTIONS_ERROR_ID) : null;
    const control = alert ?? (host?.matches("input,textarea") ? host : (host?.querySelector<HTMLElement>("input,textarea,[contenteditable=true],math-field") ?? host?.querySelector<HTMLElement>("button,select")));
    (control ?? host)?.focus();
    (control ?? host)?.scrollIntoView({ block: "center" });
  }
  function publish() {
    setAttempted(true);
    if (blocked) {
      // An error that belongs in More options opens it again, even after the author closed it.
      // In PDF mode the card picture, the main question's picture, is in More options too.
      // The picture for the card only is always there.
      if (issues.some((issue) => issue.field === "options:problem" || issue.field === "picture:card" || (fileFirst && issue.field === "picture:main"))) setMoreOpen(true);
      // Every missing item shows its message at once. Focus goes to the one highest on the page.
      const targets = issues.map((issue) => issueTarget(issue.field));
      if (fileFirst) {
        requestAnimationFrame(() => focusFields(targets));
        return;
      }
      // In the steps, the earliest step with something left opens, and focus goes to its first field.
      const rank = (field: string) => STUDIO_STEPS.indexOf(fieldStep(field) ?? "review");
      const first = [...issues].sort((a, b) => rank(a.field) - rank(b.field))[0];
      if (!first) return;
      const to = fieldStep(first.field) ?? "review";
      goStep(to, issues.filter((i) => (fieldStep(i.field) ?? "review") === to).map((i) => issueTarget(i.field)));
      return;
    }
    onPublish();
  }
  const summary = stepSummary(draft);
  // Simple asks for a worked solution. It is a nudge, so the step is not marked done while it is asked, and it is not counted.
  const nudged = (s: StudioStep) => issues.some((i) => fieldStep(i.field) === s);
  const statusOf = (s: StudioStep): StepStatus => {
    const left = s === "review" ? summary.counts.review : summary.counts[s];
    if (left > 0) return "left";
    if (s === "review") return summary.blockers.length === 0 ? "done" : "open";
    return nudged(s) ? "open" : "done";
  };
  const barItems = summary.blockers.map((b, i) => {
    const jump = blockerJump(b, draft);
    // Simple words most rules at its own field. When this blocker's field has no message of Simple's, the first one on the same step says it.
    const own = issues.find((issue) => issueTarget(issue.field) === issueTarget(jump.field)) ?? issues.find((issue) => fieldStep(issue.field) === jump.step);
    if (own) jump.field = own.field;
    const target = issueTarget(jump.field);
    // A rule Simple has no message for is said in the server's own words.
    const said = own?.message ?? b.message;
    return {
      key: `${b.code}:${b.partId ?? ""}:${b.blockId ?? ""}:${i}`,
      label: said ? `${STEP_NAMES[jump.step]}: ${said}` : STEP_NAMES[jump.step],
      onGo: () => {
        touch(jump.field);
        if (jump.field === "options:problem" || jump.field === "picture:card") setMoreOpen(true);
        goStep(jump.step, [target]);
      },
    };
  });

  const titleField = <>
      <div className="space-y-3">
        <label htmlFor="simple-title" className={labelClass}>Title</label>
        <input
          id="simple-title"
          data-simple-field="title"
          className={fieldClass}
          placeholder={TITLE_PLACEHOLDER}
          maxLength={200}
          value={draft.content.title}
          aria-invalid={shown("title") ? true : undefined}
          aria-describedby={shown("title") ? "simple-title-error" : undefined}
          onBlur={() => touch("title")}
          onChange={(e) => edit((d) => void (d.content.title = e.target.value))}
        />
        {shown("title") && <ErrorLine id="simple-title-error">{shown("title")!.message}</ErrorLine>}
      </div>

  </>;
  const metadata = <>
      <SourceField draft={draft} edit={edit} touch={touch} issue={shown("source")?.message} />

      <DifficultyRatingField stored={draft.content.estimatedDifficulty} save={(text) => { let saved = false; edit((d) => void (saved = setDifficulty(d, text))); return saved; }} tour attempted={attempted} />

      <TopicRow values={draft.content.topicTags} change={(v) => edit((d) => void (d.content.topicTags = v))} issue={shown("topics")?.message} />

  </>;
  const pdfChoice = <div className="space-y-2">
      <label className="flex min-h-11 items-center gap-3 text-base">
        <input type="checkbox" className="size-5" checked={fileFirst} onChange={e => {
          if (Object.values(typed).some(value => readAnswer(value).kind === "error")) { setWorkflowError("Fix the final answer first, then switch."); return; }
          setTyped({}); setWorkflowError(""); setFileFirst(e.target.checked);
        }} />
        Upload PDFs instead
      </label>
      {workflowError && <p role="alert" className="text-sm text-destructive">{workflowError}</p>}
  </div>;
  const partEditors = (partStep?: PartStep) => parts.map(({ part, position }) => (
        <PartEditor
          key={part.id}
          step={partStep}
          draft={draft}
          partId={part.id}
          first={position === 0}
          fileFirst={fileFirst}
          multipart={parts.length > 1}
          letter={part.label || String(position + 1)}
          typed={part.id in typed ? typed[part.id] : answerText(privateFor(draft, part.id).key)}
          canRemove={canRemovePart(draft, part.id)}
          nested={isNested(draft, part.id)}
          provisional={provisional}
          questionIssue={shown(`question:${part.id}`)?.message}
          solutionIssue={shown(`solution:${part.id}`)?.message}
          answerIssue={shown(`answer:${part.id}`)?.message}
          unitIssue={shown(`units:${part.id}`)?.message}
          pictureIssue={shown(`picture:${part.id}`)?.message}
          optionsIssue={shown(`options:${part.id}`)?.message}
          solutionOptionsIssue={shown(`solution-options:${part.id}`)?.message}
          touch={touch}
          edit={edit}
          onAnswer={(text) => answerChanged(part.id, text)}
          handGraded={isHandGraded(draft, part.id, handGraded, fileFirst)}
          onHandGraded={(on) => markHandGraded(part.id, on)}
          onForgetTyped={() => setTyped((t) => Object.fromEntries(Object.entries(t).filter(([id]) => id !== part.id)))}
          onRemove={async () => {
            const title = groupOf(draft, part.id).length > 1 ? `Remove part ${part.label}, its sub-parts and their answers?` : "Remove this part and its answer?";
            if (!(await confirm({ title, confirmLabel: "Remove part", danger: true }))) return;
            edit((d) => removePart(d, part.id));
          }}
        />
      ));
  const addPartButton = <Button type="button" variant="outline" className="min-h-12 border-2 text-base" disabled={parts.length >= 50} onClick={() => edit((d) => addPart(d))}>
        <Plus aria-hidden="true" className="mr-2 size-5" />
        Add part {nextTopLetter(draft)}
      </Button>;
  const moreOptions = <ProblemMoreOptions draft={draft} edit={edit} open={moreOpen} onOpenChange={setMoreOpen} issue={optionsIssue} pdf={pdfChoice} onUnpublish={draft.state === "published" ? onUnpublish : undefined}
    card={{ provisional, issue: shown("picture:main")?.message, fieldKey: fileFirst ? "p:main" : undefined, onTouch: () => touch("picture:main") }}
    cardOnly={{ issue: shown("picture:card")?.message, onTouch: () => touch("picture:card") }} />;
  const saved = sourceState(draft);
  // A draft saved earlier with the author's own rights wording keeps it, and it still publishes. It can only be swapped for the tick.
  const rightsField = saved.choice === "advanced" ? (
          <div className="space-y-2" data-simple-field="rights">
            <p className="text-base font-medium">Your rights statement</p>
            <p className="whitespace-pre-wrap break-words text-base">{saved.wording}</p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 border-2 text-base"
              onClick={async () => {
                if (!(await confirm({ title: "Use the tick box instead?", message: "Your own wording is removed, and you tick the box before you publish.", confirmLabel: "Use the tick box" }))) return;
                edit((d) => replaceWordingWithTick(d));
              }}
            >
              Use the tick box instead
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="flex min-h-11 items-start gap-3 text-base">
              <input
                id="simple-rights"
                data-simple-field="rights"
                type="checkbox"
                className="mt-1 size-6 shrink-0"
                checked={rights === "ticked"}
                aria-describedby={shown("rights") ? "simple-rights-error" : undefined}
                onChange={(e) => {
                  touch("rights");
                  edit((d) => setRights(d, e.target.checked));
                }}
              />
              <span>{sourceState(draft).choice === "adapted" ? ADAPTED_RIGHTS_TEXT : RIGHTS_TEXT}</span>
            </label>
            {shown("rights") && <ErrorLine id="simple-rights-error">{shown("rights")!.message}</ErrorLine>}
          </div>
        );
  const publishLabel = publishing ? "Working…" : provisional && !blocked ? "Saving your first draft…" : draft.state === "published" ? "Publish new version" : "Publish";
  const studentLink = draft.state === "published" && (
          <a
            href={`/dashboard/authored/${draft.problemId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4"
          >
            Open the problem as a student sees it
          </a>
        );

  if (fileFirst) return (
    <fieldset disabled={locked} className="mx-auto min-w-0 max-w-2xl space-y-12 disabled:opacity-70" data-tour-mode="pdf">
      <legend className="sr-only">Problem</legend>

      <div className="space-y-4">
      {titleField}
      <p className="text-sm text-muted-foreground">Upload a statement PDF or add images to the parts. Files must be at most 3 MB.</p>
      <fieldset disabled={provisional} className="min-w-0" data-simple-field="statement" data-tour="studio-pdf"><legend className="sr-only">PDF attachments</legend><MediaAttachments draft={draft} edit={edit} /></fieldset>
      </div>
      {metadata}

      <details className="rounded-lg border p-4"><summary className="min-h-11 cursor-pointer text-sm font-medium">Optional typed statement</summary><div className="pt-4"><MainQuestion draft={draft} edit={edit} provisional={provisional} touch={touch} withPicture={false} /></div></details>

      {partEditors()}
      {addPartButton}

      {moreOptions}

      <div className="space-y-5 border-t-2 pt-8">
        {rightsField}
        {attempted && issues.length > 0 && <ul role="alert" className="space-y-1 text-sm text-destructive">{issues.map(issue => <li key={issue.field}>{issue.message}</li>)}</ul>}
        {attempted && otherIssues.length > 0 && (
          <ul role="alert" className="space-y-1 text-base text-destructive">
            {otherIssues.slice(0, 4).map((m, i) => (
              <li key={i}>{m} Review the fields above.</li>
            ))}
          </ul>
        )}
        <Button
          type="button"
          size="lg"
          data-tour="studio-publish"
          className="min-h-12 w-full text-base sm:w-auto sm:px-10"
          disabled={locked || (provisional && !blocked)}
          onClick={publish}
        >
          {publishLabel}
        </Button>
        {studentLink}
      </div>
    </fieldset>
  );

  const at = STUDIO_STEPS.indexOf(step);
  const stepSection = (s: StudioStep, children: React.ReactNode, field?: string) => (
    <section key={s} hidden={step !== s} aria-labelledby={`studio-step-${s}`} className="space-y-12" data-studio-step={s} data-simple-field={field} tabIndex={field ? -1 : undefined}>
      <h2 id={`studio-step-${s}`} ref={(el) => void (headings.current[s] = el)} tabIndex={-1} className="text-2xl font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{STEP_NAMES[s]}</h2>
      {children}
    </section>
  );
  const publishButton = (
    <Button
      type="button"
      data-tour="studio-publish"
      className="min-h-11 px-6 text-base"
      aria-describedby={summary.blockers.length ? "studio-bar-left" : undefined}
      disabled={locked || summary.blockers.length > 0 || (provisional && !blocked)}
      onClick={publish}
    >
      {publishLabel}
    </Button>
  );
  return (
    <div ref={root} className="mx-auto w-full min-w-0 max-w-5xl scroll-mt-4 md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8" data-tour-mode="steps">
      <StepNav step={step} statusOf={statusOf} counts={summary.counts} onGo={(to) => goStep(to)} />
      <div className="min-w-0">
        <fieldset disabled={locked} className="min-w-0 max-w-2xl disabled:opacity-70">
          <legend className="sr-only">Problem</legend>
          {stepSection("question", <>
            <MainQuestion draft={draft} edit={edit} provisional={provisional} touch={touch} issue={shown("picture:main")?.message} />
            {partEditors("question")}
            {addPartButton}
          </>)}
          {stepSection("answer", partEditors("answer"))}
          {stepSection("worked-solution", <>
            <fieldset disabled={provisional} className="min-w-0"><SolutionPdfField draft={draft} edit={edit} /></fieldset>
            {partEditors("worked-solution")}
          </>)}
          {stepSection("details", <>
            {titleField}
            {metadata}
            {moreOptions}
            {rightsField}
          </>)}
          {stepSection("review", <>
            <ul className="space-y-1">
              {STUDIO_STEPS.filter((s) => s !== "review").map((s) => (
                <li key={s}><StepButton step={s} status={statusOf(s)} count={summary.counts[s]} current={false} onGo={(to) => goStep(to)} /></li>
              ))}
            </ul>
            {otherIssues.length > 0 && (
              <ul className="space-y-1 text-base text-destructive">
                {otherIssues.map((m, i) => (
                  <li key={i}>{m} Check More options.</li>
                ))}
              </ul>
            )}
            {onPreview && (
              <Button type="button" variant="outline" className="min-h-11 border-2 text-base" onClick={onPreview}>
                <Eye aria-hidden="true" className="mr-2 size-4" />
                Student preview
              </Button>
            )}
            {studentLink}
          </>, "review")}
        </fieldset>
        <StudioBar
          count={summary.blockers.length}
          items={barItems}
          back={at > 0 ? () => goStep(STUDIO_STEPS[at - 1]) : undefined}
          next={step === "review" ? publishButton : (
            <Button type="button" className="min-h-11 px-6 text-base" onClick={() => goStep(STUDIO_STEPS[at + 1])}>
              Next
            </Button>
          )}
        />
      </div>
    </div>
  );
}

/**
 * The main question: the setup every part shares, with equations and an image. Optional.
 * It is stored as the problem's shared context, which the student page already shows above the parts.
 * Its picture is also the card picture. PDF mode shows only the text here (`withPicture` false) and edits the picture as the card picture in More options.
 */
function MainQuestion({ draft, edit, provisional, touch, issue, withPicture = true }: { draft: EditorDraft; edit: SimpleProps["edit"]; provisional: boolean; touch: (field: string) => void; issue?: string; withPicture?: boolean }) {
  const id = useId();
  const picture = contextPictureOf(draft);
  const upload = useImageUpload(provisional, (mediaId) =>
    edit((d) => replaceContextPicture(d, mediaId)),
  );
  return (
    <section aria-labelledby={`${id}-label`} className="space-y-6" data-tour="studio-main">
      <div className="space-y-3">
        <p id={`${id}-label`} className={labelClass}>Main question (optional)</p>
        <RichMathText
          id={id}
          labelId={`${id}-label`}
          spans={blocksSpans(draft.content.context)}
          onChange={(spans) => edit((d) => setIntro(d, spans))}
          placeholder=""
          minRows={3}
          onPasteFile={withPicture ? (file) => void upload.addFile(file) : undefined}
        />
      </div>
      {withPicture && <ImageField
        base={`${id}-image`}
        fieldKey="p:main"
        picture={picture}
        provisional={provisional}
        issue={issue}
        ariaLabel="Image for the main question"
        upload={upload}
        onAlt={(alt) => edit((d) => setContextPictureAlt(d, alt))}
        caption={captionOf(draft.content.context)}
        captionName="Caption for the main question"
        onCaption={(caption) => edit((d) => void (d.content.context = withFirstCaption(d.content.context, caption)))}
        onRemove={() => edit((d) => removeContextPicture(d))}
        touch={() => touch("picture:main")}
      />}
      {withPicture && <BlockOrder heading="Order of the main question" blocks={draft.content.context} onMove={(from, to) => edit((d) => void (d.content.context = moveBlockTo(d.content.context, from, to) ?? d.content.context))} onSplit={(index) => edit((d) => void (d.content.context = splitTextAt(d.content.context, index) ?? d.content.context))} />}
    </section>
  );
}

/** One image with its description. Used for the main question and for each part. */
function ImageField({
  base,
  fieldKey,
  picture,
  provisional,
  issue,
  ariaLabel,
  tour,
  upload,
  onAlt,
  caption,
  onCaption,
  captionName,
  onRemove,
  touch,
}: {
  captionName?: string;
  base: string;
  fieldKey: string;
  caption?: string;
  onCaption?: (caption: string) => void;
  picture: ReturnType<typeof pictureOf>;
  provisional: boolean;
  issue?: string;
  ariaLabel: string;
  tour?: string;
  upload: ReturnType<typeof useImageUpload>;
  onAlt: (alt: string) => void;
  onRemove: () => void;
  touch: () => void;
}) {
  const { media, note, addFile } = upload;
  const input = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  return (
    <div className="space-y-3" data-tour={tour} data-simple-field={fieldKey}>
      <p className={labelClass}>Add an image (optional)</p>
      {!picture ? (
        <div
          className={`flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed p-4 ${dropping ? "border-ring bg-accent" : "border-input"}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropping(false);
            const file = e.dataTransfer.files[0];
            if (file) void addFile(file);
          }}
        >
          <Button type="button" variant="outline" className="min-h-11 border-2" disabled={media.locked || provisional} onClick={() => input.current?.click()}>
            <ImagePlus aria-hidden="true" className="mr-2 size-4" />
            Choose an image
          </Button>
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border-2 p-4">
          <MediaImage mediaId={picture.mediaId} alt={picture.alt} />
          <div className="space-y-2">
            <label htmlFor={`${base}-alt`} className={labelClass}>Describe the image</label>
            <input
              id={`${base}-alt`}
              className={fieldClass}
              maxLength={1000}
              value={picture.alt}
              aria-invalid={issue ? true : undefined}
              aria-describedby={issue ? `${base}-alt-error` : undefined}
              onBlur={touch}
              onChange={(e) => onAlt(e.target.value)}
            />
            {issue && <ErrorLine id={`${base}-alt-error`}>{issue}</ErrorLine>}
          </div>
          {onCaption && <CaptionField id={`${base}-caption`} name={captionName} caption={caption ?? ""} onChange={onCaption} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11 border-2" disabled={media.locked} onClick={() => input.current?.click()}>
              Choose a different image
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onRemove}>
              Remove image
            </Button>
          </div>
        </div>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        aria-label={ariaLabel}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void addFile(file);
        }}
      />
      <p role={media.error ? "alert" : "status"} className={`text-base ${media.error ? "text-destructive" : "text-muted-foreground"}`}>
        {media.busy ? "Uploading…" : media.error || note}
      </p>
    </div>
  );
}

/** Where's it from: I wrote it, or Adapted from with a source. The rights tick sits at the end, next to Publish. */
function SourceField({ draft, edit, touch, issue }: { draft: EditorDraft; edit: SimpleProps["edit"]; touch: (field: string) => void; issue?: string }) {
  const id = useId();
  const state = sourceState(draft);
  // With the author's own saved rights wording the choice stays as saved, and an adapted problem still needs its source.
  const fixed = state.choice === "advanced";
  const adapted = state.choice === "adapted" || (fixed && state.adapted);
  const options = [
    { value: "wrote" as const, label: "I wrote it" },
    { value: "adapted" as const, label: "Adapted from" },
  ];
  return (
    <div className="space-y-3" data-tour="studio-source">
      <p id={`${id}-label`} className={labelClass}>Where&apos;s it from?</p>
      {fixed ? <p className="text-base">{adapted ? "Adapted from another source" : "I wrote it"}</p> : <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-3">
        {options.map((option) => {
          const on = state.choice === option.value;
          return (
            <label
              key={option.value}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border-2 px-4 text-base font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${on ? "border-foreground bg-accent" : "border-input"}`}
            >
              <input type="radio" name={`${id}-from`} className="size-5" checked={on} onChange={() => edit((d) => setSourceChoice(d, option.value))} />
              {option.label}
            </label>
          );
        })}
      </div>}
      {adapted && (
        <div className="space-y-2">
          <label htmlFor={`${id}-source`} className="block text-base font-medium">Source</label>
          <input
            id={`${id}-source`}
            data-simple-field="source"
            className={fieldClass}
            maxLength={2000}
            autoComplete="off"
            value={state.source}
            aria-invalid={issue ? true : undefined}
            aria-describedby={issue ? `${id}-source-error` : undefined}
            onBlur={() => touch("source")}
            onChange={(e) => edit((d) => setSourceText(d, e.target.value))}
          />
          {issue && <ErrorLine id={`${id}-source-error`}>{issue}</ErrorLine>}
        </div>
      )}
    </div>
  );
}

function TopicRow({ values, change, issue }: { values: string[]; change: (values: string[]) => void; issue?: string }) {
  const id = useId();
  return (
    <div className="space-y-3" data-simple-field="topics">
      <p id={id} className={labelClass}>Topic (optional)</p>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
        {physicsTopics.map((tag) => {
          const on = hasTag(values, tag, "topic");
          return (
            <button
              key={tag.id}
              type="button"
              aria-pressed={on}
              onClick={() => change(on ? values.filter((v) => resolvePhysicsTag(v, "topic")?.id !== tag.id) : addTag(values, tag, "topic"))}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-input px-4 text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-foreground aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-accent-foreground"
            >
              {on && <Check aria-hidden="true" className="size-4" />}
              {tag.label}
            </button>
          );
        })}
      </div>
      {issue && <ErrorLine id={`${id}-error`}>{issue}</ErrorLine>}
    </div>
  );
}

/** The steps a part is split across. Without one, as in the files view, the whole part shows. */
type PartStep = "question" | "answer" | "worked-solution";

function PartEditor({
  step, draft, partId, first, fileFirst, multipart, letter, typed, canRemove, nested, provisional, questionIssue, solutionIssue, answerIssue, unitIssue, pictureIssue, optionsIssue, solutionOptionsIssue,
  touch, edit, onAnswer, handGraded, onHandGraded, onForgetTyped, onRemove,
}: {
  step?: PartStep;
  draft: EditorDraft;
  partId: string;
  first: boolean;
  fileFirst: boolean;
  multipart: boolean;
  letter: string;
  typed: string;
  canRemove: boolean;
  /** A sub-part, indented under its parent. */
  nested: boolean;
  provisional: boolean;
  questionIssue?: string;
  solutionIssue?: string;
  answerIssue?: string;
  unitIssue?: string;
  pictureIssue?: string;
  /** Something in More options stops Publish, such as an image in the hints without a description. */
  optionsIssue?: string;
  /** Something in the More options on Worked solution stops Publish, such as an image in the hints without a description. */
  solutionOptionsIssue?: string;
  touch: (field: string) => void;
  edit: SimpleProps["edit"];
  onAnswer: (text: string) => void;
  /** The author chose hand-grading for this part, so the answer box is replaced by a note. */
  handGraded: boolean;
  onHandGraded: (on: boolean) => void;
  /** Drops the text typed in the answer box, so the box shows the saved answer again. */
  onForgetTyped: () => void;
  onRemove: () => void;
}) {
  const base = useId();
  const show = (s: PartStep) => step === undefined || step === s;
  const part = allParts(draft).find((r) => r.part.id === partId)!.part;
  const entry = privateFor(draft, partId);
  const key = entry.key;
  const read = useMemo(() => readAnswer(typed), [typed]);
  const questionSpans = blocksSpans(part.blocks);
  const keySymbols = key?.kind === "expression" ? key.variables.map((v) => v.name) : [];
  const symbols = useMemo(() => [...new Set([...keySymbols, ...mathSymbols(questionSpans)])], [keySymbols.join(","), JSON.stringify(questionSpans)]); // eslint-disable-line react-hooks/exhaustive-deps
  const picture = pictureOf(part.blocks);
  // The answer box owns the answer text and the units. More options owns the rest. A part the box cannot show has no box.
  // Only the author's hand-graded choice hides the box. A manual key nobody chose, such as a new part or a cleared box, keeps it.
  // Who owns the answer is decided when the answer type changes, never by the text, so a field never unmounts while it is typed in.
  const ownsSaved = boxOwnsAnswer(entry);
  const [ownership, setOwnership] = useState({ kind: key?.kind, owns: ownsSaved });
  if (ownership.kind !== key?.kind) setOwnership({ kind: key?.kind, owns: ownsSaved });
  const owns = (ownership.kind === key?.kind ? ownership.owns : ownsSaved) && !handGraded;
  // Each step has its own part of More options, and it opens for what is in it: the question extras on Question,
  // the hints and solution extras on Worked solution, the answer settings on Answer.
  const needsOptions =
    step === "question" ? !!optionsIssue
    : step === "worked-solution" ? entry.hints.length > 0 || !!solutionOptionsIssue
    : partNeedsAnswerOptions(draft, partId) || handGraded || (!owns && !!answerIssue) || (fileFirst && (entry.hints.length > 0 || entry.solution.length > 0 || !!optionsIssue));
  const [optionsOpen, setOptionsOpen] = useState(needsOptions);
  useEffect(() => { if (needsOptions) setOptionsOpen(true); }, [needsOptions]);
  const section = draft.content.sections.find((s) => s.parts.some((p) => p.id === partId))!;
  const position = section.parts.findIndex((p) => p.id === partId);
  const subLabel = nextSubLabel(draft, partId);
  // A lead-in has sub-parts after it, and only they are answered. It has no answer box, answer settings or units.
  const leadIn = isLeadIn(draft, partId);
  // A part with sub-parts and a typed answer keeps its box, with a line saying how to make it an introduction instead.
  const withSubParts = answersWithSubParts(draft, partId);
  const optionsRef = useRef<HTMLDivElement>(null);
  const [focusBox, setFocusBox] = useState(false);
  const upload = useImageUpload(provisional, (mediaId) =>
    edit((d) => replacePicture(d, partId, mediaId)),
  );

  // The blocks Simple's own fields do not show. They are named in the More options summary, so an author who saved some earlier can find them.
  const optionsName = multipart ? `More options for part ${letter}` : "More options";
  const questionOptionsName = `${optionsName}${moreBlocksText(extraBlocks(part.blocks, true).length)}`;
  const solutionOptionsName = `${optionsName}${moreBlocksText(extraBlocks(entry.solution, false).length)}`;
  /** One part of the part's More options, in the step it belongs to. */
  const disclosure = (name: string, field: string, issue: string | undefined, body: React.ReactNode) => (
    <div data-simple-field={field}>
      <details className="rounded-lg border bg-card p-4" open={optionsOpen} onToggle={(e) => setOptionsOpen(e.currentTarget.open)}>
        <summary aria-label={name} className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-2 text-base font-medium">
          {name}
          <ChevronDown aria-hidden="true" className={`size-5 shrink-0 transition-transform ${optionsOpen ? "rotate-180" : ""}`} />
        </summary>
        <div className={`mt-5 space-y-4 ${SIMPLE_TEXT_SCOPE}`}>{body}</div>
      </details>
      {issue && <ErrorLine id={`${base}-o-error`}>{issue}</ErrorLine>}
    </div>
  );
  const statementExtras = (
    <ExtraBlocksGroup
      summary={multipart ? `More question blocks for part ${letter}` : "More question blocks"}
      label={multipart ? `Part ${letter} question` : "Question"}
      scope="statement"
      picture
      hidePictures={fileFirst}
      uploadsDisabled={provisional}
      blocks={part.blocks}
      update={(change) => edit((d) => setQuestionBlocks(d, partId, change(allParts(d).find((r) => r.part.id === partId)?.part.blocks ?? [])))}
    />
  );
  const order = (
    <BlockOrder
      heading={multipart ? `Order of part ${letter}` : "Order of the question"}
      blocks={part.blocks}
      onMove={(from, to) => edit((d) => {
        const latest = allParts(d).find((r) => r.part.id === partId)?.part.blocks ?? [];
        const next = moveBlockTo(latest, from, to);
        if (next) setQuestionBlocks(d, partId, next);
      })}
      onSplit={(index) => edit((d) => {
        const latest = allParts(d).find((r) => r.part.id === partId)?.part.blocks ?? [];
        const next = splitTextAt(latest, index);
        if (next) setQuestionBlocks(d, partId, next);
      })}
    />
  );
  return (
    <section
      aria-label={multipart ? `Part ${letter}` : "Question and answer"}
      className={`space-y-10 rounded-xl border-2 bg-card p-5 sm:p-8 ${nested ? "ml-4 sm:ml-12" : ""}`}
    >
      {!multipart && <h2 className="sr-only">Question and answer</h2>}
      {multipart && <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold"><PartChip>Part {letter}</PartChip></h2>
        {canRemove && show("question") && (
          <Button type="button" variant="ghost" className="min-h-11" onClick={onRemove}>
            <Trash2 aria-hidden="true" className="mr-2 size-4" />
            Remove part {letter}
          </Button>
        )}
      </div>}

      {show("question") && <>
      <div className="space-y-3" data-tour={first ? "studio-question" : undefined}>
        <p id={`${base}-q-label`} className={labelClass}>{fileFirst ? "Question instructions (optional)" : <>What&apos;s the question?</>}</p>
        <div data-simple-field={`q:${partId}`} onBlur={() => touch(`question:${partId}`)}>
          <RichMathText
            id={`${base}-q`}
            labelId={`${base}-q-label`}
            spans={questionSpans}
            onChange={(spans) => edit((d) => setQuestion(d, partId, spans))}
            placeholder=""
            invalid={!!questionIssue}
            describedBy={questionIssue ? `${base}-q-error` : undefined}
            symbols={symbols}
            onPasteFile={(file) => void upload.addFile(file)}
            buttonTour={first ? "studio-equation" : undefined}
          />
        </div>
        {questionIssue && <ErrorLine id={`${base}-q-error`}>{questionIssue}</ErrorLine>}
      </div>

      {fileFirst ? <fieldset disabled={provisional} className="min-w-0">
        <legend className="sr-only">Statement images</legend>
        <BlocksEditor imagesOnly label={multipart ? `Part ${letter} statement` : "Question statement"} blocks={part.blocks.filter(b => b.kind === "image")} onChange={images => edit(d => replacePartImages(d, partId, images))} />
        <div className={`mt-4 ${SIMPLE_TEXT_SCOPE}`}>{statementExtras}</div>
        <div className="mt-4">{order}</div>
      </fieldset> : <><ImageField
        base={`${base}-image`}
        fieldKey={`p:${partId}`}
        picture={picture}
        provisional={provisional}
        issue={pictureIssue}
        ariaLabel={`Image for part ${letter}`}
        tour={first ? "studio-image" : undefined}
        upload={upload}
        onAlt={(alt) => edit((d) => setPictureAlt(d, partId, alt))}
        caption={captionOf(part.blocks)}
        captionName={multipart ? `Caption for part ${letter}` : "Caption"}
        onCaption={(caption) => edit((d) => void setQuestionBlocks(d, partId, withFirstCaption(allParts(d).find((r) => r.part.id === partId)?.part.blocks ?? [], caption)))}
        onRemove={() => edit((d) => removePicture(d, partId))}
        touch={() => touch(`picture:${partId}`)}
      />{order}</>}
      {!fileFirst && disclosure(questionOptionsName, `o:${partId}`, optionsIssue, <>
        <Field label="Part label shown to students">
          {(id) => <input id={id} className={fieldClass} maxLength={80} value={part.label} onChange={(e) => edit((d) => { const ref = allParts(d).find((r) => r.part.id === partId); if (ref) ref.part.label = e.target.value; })} />}
        </Field>
        {multipart && <div className="flex flex-wrap gap-2" role="group" aria-label={`Order of part ${letter}`}>
          <Button type="button" variant="outline" className="min-h-11" disabled={!canMovePart(draft, partId, -1)} onClick={() => edit((d) => movePart(d, partId, -1))}><ArrowUp aria-hidden="true" className="mr-2 size-4" />Move part {letter} up</Button>
          <Button type="button" variant="outline" className="min-h-11" disabled={!canMovePart(draft, partId, 1)} onClick={() => edit((d) => movePart(d, partId, 1))}><ArrowDown aria-hidden="true" className="mr-2 size-4" />Move part {letter} down</Button>
        </div>}
        {statementExtras}
      </>)}
      </>}

      {show("question") && subLabel && <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={allParts(draft).length >= 50} onClick={() => edit((d) => void addSubPart(d, partId))}>
        <Plus aria-hidden="true" className="mr-2 size-5" />
        Add sub-part {subLabel}
      </Button>}

      {!fileFirst && show("worked-solution") && <div className="space-y-3 rounded-lg border bg-card p-3 sm:p-4" data-tour={first ? "studio-solution" : undefined}>
        <div className="flex items-center gap-2"><BookOpen aria-hidden="true" className="size-5 shrink-0" /><p id={`${base}-s-label`} className={labelClass}>{leadIn ? "Worked solution (optional)" : draft.state === "draft" && !hasSolutionPdf(draft) ? "Worked solution (required)" : "Worked solution"}</p></div>
        <div data-simple-field={`s:${partId}`} onBlur={() => touch(`solution:${partId}`)}>
          <RichMathText
            id={`${base}-s`}
            labelId={`${base}-s-label`}
            spans={blocksSpans(entry.solution)}
            onChange={(spans) => edit((d) => setSolution(d, partId, spans))}
            placeholder=""
            invalid={!!solutionIssue}
            describedBy={solutionIssue ? `${base}-s-error` : undefined}
            symbols={symbols}
            minRows={3}
          />
        </div>
        {solutionIssue && <ErrorLine id={`${base}-s-error`}>{solutionIssue}</ErrorLine>}
      </div>}

      {show("answer") && leadIn && <div className="space-y-3" data-simple-field={`a:${partId}`}>
        <p className={labelClass}>Final answer (solution)</p>
        <p className="text-base">No answer needed here. Each sub-part below has its own answer.</p>
      </div>}
      {show("answer") && !leadIn && <div className="space-y-3" data-tour={first ? "studio-answer" : undefined}>
        {!owns ? <div className="space-y-3" data-simple-field={`a:${partId}`}>
          <p className={labelClass}>Final answer (solution)</p>
          <p className="text-base">{key?.kind === "manual" ? "Students explain this part and nothing is checked automatically." : "This part uses answer settings in More options."}</p>
          <div className="flex flex-wrap gap-2">
            {key?.kind === "manual" && <Button type="button" variant="outline" className="min-h-11 border-2" onClick={() => { setFocusBox(true); onHandGraded(false); edit((d) => setDefaultAnswer(d, partId)); }}>Type a final answer instead</Button>}
            <Button type="button" variant="outline" className="min-h-11 border-2" onClick={() => { setOptionsOpen(true); requestAnimationFrame(() => optionsRef.current?.querySelector<HTMLElement>("select")?.focus()); }}>Show answer settings</Button>
          </div>
          {answerIssue && <ErrorLine id={`${base}-a-error`}>{answerIssue}</ErrorLine>}
        </div> : <>
        <label id={`${base}-a-label`} htmlFor={`${base}-a`} className={labelClass}>Final answer (solution)</label>
        <div data-simple-field={`a:${partId}`}>
          <MathAnswerField
            id={`${base}-a`}
            labelId={`${base}-a-label`}
            value={typed}
            onChange={(latex) => {
              touch(`answer:${partId}`);
              onAnswer(latex);
            }}
            symbols={symbols}
            invalid={!!answerIssue}
            describedBy={answerIssue ? `${base}-a-error` : undefined}
            placeholder=""
            maxLength={180}
            autoFocus={focusBox}
          />
        </div>
        {answerIssue && <ErrorLine id={`${base}-a-error`}>{answerIssue}</ErrorLine>}
        {read.kind === "number" && key?.kind === "numeric" && (
          <div className="space-y-2 pt-1">
            <label htmlFor={`${base}-u`} className={labelClass}>Unit (optional)</label>
            <input
              id={`${base}-u`}
              data-simple-field={`u:${partId}`}
              list={`${base}-units`}
              className={`${fieldClass} sm:max-w-56`}
              placeholder="m/s^2"
              maxLength={80}
              autoComplete="off"
              value={key.units}
              aria-invalid={unitIssue ? true : undefined}
              aria-describedby={unitIssue ? `${base}-u-error` : undefined}
              onBlur={() => touch(`units:${partId}`)}
              onChange={(e) => edit((d) => setUnits(d, partId, e.target.value))}
            />
            <datalist id={`${base}-units`}>{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
            {unitIssue && <ErrorLine id={`${base}-u-error`}>{unitIssue}</ErrorLine>}
            {!unitIssue && unitHint(key) && <p className="text-base text-muted-foreground">{unitHint(key)}</p>}
            {key.units.trim() !== "" && (
              <label className="flex min-h-11 items-center gap-3 text-base">
                <input type="checkbox" className="size-5" checked={key.hideUnit === true} onChange={(e) => edit((d) => setHideUnit(d, partId, e.target.checked))} />
                Hide the unit from students
              </label>
            )}
          </div>
        )}
        {read.kind === "expression" && (
          <div className="flex flex-wrap items-center gap-2 text-base">
            <span className="text-muted-foreground">Symbols we found:</span>
            <ul aria-label="Symbols in this answer" className="flex flex-wrap gap-2">
              {read.symbols.map((s) => (
                <li key={s} className="inline-flex min-h-9 items-center rounded-full border-2 border-foreground/60 bg-accent px-3 font-medium">{displayName(s)}</li>
              ))}
            </ul>
          </div>
        )}
        </>}
      </div>}

      {!fileFirst && show("worked-solution") && disclosure(solutionOptionsName, `w:${partId}`, solutionOptionsIssue, <>
        <BlocksEditor
          scope="solution"
          label="Hints"
          tone="hint"
          blocks={entry.hints}
          onChange={(hints) => edit((d) => { d.privateParts = [...d.privateParts.filter((p) => p.partId !== partId), { ...privateFor(d, partId), hints }]; })}
        />
        <ExtraBlocksGroup
          summary={multipart ? `More worked solution blocks for part ${letter}` : "More worked solution blocks"}
          label={multipart ? `Part ${letter} more solution` : "More solution"}
          scope="solution"
          picture={false}
          uploadsDisabled={provisional}
          blocks={entry.solution}
          update={(change) => edit((d) => setSolutionBlocks(d, partId, change(privateFor(d, partId).solution)))}
        />
      </>)}
      {show("answer") && withSubParts && <p className="text-base text-muted-foreground" data-lead-in-note="">Clear this answer to make part {part.label} an introduction to its sub-parts.</p>}
      {fileFirst && show("answer") && leadIn && disclosure(optionsName, `o:${partId}`, optionsIssue, <>
        <BlocksEditor
          scope="solution"
          label="Hints"
          tone="hint"
          blocks={entry.hints}
          onChange={(hints) => edit((d) => { d.privateParts = [...d.privateParts.filter((p) => p.partId !== partId), { ...privateFor(d, partId), hints }]; })}
        />
        <BlocksEditor
          scope="solution"
          label="Worked solution"
          tone="solution"
          blocks={entry.solution}
          onChange={(solution) => edit((d) => { d.privateParts = [...d.privateParts.filter((p) => p.partId !== partId), { ...privateFor(d, partId), solution }]; })}
        />
      </>)}
      {show("answer") && !leadIn && <TryAnswer draft={draft} partId={partId} label={letter} tour={first} />}
      {show("answer") && !leadIn && <div ref={optionsRef} data-simple-field={fileFirst ? `o:${partId}` : undefined}><PartOptions
        part={part}
        si={draft.content.sections.indexOf(section)}
        pi={position}
        entry={entry}
        hasPrivate={draft.privateParts.some((p) => p.partId === partId)}
        edit={(fn) => edit((d) => { fn(d); if (privateFor(d, partId).key?.kind !== key?.kind) queueMicrotask(onForgetTyped); })}
        open={optionsOpen}
        onOpenChange={setOptionsOpen}
        heading={<summary aria-label={optionsName} className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-2 text-base font-medium">
          {optionsName}
          <ChevronDown aria-hidden="true" className={`size-5 shrink-0 transition-transform ${optionsOpen ? "rotate-180" : ""}`} />
        </summary>}
        answer={{
          boxOwns: owns,
          // PDF mode has no Worked solution step, so its hints and typed solution stay here.
          solutionElsewhere: !fileFirst,
          manualLabel: "Students explain, no automatic check",
          // A manual key the author did not pick, saved before expressions became the default, waits for the box.
          placeholder: key?.kind === "manual" && !handGraded ? "Set by the final answer above" : undefined,
          hideManualButton: true,
          hintsElsewhere: !fileFirst,
          onChosen: (mode) => onHandGraded(mode === "manual"),
          setMode: setSimpleAnswerMode,
          // Simple text is 16px.
          bodyClass: SIMPLE_TEXT_SCOPE,
        }}
      /></div>}
    </section>
  );
}

/**
 * Type an answer and see what a student would see. It uses the same reader and checker as the student route,
 * against the key in this draft, so nothing here is saved.
 */
function TryAnswer({ draft, partId, label, tour }: { draft: EditorDraft; partId: string; label: string; tour: boolean }) {
  const base = useId();
  const [text, setText] = useState("");
  const [units, setUnitsText] = useState("");
  const key: Key = privateFor(draft, partId).key;
  const symbols = key?.kind === "expression" ? key.variables.map((v) => v.name) : [];
  const result = testAnswer({ key, seed: `${draft.problemId}:${partId}`, text, units });
  const shown = text.trim() ? describeTestResult(result) : null;
  return (
    <div className="space-y-3 rounded-lg border-2 border-dashed border-muted-foreground/70 bg-muted/60 p-4" data-tour={tour ? "studio-try" : undefined} data-answer-preview="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${base}-label`} className={labelClass}>Answer preview</p>
        <span className="inline-flex min-h-7 items-center rounded-full border border-muted-foreground/70 bg-background px-3 text-sm font-medium">Only you see this</span>
      </div>
      {key?.kind === "numeric" ? (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <input
            aria-labelledby={`${base}-label`}
            className={fieldClass}
            inputMode="decimal"
            autoComplete="off"
            maxLength={80}
            placeholder="9.8"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <input aria-label={`Unit for part ${label}`} className={fieldClass} autoComplete="off" maxLength={80} placeholder="m/s^2" value={units} onChange={(e) => setUnitsText(e.target.value)} />
        </div>
      ) : key?.kind === "expression" ? (
        <MathAnswerField id={`${base}-t`} labelId={`${base}-label`} value={text} onChange={setText} symbols={symbols} maxLength={180} placeholder="" />
      ) : null}
      <p role="status" aria-live="polite" data-test-result="" className="text-base">
        {shown ? (
          <>
            <strong>{shown.label}.</strong> {shown.text}
          </>
        ) : text.trim() && result.kind === "none" ? (
          result.message
        ) : null}
      </p>
    </div>
  );
}
