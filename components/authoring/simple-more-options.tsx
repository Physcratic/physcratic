"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ImagePlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { moveItem, type EditorDraft } from "@/lib/problem-authoring-editor";
import { BlocksEditor, Field, inputClass, OrderControls } from "./editor-fields";
import { useConfirm } from "./confirm-sheet";
import { MediaImage, OldUploads } from "./media-controls";
import { useImageUpload } from "./image-upload";
import { UnpublishZone } from "./advanced-unpublish";
import { SolutionPermissions } from "./solution-permissions";
import { MissingTagNote, TagPicker } from "./tag-picker";
import { pictureLimitsText } from "@/lib/author-media";
import { firstImageBlock } from "@/lib/authored-first-image";
import { addSection, allParts, cardOnlyOf, coverOf, removeCardOnly, removeCover, removeSection, setCardOnly, setCardOnlyAlt, setCover, setCoverAlt, sharedSetupBlocks, withSharedSetupBlocks, type Picture } from "./simple-model";

/** Simple text is 16px. This lifts the small sizes of the shared Advanced pieces inside More options and nowhere else. */
export const SIMPLE_TEXT_SCOPE = "[&_.text-sm]:text-base [&_.text-xs]:text-base";

/** The id of the error line for the whole problem. Publish moves focus to it. */
export const PROBLEM_OPTIONS_ERROR_ID = "simple-options-problem-error";

type Edit = (fn: (d: EditorDraft) => void) => void;
const heading = "text-lg font-semibold leading-snug";

/** A section Simple has something to show for: a title or shared text, or a second section. */
const sectionsWanted = (draft: EditorDraft) => draft.content.sections.length >= 2 || draft.content.sections.some((s) => s.title.trim() || s.blocks.length > 0);

/** The sections of a problem, each with its title and shared text. Parts stay in the part list above. */
function SectionsOptions({ draft, edit }: { draft: EditorDraft; edit: Edit }) {
  const confirm = useConfirm();
  const sections = draft.content.sections;
  // Once the section fields have appeared they stay, so clearing a title never takes the field away while it is typed in.
  const wanted = sectionsWanted(draft);
  const [kept, setKept] = useState(false);
  useEffect(() => { if (wanted) setKept(true); }, [wanted]);
  const editable = wanted || kept;
  const atSections = sections.length >= 30;
  const atParts = allParts(draft).length >= 50;
  const why = atSections ? "A problem can have up to 30 sections." : atParts ? "A problem can have up to 50 parts, and a new section starts with one, so remove a part first." : "";
  return (
    <section aria-labelledby="simple-sections-h" className="space-y-4">
      <h3 id="simple-sections-h" className={heading}>Sections</h3>
      <p className="text-sm text-muted-foreground">Group parts under a title and some shared text. One section is enough for most problems.</p>
      {sections.length >= 2 && (
        <nav aria-label="Sections outline">
          <ol className="flex flex-wrap gap-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#simple-section-${s.id}`} className="inline-flex min-h-11 items-center rounded-md border-2 border-input px-3 text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {s.title.trim() || `Section ${i + 1}`}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {editable && sections.map((section, si) => (
        <div key={section.id} id={`simple-section-${section.id}`} data-order-item tabIndex={-1} className="scroll-mt-24 space-y-4 rounded-lg border-2 p-4">
          <div className="flex items-center justify-between gap-3">
            <h4 className="font-semibold">Section {si + 1}</h4>
            {sections.length >= 2 && (
              <OrderControls
                label={`section ${si + 1}`}
                index={si}
                count={sections.length}
                move={(delta) => edit((d) => void (d.content.sections = moveItem(d.content.sections, si, delta)))}
                remove={async () => {
                  if (!(await confirm({ title: "Delete this section, its parts, and their private answer content?", confirmLabel: "Delete section", danger: true }))) return false;
                  edit((d) => removeSection(d, section.id));
                }}
              />
            )}
          </div>
          <p className="text-sm text-muted-foreground">Parts: {section.parts.map((p) => p.label || "?").join(", ")}</p>
          <Field label={`Section ${si + 1} title`}>
            {(id) => <input id={id} className={inputClass} maxLength={200} value={section.title} onChange={(e) => edit((d) => void (d.content.sections[si].title = e.target.value))} />}
          </Field>
          <BlocksEditor label={`Section ${si + 1} context`} blocks={section.blocks} onChange={(blocks) => edit((d) => void (d.content.sections[si].blocks = blocks))} />
        </div>
      ))}
      {!editable && sections.length === 1 && (
        <Button type="button" variant="outline" className="min-h-11 border-2 text-base" onClick={() => setKept(true)}>
          Give the section a title or shared text
        </Button>
      )}
      <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={atSections || atParts} aria-describedby={why ? "simple-add-section-why" : undefined} onClick={() => edit((d) => addSection(d))}>
        <Plus aria-hidden="true" className="mr-2 size-4" />
        Add a section
      </Button>
      {why && <p id="simple-add-section-why" className="text-base text-muted-foreground">{why}</p>}
    </section>
  );
}

/** What the card picture control shows. Kept apart from the upload so each state can be checked on its own. */
export type CardPictureState = {
  picture: Picture | null;
  busy: boolean;
  error: string;
  note: string;
  locked: boolean;
  provisional: boolean;
  issue?: string;
  /** True when a picture for the card only is set, so this picture shows only at the top of the problem. */
  overridden?: boolean;
};
const cardFile = "image/png,image/jpeg,image/webp";
/** The card picture: empty, uploading, uploaded with its description, or an upload error. */
export function CardPictureView({
  state, fieldKey, onFile, onAlt, onRemove, onTouch,
}: {
  state: CardPictureState;
  /** Where a publish error about the description sends focus. Only PDF mode has one, because in the steps it goes to the Question step. */
  fieldKey?: string;
  onFile: (file: File) => void;
  onAlt: (alt: string) => void;
  onRemove: () => void;
  onTouch: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { picture, busy, error, note, locked, provisional, issue, overridden } = state;
  return (
    <section aria-labelledby={`${id}-h`} className="space-y-4" data-simple-field={fieldKey} data-tour="studio-card-picture">
      <h3 id={`${id}-h`} className={heading}>Card picture</h3>
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {overridden
          ? "Shown at the top of the problem. Your card shows the picture for the card only instead."
          : "Shown on your problem card and at the top of the problem. If you skip it, the card uses the first picture."}
      </p>
      {!picture ? (
        <div className="space-y-2">
          <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={locked || provisional} aria-describedby={`${id}-help ${id}-limits`} onClick={() => input.current?.click()}>
            <ImagePlus aria-hidden="true" className="mr-2 size-4" />
            Upload a card picture
          </Button>
          <p id={`${id}-limits`} className="text-sm text-muted-foreground">{pictureLimitsText}</p>
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border-2 p-4">
          <div className="max-w-60">
            <MediaImage mediaId={picture.mediaId} alt={picture.alt} />
          </div>
          <div className="space-y-2">
            <label htmlFor={`${id}-alt`} className="block text-base font-medium">Describe the image (required)</label>
            <input
              id={`${id}-alt`}
              className={`${inputClass} border-2`}
              maxLength={500}
              value={picture.alt}
              aria-invalid={issue ? true : undefined}
              aria-describedby={issue ? `${id}-alt-error` : undefined}
              onBlur={onTouch}
              onChange={(e) => onAlt(e.target.value)}
            />
            {issue && <p id={`${id}-alt-error`} className="text-base text-destructive">{issue}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={locked} aria-describedby={`${id}-limits`} onClick={() => input.current?.click()}>
              Choose a different picture
            </Button>
            {/* An upload still running would set a new card picture after a removal, so Remove waits for it. */}
            <Button type="button" variant="ghost" className="min-h-11 text-base" disabled={busy} onClick={onRemove}>
              Remove card picture
            </Button>
          </div>
          <p id={`${id}-limits`} className="text-sm text-muted-foreground">{pictureLimitsText}</p>
        </div>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept={cardFile}
        aria-label="Card picture file"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) onFile(file);
        }}
      />
      <p role={error ? "alert" : "status"} className={`text-base ${error ? "text-destructive" : "text-muted-foreground"}`}>
        {busy ? "Uploading…" : error || note}
      </p>
    </section>
  );
}

/** The card picture of this draft. It uses the same statement image upload and daily limit as every other picture. */
function CardPicture({ draft, edit, provisional, issue, fieldKey, onTouch }: { draft: EditorDraft; edit: Edit; provisional: boolean; issue?: string; fieldKey?: string; onTouch: () => void }) {
  const upload = useImageUpload(provisional, (mediaId) => edit((d) => setCover(d, mediaId)));
  const { media, note } = upload;
  return (
    <CardPictureView
      state={{ picture: coverOf(draft), busy: media.busy, error: media.error, note, locked: media.locked, provisional, issue, overridden: Boolean(cardOnlyOf(draft)) }}
      fieldKey={fieldKey}
      onFile={(file) => void upload.addFile(file)}
      onAlt={(alt) => edit((d) => setCoverAlt(d, alt))}
      onRemove={() => edit((d) => removeCover(d))}
      onTouch={onTouch}
    />
  );
}

/** What the picture for the card only shows. Kept apart from the upload so each state can be checked on its own. */
export type CardOnlyPictureState = {
  picture: { mediaId: string; alt: string } | null;
  /** True when the problem has a picture of its own, which the card shows without a picture for the card only. */
  hasFirstPicture: boolean;
  busy: boolean;
  error: string;
  note: string;
  locked: boolean;
  provisional: boolean;
  issue?: string;
};
/** The data-simple-field of the picture for the card only. Publish sends focus here when its description is missing. */
export const CARD_ONLY_FIELD = "p:card";
/**
 * A picture shown only on the problem card, never in the problem, its hints, its worked solution or the preview.
 * Empty, uploading, uploaded with its description, or an upload error. Remove goes back to the first picture.
 */
export function CardOnlyPictureView({
  state, onFile, onAlt, onRemove, onTouch,
}: {
  state: CardOnlyPictureState;
  onFile: (file: File) => void;
  onAlt: (alt: string) => void;
  onRemove: () => void;
  onTouch: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { picture, hasFirstPicture, busy, error, note, locked, provisional, issue } = state;
  const fallback = hasFirstPicture ? "Your card shows the first picture of the problem." : "Your card has no picture yet.";
  return (
    <section aria-labelledby={`${id}-h`} className="space-y-4" data-simple-field={CARD_ONLY_FIELD} data-tour="studio-card-only-picture">
      <h3 id={`${id}-h`} className={heading}>Picture for the card only</h3>
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        Shown on your problem card in place of the first picture. It never shows in the problem.
      </p>
      {!picture ? (
        <div className="space-y-2">
          <p className="text-base">{fallback}</p>
          <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={locked || provisional} aria-describedby={`${id}-help ${id}-limits`} onClick={() => input.current?.click()}>
            <ImagePlus aria-hidden="true" className="mr-2 size-4" />
            Upload a picture for the card only
          </Button>
          <p id={`${id}-limits`} className="text-sm text-muted-foreground">{pictureLimitsText}</p>
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border-2 p-4">
          <div className="max-w-60">
            <MediaImage mediaId={picture.mediaId} alt={picture.alt} />
          </div>
          <div className="space-y-2">
            <label htmlFor={`${id}-alt`} className="block text-base font-medium">Describe the card picture (required)</label>
            <input
              id={`${id}-alt`}
              className={`${inputClass} border-2`}
              maxLength={500}
              value={picture.alt}
              aria-invalid={issue ? true : undefined}
              aria-describedby={issue ? `${id}-alt-error` : undefined}
              onBlur={onTouch}
              onChange={(e) => onAlt(e.target.value)}
            />
            {issue && <p id={`${id}-alt-error`} className="text-base text-destructive">{issue}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {/* The same rule as the empty state's upload: no upload while one runs or before the first draft is saved. */}
            <Button type="button" variant="outline" className="min-h-11 border-2 text-base" disabled={locked || provisional} aria-describedby={`${id}-limits`} onClick={() => input.current?.click()}>
              Choose a different picture
            </Button>
            {/* An upload still running would set a new picture after a removal, so Remove waits for it. */}
            <Button type="button" variant="ghost" className="min-h-11 text-base" disabled={busy} onClick={onRemove}>
              Remove picture for the card only
            </Button>
          </div>
          <p id={`${id}-limits`} className="text-sm text-muted-foreground">{pictureLimitsText}</p>
        </div>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept={cardFile}
        aria-label="Picture for the card only, file"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) onFile(file);
        }}
      />
      <p role={error ? "alert" : "status"} className={`text-base ${error ? "text-destructive" : "text-muted-foreground"}`}>
        {busy ? "Uploading…" : error || note}
      </p>
    </section>
  );
}

/**
 * The "Removed" line is true only while the card has no picture for the card only and nothing has set one since.
 * `seen` is the card picture the line was said about, which is none. Any later change, by an upload, a reload of the
 * server copy, a restored local copy or a resolved conflict, ends it, even if the picture is later removed again elsewhere.
 */
export type RemovedNote = { text: string; seen: string | null } | null;
export function removedNoteAfter(note: RemovedNote, cardMediaId: string | null): RemovedNote {
  return note && note.seen === cardMediaId ? note : null;
}

/** The picture for the card only of this draft. It uses the same statement image upload, checks and daily limit as every other picture. */
function CardOnlyPicture({ draft, edit, provisional, issue, onTouch }: { draft: EditorDraft; edit: Edit; provisional: boolean; issue?: string; onTouch: () => void }) {
  const current = cardOnlyOf(draft)?.mediaId ?? null;
  const [removed, setRemoved] = useState<RemovedNote>(null);
  // The card picture an upload started from. Its error is shown only while that is still the card picture, so a removal,
  // a reload or a resolved conflict never leaves an old upload error on screen.
  const [uploadFrom, setUploadFrom] = useState<string | null | undefined>(undefined);
  // Whatever changes the card picture, the line about the last removal is no longer about this draft.
  useEffect(() => setRemoved((note) => removedNoteAfter(note, current)), [current]);
  const upload = useImageUpload(provisional, (mediaId) => {
    setRemoved(null);
    edit((d) => setCardOnly(d, mediaId));
  });
  const { media, note } = upload;
  const hasFirstPicture = firstImageBlock(draft.content) !== null;
  // Read through removedNoteAfter here too, so the render after a change never shows the old line.
  const said = removedNoteAfter(removed, current)?.text ?? "";
  return (
    <CardOnlyPictureView
      // The latest action is what the line says: a removal after a failed upload says it was removed, not the old error.
      state={{ picture: cardOnlyOf(draft), hasFirstPicture, busy: media.busy, error: !said && uploadFrom === current ? media.error : "", note: said || note, locked: media.locked, provisional, issue }}
      onFile={(file) => {
        setRemoved(null);
        setUploadFrom(current);
        void upload.addFile(file);
      }}
      onAlt={(alt) => edit((d) => setCardOnlyAlt(d, alt))}
      onRemove={() => {
        edit((d) => removeCardOnly(d));
        setRemoved({ text: hasFirstPicture ? "Removed. Your card shows the first picture of the problem again." : "Removed. Your card has no picture.", seen: null });
      }}
      onTouch={onTouch}
    />
  );
}

/**
 * Everything Advanced offers for the whole problem that Simple does not show up front. Closed until it holds saved content or an error.
 * `pdf` is the "Upload PDFs instead" choice. `onUnpublish` is given only where the problem can be unpublished.
 */
export function ProblemMoreOptions({
  draft, edit, open, onOpenChange, issue, pdf, onUnpublish, card, cardOnly,
}: {
  draft: EditorDraft;
  edit: Edit;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue?: string;
  pdf: ReactNode;
  onUnpublish?: () => void;
  /** The card picture. `fieldKey` is where a publish error about its description sends focus, in PDF mode only. */
  card: { provisional: boolean; issue?: string; fieldKey?: string; onTouch: () => void };
  /** The picture for the card only. Its description error and when it was touched. */
  cardOnly?: { issue?: string; onTouch: () => void };
}) {
  const published = draft.state === "published";
  return (
    <details open={open} onToggle={(e) => onOpenChange(e.currentTarget.open)} data-simple-field="o:problem" data-tour="studio-more" className="rounded-lg border-2 p-4">
      <summary aria-label="More options for the whole problem" className="flex min-h-11 w-full cursor-pointer list-none items-center justify-between gap-2 text-base font-medium">
        More options
        <ChevronDown aria-hidden="true" className={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </summary>
      <div className={`mt-5 space-y-10 text-base ${SIMPLE_TEXT_SCOPE}`}>
        {issue && <p id={PROBLEM_OPTIONS_ERROR_ID} role="alert" tabIndex={-1} className="rounded-md text-base text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{issue}</p>}
        {pdf}
        <CardPicture draft={draft} edit={edit} {...card} />
        <CardOnlyPicture draft={draft} edit={edit} provisional={card.provisional} issue={cardOnly?.issue} onTouch={cardOnly?.onTouch ?? (() => {})} />
        <section aria-labelledby="simple-setup-h" className="space-y-4">
          <h3 id="simple-setup-h" className={heading}>Shared setup</h3>
          <p className="text-sm text-muted-foreground">The text and picture of the main question are above, so they are not repeated here.</p>
          <BlocksEditor label="Shared setup blocks" blocks={sharedSetupBlocks(draft.content.context)} onChange={(blocks) => edit((d) => void (d.content.context = withSharedSetupBlocks(d.content.context, blocks)))} />
        </section>
        <SectionsOptions draft={draft} edit={edit} />
        <section aria-labelledby="simple-methods-h" className="space-y-4">
          <h3 id="simple-methods-h" className={heading}>Method tags</h3>
          <TagPicker kind="method" label="Methods" values={draft.content.methodTags} pickedTopics={draft.content.topicTags} change={(v) => edit((d) => void (d.content.methodTags = v))} />
          <MissingTagNote />
        </section>
        <OldUploads draft={draft} />
        {published && !draft.publishedSolutionPolicy && <SolutionPermissions key={draft.problemId} problemId={draft.problemId} />}
        {published && onUnpublish && <UnpublishZone disabled={false} onUnpublish={onUnpublish} />}
      </div>
    </details>
  );
}
