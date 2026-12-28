/**
 * Simple mode for Problem Studio: pure helpers that read and write the saved draft.
 * Nothing here adds a field to the draft or changes how it is validated, published or graded.
 * Every function that changes a draft only touches what Simple shows, and keeps the rest as it was.
 */
import {
  AnswerReadError,
  SymbolTable,
  displayName,
  normaliseName,
  readExpression,
  readNumber,
} from "@/lib/answer-reader";
import { bareLabel } from "@/lib/part-colors";
import { withoutEmphasis } from "@/lib/inline-emphasis";
import { canParent, isLeadInPart, roman, subPartOf, type LeadInAnswer } from "@/lib/part-groups";
import { parseRating } from "@/lib/rating-bands";
import { checkSampled, undecidedMessage } from "@/lib/sampled-check";
import { describeAuthoredResult } from "@/lib/authored-feedback";
import { resultMessage } from "@/lib/solve-feedback";
import { answerFromBuffer } from "@/lib/authored-student";
import { normalizeNumericUnits, type GradeEvaluation } from "@/lib/authored-grading-contracts";
import { authoredKeySchema, hasAuthoredStatement, publishableDraftSchema } from "@/lib/problem-authoring";
import { draftPayload, moveItem, setPartAnswerMode, type EditorBlock, type EditorDraft } from "@/lib/problem-authoring-editor";
import { codeOfIssue, type IssueCode } from "@/lib/problem-authoring-codes";
import { blockerField, type PublishBlocker } from "./publish-blockers";

export type Key = EditorDraft["privateParts"][number]["key"];
export type PrivatePart = EditorDraft["privateParts"][number];
type Part = EditorDraft["content"]["sections"][number]["parts"][number];

/** The tick box text. The saved rights declaration is exactly this. */
export const RIGHTS_TEXT =
  "I wrote this problem and I'm happy to share it on Physcratic.";

/** The default tolerance of the Arena and practice checker for a number. It is changed in the part's More options. */
export const DEFAULT_ABS_TOL = 1e-9;
export const DEFAULT_REL_TOL = 0.01;

/**
 * The unit labels the authored-problem checker knows. A copy of the list in lib/authored-numeric-grading.ts
 * (that file is server only). tests/simple-model.test.ts checks every entry against the real checker.
 */
export const UNITS = [
  "m", "cm", "mm", "km", "s", "ms", "kg", "g", "A", "K", "mol", "cd", "rad", "sr", "Hz", "N", "Pa", "J", "W", "C",
  "V", "F", "Ω", "S", "Wb", "T", "H", "lm", "lx", "Bq", "Gy", "Sv", "kat", "m/s", "m/s^2", "m^2", "m^3", "kg/m^3",
] as const;
const unitSet = new Set<string>(["", ...UNITS]);
export const knownUnit = (units: string) => unitSet.has(normalizeNumericUnits(units));

const nameShape = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;

/**
 * Whether Studio opens a saved problem in PDF mode. Only a statement PDF, or a solution PDF on a problem with no typed
 * statement yet, means the author wrote it in PDF mode. Pictures alone do not, because the steps have pictures too.
 */
export function opensInPdfMode(d: EditorDraft): boolean {
  const doc = d.content;
  if (doc.attachments.some((a) => a.purpose === "statement-pdf")) return true;
  if (!doc.attachments.some((a) => a.purpose === "solution-pdf")) return false;
  const blocks = [...doc.context, ...doc.sections.flatMap((s) => [...s.blocks, ...s.parts.flatMap((p) => p.blocks)])];
  return !blocks.some((b) => b.kind === "text" ? b.spans.some((s) => (s.kind === "text" ? s.text : s.latex).trim()) : b.kind === "math" && Boolean(b.latex.trim()));
}

// ---------------------------------------------------------------------------------------------------------------
// Text with maths. Simple edits the first text block of a field as spans: text and inline equations.
// ---------------------------------------------------------------------------------------------------------------

export type Span = { kind: "text"; text: string } | { kind: "math"; latex: string };

/** Text with each equation between dollar signs. Only for titles, tests and messages. */
export function spansToText(spans: readonly Span[]): string {
  return spans.map((s) => (s.kind === "text" ? s.text : `$${s.latex}$`)).join("");
}
export function textToSpans(text: string): Span[] {
  const spans: Span[] = [];
  let last = 0;
  for (const match of text.matchAll(/\$([^$]+)\$/g)) {
    if (match.index > last) spans.push({ kind: "text", text: text.slice(last, match.index) });
    spans.push({ kind: "math", latex: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length || spans.length === 0) spans.push({ kind: "text", text: text.slice(last) });
  return spans;
}
const firstTextIndex = (blocks: readonly EditorBlock[]) => blocks.findIndex((b) => b.kind === "text");
const firstImageIndex = (blocks: readonly EditorBlock[]) => blocks.findIndex((b) => b.kind === "image");
/** The spans of the first text block. Other blocks (equations, images) are Simple's picture or are edited in More options, and are kept. */
export function blocksSpans(blocks: readonly EditorBlock[]): Span[] {
  const i = firstTextIndex(blocks);
  const block = i >= 0 ? blocks[i] : undefined;
  return block && block.kind === "text" ? block.spans.map((s) => ({ ...s })) : [];
}
export const blocksText = (blocks: readonly EditorBlock[]) => spansToText(blocksSpans(blocks));
/** The blocks with the first text block set to `spans`. Other blocks are not touched. */
export function withBlocksSpans(blocks: EditorBlock[], spans: readonly Span[]): EditorBlock[] {
  const i = firstTextIndex(blocks);
  const next: Span[] = spans.length ? spans.map((s) => ({ ...s })) : [{ kind: "text", text: "" }];
  if (i >= 0) {
    const copy = [...blocks];
    copy[i] = { ...(blocks[i] as Extract<EditorBlock, { kind: "text" }>), spans: next };
    return copy;
  }
  if (!spans.length) return blocks;
  return [{ id: crypto.randomUUID(), kind: "text", spans: next }, ...blocks];
}
/** Blocks Simple does not show: everything except the first text block and the first picture. */
const hiddenBlocks = (blocks: readonly EditorBlock[]) => {
  const text = firstTextIndex(blocks) >= 0 ? 1 : 0;
  const picture = firstImageIndex(blocks) >= 0 ? 1 : 0;
  return Math.max(0, blocks.length - text - picture);
};

/**
 * The blocks Simple's own fields do not show. A question owns its first text block and its first picture, and a worked solution owns its
 * first text block only (`picture` is false). Whatever sits between and around them stays where it is. This is the same split as `hiddenBlocks` counts.
 */
const ownSlots = (blocks: readonly EditorBlock[], picture: boolean) => new Set([firstTextIndex(blocks), picture ? firstImageIndex(blocks) : -1].filter((i) => i >= 0));
export function extraBlocks(blocks: readonly EditorBlock[], picture = true): EditorBlock[] {
  const mine = ownSlots(blocks, picture);
  return blocks.filter((_, i) => !mine.has(i));
}
/** The ids of the blocks Simple's own text field and picture box edit, or undefined where there is none yet. */
function ownIds(blocks: readonly EditorBlock[], picture: boolean) {
  return { text: blocks[firstTextIndex(blocks)]?.id, image: picture ? blocks[firstImageIndex(blocks)]?.id : undefined };
}
/** Simple's own blocks keep their place, and the extras fill the other places in the order they are shown. */
function fillInPlace(blocks: readonly EditorBlock[], shown: readonly EditorBlock[], picture: boolean, lead: EditorBlock[]): EditorBlock[] {
  const mine = ownSlots(blocks, picture);
  const out: EditorBlock[] = [];
  let next = 0;
  blocks.forEach((block, i) => {
    if (mine.has(i)) out.push(block);
    else if (next < shown.length) out.push(shown[next++]);
  });
  return [...lead, ...out, ...shown.slice(next)];
}
/** Each own block goes after the last extra that came before it and is still shown, so removing an extra never moves a later one in front. */
function fillAnchored(blocks: readonly EditorBlock[], shown: readonly EditorBlock[], picture: boolean, lead: EditorBlock[]): EditorBlock[] {
  const mine = ownSlots(blocks, picture);
  const before: string[] = [];
  const owns: { block: EditorBlock; before: string[] }[] = [];
  blocks.forEach((block, i) => {
    if (mine.has(i)) owns.push({ block, before: [...before] });
    else before.push(block.id);
  });
  const at = new Map(shown.map((b, i) => [b.id, i]));
  let previous = 0;
  const slots = owns.map((own) => (previous = Math.max(previous, Math.max(-1, ...own.before.map((id) => at.get(id) ?? -1)) + 1)));
  const out: EditorBlock[] = [...lead];
  for (let s = 0; s <= shown.length; s++) {
    owns.forEach((own, k) => { if (slots[k] === s) out.push(own.block); });
    if (s < shown.length) out.push(shown[s]);
  }
  return out;
}
/**
 * Puts an edited list of extra blocks back, or returns null when the result would change which block Simple's own text field or picture box edits.
 * Only a block that is already there counts: a first text or picture added where there was none becomes the field's own. So an extra text block never
 * ends up above the question's text and an extra picture never above its picture, and nothing is dropped or duplicated.
 */
export function mergeExtraBlocks(blocks: readonly EditorBlock[], shown: readonly EditorBlock[], picture = true): EditorBlock[] | null {
  // With no text yet, a text block added here would turn into the field's own text and leave the list. An empty one takes that place first.
  const lead: EditorBlock[] = firstTextIndex(blocks) < 0 && shown.some((b) => b.kind === "text") ? [{ id: crypto.randomUUID(), kind: "text", spans: [{ kind: "text", text: "" }] }] : [];
  const was = ownIds(blocks, picture);
  const mine = ownSlots(blocks, picture);
  const wanted = new Set([...blocks.filter((_, i) => mine.has(i)), ...shown, ...lead].map((b) => b.id));
  for (const candidate of [fillInPlace(blocks, shown, picture, lead), fillAnchored(blocks, shown, picture, lead)]) {
    const now = ownIds(candidate, picture);
    const kept = (was.text === undefined || was.text === now.text) && (was.image === undefined || was.image === now.image);
    const whole = candidate.length === wanted.size && candidate.every((b) => wanted.has(b.id));
    if (kept && whole) return candidate;
  }
  return null;
}
/** Puts an edited list of extra blocks back. A result that would change Simple's own blocks is refused and the blocks come back unchanged. */
export function withExtraBlocks(blocks: readonly EditorBlock[], shown: readonly EditorBlock[], picture = true): EditorBlock[] {
  return mergeExtraBlocks(blocks, shown, picture) ?? [...blocks];
}
const sameBlock = (a: EditorBlock | undefined, b: EditorBlock) => !!a && JSON.stringify(a) === JSON.stringify(b);
/**
 * Applies one edit made in a group to the latest blocks. `prev` is the list the group showed when the edit began and `next` is what it became.
 * A block the edit did not change keeps its latest version, and a block added in the meantime is kept, so two quick edits never undo each other
 * and Simple's own fields are always the latest. `hidePictures` is for a group that does not list pictures, which stay where they are. Returns
 * null when Simple's own blocks would change.
 */
export function tryExtraEdit(latest: readonly EditorBlock[], prev: readonly EditorBlock[], next: readonly EditorBlock[], picture = true, hidePictures = false): EditorBlock[] | null {
  const listed = (b: EditorBlock) => !(hidePictures && b.kind === "image");
  const latestExtras = extraBlocks(latest, picture);
  const latestById = new Map(latestExtras.map((b) => [b.id, b]));
  const prevById = new Map(prev.map((b) => [b.id, b]));
  const nextIds = new Set(next.map((b) => b.id));
  // A block the edit did not change takes its latest version, and is gone if it was removed meanwhile. A changed or added block is the edit's.
  const merged = next.flatMap((b) => (sameBlock(prevById.get(b.id), b) ? (latestById.has(b.id) ? [latestById.get(b.id)!] : []) : [b]));
  const concurrent = latestExtras.filter((b) => listed(b) && !prevById.has(b.id) && !nextIds.has(b.id));
  const visible = [...merged, ...concurrent];
  let full: EditorBlock[];
  if (hidePictures) {
    full = [];
    let at = 0;
    for (const b of latestExtras) {
      if (!listed(b)) full.push(b);
      else if (at < visible.length) full.push(visible[at++]);
    }
    full.push(...visible.slice(at));
  } else full = visible;
  return mergeExtraBlocks(latest, full, picture);
}
export function applyExtraEdit(latest: readonly EditorBlock[], prev: readonly EditorBlock[], next: readonly EditorBlock[], picture = true, hidePictures = false): EditorBlock[] {
  return tryExtraEdit(latest, prev, next, picture, hidePictures) ?? [...latest];
}
/**
 * Moves one block of a question, the main question or a worked solution from `from` to `to`, so an author can put a picture
 * anywhere among the text and equations. Only the order changes, and the student page, the Student preview and the card follow
 * it. Returns null for a move that would change which block Simple's own text field or picture box edits (a second text going
 * above the question text, say), as the More options list refuses it too. A picture passing text or equations is always fine.
 */
export function moveBlockTo(blocks: readonly EditorBlock[], from: number, to: number, picture = true): EditorBlock[] | null {
  if (from === to || from < 0 || to < 0 || from >= blocks.length || to >= blocks.length) return null;
  const next = [...blocks];
  const [block] = next.splice(from, 1);
  next.splice(to, 0, block);
  const was = ownIds(blocks, picture);
  const now = ownIds(next, picture);
  return was.text === now.text && was.image === now.image ? next : null;
}
export const canMoveBlockTo = (blocks: readonly EditorBlock[], from: number, to: number, picture = true) => moveBlockTo(blocks, from, to, picture) !== null;

/**
 * Splits the text block at `index` at each line break, so a picture can go between its lines. The first piece keeps the
 * block's id, so the question field still edits it, and the others follow as their own text blocks. Inline equations stay in
 * their line. Returns null when there is no line break with words on both sides, or the list would pass 100 blocks.
 */
export function splitTextAt(blocks: readonly EditorBlock[], index: number): EditorBlock[] | null {
  const block = blocks[index];
  if (!block || block.kind !== "text") return null;
  const lines: Span[][] = [[]];
  for (const span of block.spans) {
    if (span.kind === "math") { lines[lines.length - 1].push({ ...span }); continue; }
    span.text.split("\n").forEach((piece, i) => {
      if (i > 0) lines.push([]);
      if (piece) lines[lines.length - 1].push({ kind: "text", text: piece });
    });
  }
  const filled = lines.filter((line) => line.some((s) => (s.kind === "text" ? s.text : s.latex).trim()));
  if (filled.length < 2 || blocks.length - 1 + filled.length > 100) return null;
  const pieces: EditorBlock[] = filled.map((spans, i) => ({ id: i === 0 ? block.id : crypto.randomUUID(), kind: "text", spans }));
  return [...blocks.slice(0, index), ...pieces, ...blocks.slice(index + 1)];
}
export const canSplitTextAt = (blocks: readonly EditorBlock[], index: number) => splitTextAt(blocks, index) !== null;

/** A short name of a block for the order list and its announcements: the image description, the first words of a text, or "Equation". */
export function blockName(block: EditorBlock): string {
  const cut = (s: string) => {
    const t = s.replace(/\s+/g, " ").trim();
    return t.length > 48 ? `${t.slice(0, 47).trimEnd()}…` : t;
  };
  if (block.kind === "image") return cut(block.alt || block.caption) ? `Image, ${cut(block.alt || block.caption)}` : "Image";
  if (block.kind === "math") return cut(block.latex) ? `Equation, ${cut(block.latex)}` : "Equation";
  // Bold and italic marks are left out, so the list and the announcement give only the words.
  const words = cut(block.spans.map((s) => (s.kind === "text" ? withoutEmphasis(s.text) : s.latex)).join(""));
  return words ? `Text, ${words}` : "Empty text";
}

/** What a screen reader hears after a move, such as "Image moved to position 2 of 4, before Text, Concepts and results." */
export function movedMessage(blocks: readonly EditorBlock[], to: number): string {
  const block = blocks[to];
  if (!block) return "";
  const kind = block.kind === "image" ? "Image" : block.kind === "math" ? "Equation" : "Text";
  const where = blocks[to + 1] ? `, before ${blockName(blocks[to + 1])}` : to > 0 ? `, after ${blockName(blocks[to - 1])}` : "";
  return `${kind} moved to position ${to + 1} of ${blocks.length}${where}.`;
}

/** The shared setup is the extra blocks of the main question. */
export const sharedSetupBlocks = (blocks: readonly EditorBlock[]): EditorBlock[] => extraBlocks(blocks, true);
export const withSharedSetupBlocks = (blocks: readonly EditorBlock[], shown: readonly EditorBlock[]): EditorBlock[] => withExtraBlocks(blocks, shown, true);

/** The caption of the first picture, which Simple's picture box shows. */
export function captionOf(blocks: readonly EditorBlock[]): string {
  const block = blocks.find((b): b is Extract<EditorBlock, { kind: "image" }> => b.kind === "image");
  return block ? block.caption : "";
}
/** Sets the caption of the first picture and leaves every other block as it is. */
export function withFirstCaption(blocks: readonly EditorBlock[], caption: string): EditorBlock[] {
  const i = firstImageIndex(blocks);
  return blocks.map((b, j) => (j === i && b.kind === "image" ? { ...b, caption } : b));
}

/** The first words of a question as a title: up to five words, title case, no equations. */
export function deriveTitle(spans: readonly Span[]): string {
  const small = new Set(["a", "an", "the", "of", "in", "on", "at", "to", "is", "are", "and", "or", "for", "by", "with"]);
  const words = spans
    .filter((s): s is Extract<Span, { kind: "text" }> => s.kind === "text")
    .map((s) => s.text)
    .join(" ")
    .replace(/[^\p{L}\p{N}'\s-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5);
  while (words.length > 2 && small.has(words.at(-1)!.toLowerCase())) words.pop();
  return words
    .map((w, i) => (i > 0 && small.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
    .slice(0, 200);
}

/** Symbols written in the equations of a question, offered on the answer palette. Never saved. */
export function mathSymbols(spans: readonly Span[]): string[] {
  const names: string[] = [];
  for (const span of spans) {
    if (span.kind !== "math") continue;
    try {
      const table = new SymbolTable([], true);
      readExpression(span.latex, table);
      for (const name of table.names) if (nameShape.test(name) && !names.includes(name)) names.push(name);
    } catch {
      /* A half-written equation offers nothing. */
    }
  }
  return names.slice(0, 20);
}

// ---------------------------------------------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------------------------------------------

export const partLetter = (index: number) => String.fromCharCode(97 + (index % 26)) + (index >= 26 ? String(Math.floor(index / 26) + 1) : "");

export { roman, subPartOf } from "@/lib/part-groups";
/** The part and the sub-parts directly after it, as ids. A sub-part's own group is itself. */
export function groupOf(d: EditorDraft, partId: string): string[] {
  const section = d.content.sections.find((s) => s.parts.some((p) => p.id === partId));
  if (!section) return [];
  const at = section.parts.findIndex((p) => p.id === partId);
  const head = section.parts[at];
  const ids = [head.id];
  if (!canParent(head.label)) return ids;
  for (const p of section.parts.slice(at + 1)) {
    if (subPartOf(p.label)?.parent !== head.label) break;
    ids.push(p.id);
  }
  return ids;
}
/** True for a part that sits inside a group, directly under its parent or a sibling. */
export function isNested(d: EditorDraft, partId: string): boolean {
  for (const s of d.content.sections) {
    const at = s.parts.findIndex((p) => p.id === partId);
    if (at < 0) continue;
    const sub = subPartOf(s.parts[at].label);
    if (!sub) return false;
    for (let i = at - 1; i >= 0; i--) {
      const label = s.parts[i].label;
      if (label === sub.parent) return true;
      if (subPartOf(label)?.parent !== sub.parent) return false;
    }
  }
  return false;
}
/** The part's saved answer as the lead-in rule reads it. A cleared box saves no key, and an expression with nothing typed is empty too. */
export function leadInAnswer(entry: PrivatePart): LeadInAnswer {
  const key = entry.key;
  if (!key || (key.kind === "expression" && !key.expected.trim())) return null;
  return key.kind;
}
/**
 * A lead-in is a part with sub-parts directly after it and an empty or manual answer. Its text introduces the sub-parts and
 * only they are answered, so it asks for no final answer, answer settings or worked solution. A part with a typed answer and
 * sub-parts keeps its box. The rule is isLeadInPart, the same one the community problem page uses.
 */
export function isLeadIn(d: EditorDraft, partId: string): boolean {
  const section = d.content.sections.find((s) => s.parts.some((p) => p.id === partId));
  return !!section && isLeadInPart(section.parts, section.parts.findIndex((p) => p.id === partId), leadInAnswer(privateFor(d, partId)));
}
/** A part with sub-parts that keeps its own answer box because the author typed an answer. */
export const answersWithSubParts = (d: EditorDraft, partId: string) => groupOf(d, partId).length > 1 && !isLeadIn(d, partId);
/**
 * The draft as it is saved and published. The server wants a key for every part, so a lead-in that is not manual yet gets
 * the explicit manual key here. Only an empty answer is filled, never a typed one. The author never sees it, and it is not
 * the author picking hand-grading: isHandGraded reads only the parts the author marked. The draft passed in is not changed.
 * A save passes `written`, and the ids of the parts given the key are added to it, so the editor knows which manual keys
 * it wrote in this session. An empty expression key loses its angle unit and exclusions here. The server keeps neither
 * on a manual key, and it refuses an expression key with nothing typed, so they could never be saved.
 */
export function withLeadInKeys(d: EditorDraft, written?: Set<string>): EditorDraft {
  const ids = allParts(d).map((r) => r.part.id).filter((id) => isLeadIn(d, id) && privateFor(d, id).key?.kind !== "manual");
  if (ids.length === 0) return d;
  const next = structuredClone(d);
  for (const id of ids) {
    allParts(next).find((r) => r.part.id === id)!.part.answerMode = "manual";
    upsertPrivate(next, { ...privateFor(next, id), key: { kind: "manual" } });
    written?.add(id);
  }
  return next;
}
/** How the draft got from one state to the next, as the lead-in reset reads it. */
export type DraftChange = {
  /** True when the author edited the draft in the steps. False for a whole draft put in place: a load, a saved copy or a restore. */
  byAuthor: boolean;
  /** The parts whose manual key withLeadInKeys wrote in this editing session. */
  written: ReadonlySet<string>;
  /** The parts the author marked hand-graded in this browser. */
  marked?: ReadonlySet<string>;
};
/**
 * The parts that were lead-ins in `before` and lost their sub-parts in `after` through the author's own edit, still with
 * exactly the manual key this session's save gave them, and not marked hand-graded. Simple puts each back to an empty
 * answer, so it asks for one again. A manual key that was already there when the draft loaded or was restored is the
 * author's choice, perhaps made in another browser, so it is never reset.
 */
export function formerLeadIns(before: EditorDraft, after: EditorDraft, change: DraftChange): string[] {
  if (!change.byAuthor) return [];
  const marked = change.marked ?? new Set<string>();
  return allParts(after).map((r) => r.part.id).filter((id) => {
    const key = privateFor(after, id).key;
    return change.written.has(id) && allParts(before).some((r) => r.part.id === id) && isLeadIn(before, id) && groupOf(after, id).length === 1 && key?.kind === "manual" && Object.keys(key).length === 1 && !marked.has(id);
  });
}
/** One spelling for a label: (a), [a], A and a are the same label. */
const labelKey = (label: string) => bareLabel(label).toLowerCase();
/** The letter after the last one a top level part uses, so sub-parts and renamed parts do not count. */
export function nextTopLetter(d: EditorDraft): string {
  const parts = allParts(d).map((r) => r.part);
  const used = new Set(parts.map((p) => labelKey(p.label)));
  const topParts = parts.filter((p) => !isNested(d, p.id));
  const top = new Set(topParts.map((p) => labelKey(p.label)));
  let i = -1;
  for (let n = 0; n < 60; n++) if (top.has(partLetter(n))) i = n + 1;
  // No top level part is a plain letter, so count them instead.
  if (i < 0) i = topParts.length;
  while (used.has(partLetter(i))) i++;
  return partLetter(i);
}
/** The label the next sub-part of this part gets, or "" when it cannot have one. */
export function nextSubLabel(d: EditorDraft, parentId: string): string {
  const ref = allParts(d).find((r) => r.part.id === parentId);
  if (!ref || !canParent(ref.part.label) || isNested(d, parentId)) return "";
  const children = groupOf(d, parentId).slice(1);
  let n = 1 + Math.max(0, ...children.map((id) => subPartOf(allParts(d).find((r) => r.part.id === id)!.part.label)!.n));
  // A label used anywhere is skipped, such as a(ii) left behind after a renamed a(i) split the group.
  const used = new Set(allParts(d).map((r) => labelKey(r.part.label)));
  while (n < 50 && used.has(labelKey(`${ref.part.label}(${roman(n)})`))) n++;
  return n < 50 ? `${ref.part.label}(${roman(n)})` : "";
}
/** Adds a sub-part after the parent's last sub-part. Nothing happens at the 50 part cap. */
export function addSubPart(d: EditorDraft, parentId: string): string | null {
  const label = nextSubLabel(d, parentId);
  if (!label || allParts(d).length >= 50) return null;
  const section = d.content.sections.find((s) => s.parts.some((p) => p.id === parentId))!;
  const group = groupOf(d, parentId);
  const at = section.parts.findIndex((p) => p.id === group.at(-1));
  const part = newPart(d, 0);
  part.label = label;
  section.parts.splice(at + 1, 0, part);
  return part.id;
}

export type PartRef = { part: Part; sectionIndex: number; partIndex: number; position: number };
/** Every part of every section, in reading order. */
export function allParts(draft: EditorDraft): PartRef[] {
  let position = 0;
  return draft.content.sections.flatMap((section, sectionIndex) =>
    section.parts.map((part, partIndex) => ({ part, sectionIndex, partIndex, position: position++ })),
  );
}
export const privateFor = (draft: EditorDraft, partId: string): PrivatePart =>
  draft.privateParts.find((p) => p.partId === partId) ?? { partId, key: null, hints: [], solution: [] };

function upsertPrivate(d: EditorDraft, entry: PrivatePart) {
  const at = d.privateParts.findIndex((p) => p.partId === entry.partId);
  if (at >= 0) d.privateParts[at] = entry;
  else d.privateParts.push(entry);
}
/**
 * The answer type a new part starts with, and the one a cleared answer box goes back to: an expression with no answer yet.
 * The key stays null until the author types an answer, because a saved expression must have one. Publish then asks for it
 * on the Answer step. Hand-grading is only ever the author's own pick in the answer type list.
 */
export const DEFAULT_ANSWER_MODE = "expression" as const;
export function setDefaultAnswer(d: EditorDraft, partId: string) {
  const ref = allParts(d).find((r) => r.part.id === partId);
  if (!ref) return;
  ref.part.answerMode = DEFAULT_ANSWER_MODE;
  upsertPrivate(d, { ...structuredClone(privateFor(d, partId)), key: null });
}
function newPart(d: EditorDraft, position: number): Part {
  const id = crypto.randomUUID();
  const part: Part = { id, label: partLetter(position), blocks: [], answerMode: DEFAULT_ANSWER_MODE };
  upsertPrivate(d, { partId: id, key: null, hints: [], solution: [] });
  return part;
}
/** A problem has one section and one part from the start. Further sections are added in More options. */
export function ensureSimpleShape(d: EditorDraft) {
  if (d.content.sections.length === 0)
    d.content.sections.push({ id: crypto.randomUUID(), title: "", blocks: [], parts: [] });
  if (allParts(d).length === 0) d.content.sections[0].parts.push(newPart(d, 0));
}
export function addPart(d: EditorDraft) {
  ensureSimpleShape(d);
  const section = d.content.sections.at(-1)!;
  if (allParts(d).length >= 50) return;
  const label = nextTopLetter(d);
  section.parts.push({ ...newPart(d, 0), label });
}
/** A further section starts with one part, so Simple always has a part to show in it. */
export function addSection(d: EditorDraft) {
  ensureSimpleShape(d);
  if (d.content.sections.length >= 30 || allParts(d).length >= 50) return;
  const label = nextTopLetter(d);
  d.content.sections.push({ id: crypto.randomUUID(), title: "", blocks: [], parts: [{ ...newPart(d, 0), label }] });
}
/** Removes a section with its parts and their private answer content. */
export function removeSection(d: EditorDraft, sectionId: string) {
  const gone = new Set(d.content.sections.find((s) => s.id === sectionId)?.parts.map((p) => p.id));
  d.content.sections = d.content.sections.filter((s) => s.id !== sectionId);
  d.privateParts = d.privateParts.filter((p) => !gone.has(p.partId));
}
/** What the problem-level More options holds that the author saved earlier. It opens by itself for these. */
export function problemOptionsHaveContent(d: EditorDraft): boolean {
  const c = d.content;
  return (
    c.sections.length > 1 ||
    c.sections.some((s) => s.title.trim() || s.blocks.length) ||
    hiddenBlocks(c.context) > 0 ||
    c.methodTags.length > 0 ||
    c.attachments.some((a) => a.purpose.endsWith("pdf"))
  );
}
/** A part can go while some other part is left, so a lone parent with its sub-parts stays. */
export const canRemovePart = (d: EditorDraft, partId: string) => allParts(d).length > groupOf(d, partId).length;
/** Removes a part with its sub-parts and their private answer content. */
export function removePart(d: EditorDraft, partId: string) {
  const gone = new Set(groupOf(d, partId));
  for (const section of d.content.sections) section.parts = section.parts.filter((p) => !gone.has(p.id));
  d.privateParts = d.privateParts.filter((p) => !gone.has(p.partId));
}
/** Update the image sequence without dropping or reordering surrounding statement text and equations. */
export function replacePartImages(d: EditorDraft, partId: string, images: EditorBlock[]) {
  const part = allParts(d).find(r => r.part.id === partId)?.part;
  if (!part) return;
  const next = images.filter(b => b.kind === "image");
  const oldIds = new Set(part.blocks.filter(b => b.kind === "image").map(b => b.id));
  const keptIds = new Set(next.map(b => b.id));
  const existing = next.filter(b => oldIds.has(b.id));
  let at = 0;
  const blocks = part.blocks.flatMap<EditorBlock>(block => block.kind === "image" ? (keptIds.has(block.id) ? [existing[at++]] : []) : [block]);
  part.blocks = [...blocks, ...next.filter(b => !oldIds.has(b.id))];
}

/**
 * Sets the question of a part. The title follows the first question until the author writes their own.
 * `partId` is any part. Only the first part feeds the title.
 */
export function setQuestion(d: EditorDraft, partId: string, spans: readonly Span[]) {
  const refs = allParts(d);
  const ref = refs.find((r) => r.part.id === partId);
  if (!ref) return;
  const before = deriveTitle(blocksSpans(ref.part.blocks));
  ref.part.blocks = withBlocksSpans(ref.part.blocks, spans);
  if (refs[0].part.id === partId && (!d.content.title.trim() || d.content.title === before)) d.content.title = deriveTitle(spans);
}
/** The intro many older drafts keep in the shared context. Simple shows it only when it has text. */
export function setIntro(d: EditorDraft, spans: readonly Span[]) {
  d.content.context = withBlocksSpans(d.content.context, spans);
}
/** The first image of the main question (the shared setup). More images are edited in the shared setup. */
export const contextPictureOf = (d: EditorDraft): Picture | null => pictureOf(d.content.context);
export function addContextPicture(d: EditorDraft, mediaId: string) {
  if (d.content.context.some((b) => b.kind === "image")) return;
  const at = firstTextIndex(d.content.context) + 1;
  d.content.context = [...d.content.context.slice(0, at), { id: crypto.randomUUID(), kind: "image", mediaId, alt: "", caption: "" }, ...d.content.context.slice(at)];
}
/** Swaps the file of the main question's picture and keeps its block, description and caption. With no picture it adds one. */
export function replaceContextPicture(d: EditorDraft, mediaId: string) {
  const i = firstImageIndex(d.content.context);
  if (i < 0) return addContextPicture(d, mediaId);
  d.content.context = d.content.context.map((b, j) => (j === i && b.kind === "image" ? { ...b, mediaId } : b));
}
export function setContextPictureAlt(d: EditorDraft, alt: string) {
  const i = firstImageIndex(d.content.context);
  if (i >= 0) d.content.context = d.content.context.map((b, j) => (j === i && b.kind === "image" ? { ...b, alt } : b));
}
export function removeContextPicture(d: EditorDraft) {
  const i = firstImageIndex(d.content.context);
  if (i >= 0) d.content.context = d.content.context.filter((_, j) => j !== i);
}
/**
 * The card picture. A community card shows the first image of the problem in reading order (shared context, then each
 * section's blocks, then its parts' blocks), see lib/authored-first-image.ts. The card picture is the first image of the
 * shared context, which is the main question's picture, so an existing setup picture already is the card picture and
 * setting one never adds a second. A new one goes first in the context, ahead of every other image of the problem.
 */
export const coverOf = (d: EditorDraft): Picture | null => contextPictureOf(d);
/**
 * Sets the card picture. An existing one keeps its block and place, and its description and caption are cleared, so a new
 * picture can never publish with words written for the old one. With none, a new one goes first in the shared context.
 */
export function setCover(d: EditorDraft, mediaId: string) {
  const i = firstImageIndex(d.content.context);
  if (i >= 0) {
    d.content.context = d.content.context.map((b, j) => (j === i && b.kind === "image" ? { ...b, mediaId, alt: "", caption: "" } : b));
    return;
  }
  d.content.context = [{ id: crypto.randomUUID(), kind: "image", mediaId, alt: "", caption: "" }, ...d.content.context];
}
export const setCoverAlt = setContextPictureAlt;
/** Removes the card picture. The card then shows the next image in reading order, or no picture. */
export const removeCover = removeContextPicture;
/**
 * The card only picture. It shows on the problem card in place of the first picture and never in the problem itself, so it
 * is kept out of every block list (`content.cardImage`). The editor's normaliser adds its statement-image reference.
 */
export const cardOnlyOf = (d: EditorDraft): { mediaId: string; alt: string } | null => d.content.cardImage ?? null;
/** Sets or replaces the card only picture. A new picture never keeps the description written for the old one. */
export function setCardOnly(d: EditorDraft, mediaId: string) {
  d.content.cardImage = { mediaId, alt: "" };
}
export function setCardOnlyAlt(d: EditorDraft, alt: string) {
  if (d.content.cardImage) d.content.cardImage = { ...d.content.cardImage, alt };
}
/** Removes the card only picture. The card goes back to the first picture of the problem, or no picture. */
export function removeCardOnly(d: EditorDraft) {
  delete d.content.cardImage;
}
/** Replaces all blocks of a question, for the blocks Simple's own fields do not show. */
export function setQuestionBlocks(d: EditorDraft, partId: string, blocks: EditorBlock[]) {
  const part = allParts(d).find((r) => r.part.id === partId)?.part;
  if (part) part.blocks = blocks;
}
/** Replaces all blocks of a worked solution. */
export function setSolutionBlocks(d: EditorDraft, partId: string, blocks: EditorBlock[]) {
  const entry = structuredClone(privateFor(d, partId));
  entry.solution = blocks;
  upsertPrivate(d, entry);
}
export function setSolution(d: EditorDraft, partId: string, spans: readonly Span[]) {
  const entry = structuredClone(privateFor(d, partId));
  entry.solution = withBlocksSpans(entry.solution, spans);
  upsertPrivate(d, entry);
}

export type Picture = { blockId: string; mediaId: string; alt: string };
/** The first picture of a part's question. More pictures are edited in the part's More options. */
export function pictureOf(blocks: readonly EditorBlock[]): Picture | null {
  const block = blocks.find((b): b is Extract<EditorBlock, { kind: "image" }> => b.kind === "image");
  return block ? { blockId: block.id, mediaId: block.mediaId, alt: block.alt } : null;
}
/** Puts an uploaded picture after the question text. The statement-image reference is added by the editor's normaliser. */
export function addPicture(d: EditorDraft, partId: string, mediaId: string) {
  const part = allParts(d).find((r) => r.part.id === partId)?.part;
  if (!part || part.blocks.some((b) => b.kind === "image")) return;
  const at = firstTextIndex(part.blocks) + 1;
  part.blocks = [...part.blocks.slice(0, at), { id: crypto.randomUUID(), kind: "image", mediaId, alt: "", caption: "" }, ...part.blocks.slice(at)];
}
/** Swaps the file of a part's picture and keeps its block, description and caption. With no picture it adds one. */
export function replacePicture(d: EditorDraft, partId: string, mediaId: string) {
  const part = allParts(d).find((r) => r.part.id === partId)?.part;
  if (!part) return;
  const i = firstImageIndex(part.blocks);
  if (i < 0) return addPicture(d, partId, mediaId);
  part.blocks = part.blocks.map((b, j) => (j === i && b.kind === "image" ? { ...b, mediaId } : b));
}
export function setPictureAlt(d: EditorDraft, partId: string, alt: string) {
  const part = allParts(d).find((r) => r.part.id === partId)?.part;
  if (!part) return;
  const i = firstImageIndex(part.blocks);
  if (i >= 0) part.blocks = part.blocks.map((b, j) => (j === i && b.kind === "image" ? { ...b, alt } : b));
}
export function removePicture(d: EditorDraft, partId: string) {
  const part = allParts(d).find((r) => r.part.id === partId)?.part;
  if (!part) return;
  const i = firstImageIndex(part.blocks);
  if (i >= 0) part.blocks = part.blocks.filter((_, j) => j !== i);
}

// ---------------------------------------------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------------------------------------------

export type AnswerRead =
  | { kind: "empty" }
  | { kind: "number"; value: number }
  | { kind: "expression"; symbols: string[] }
  | { kind: "error"; message: string };

/** The text of an answer as Simple shows it, taken from the saved key. */
export function answerText(key: Key): string {
  if (!key || key.kind === "manual") return "";
  if (key.kind === "numeric") return key.value === null || key.value === "" ? "" : String(key.value);
  return key.expected;
}

/**
 * Decides what an answer is. A plain number (4.9, 3e8, 3×10^8, \frac{1}{2}) is a number. Anything else is an
 * expression whose symbols the reader finds. Function names (sin, ln) and constants (π, e) are never symbols.
 * A number followed by a unit is refused with a pointer to the Unit box, so a unit is never read as a symbol.
 */
export function readAnswer(raw: string): AnswerRead {
  const text = raw.trim();
  if (!text) return { kind: "empty" };
  if (text.length > 180) return { kind: "error", message: "This answer is longer than 180 characters. Shorten it." };
  try {
    return { kind: "number", value: readNumber(text) };
  } catch {
    /* Not a plain number. */
  }
  const united = /^(.+?)\s+([^\s\d][^\s]*)$/.exec(text);
  if (united && united[2] !== "" && unitSet.has(united[2])) {
    try {
      readNumber(united[1]);
      return { kind: "error", message: `Type only the number here. Choose the unit ${united[2]} in the Unit box once the number is read.` };
    } catch {
      /* Not a number with a unit. Read the whole text below. */
    }
  }
  try {
    const table = new SymbolTable([], true);
    // A new key is explicit: a bare log is refused here, so nobody saves one that means ln by accident.
    readExpression(text, table, { logRole: "answer" });
    const bad = table.names.find((n) => !nameShape.test(n));
    if (bad) return { kind: "error", message: `${displayName(bad)} cannot be saved as a symbol. Use letters, digits and underscores, starting with a letter.` };
    if (table.names.length > 20) return { kind: "error", message: "An answer can use up to 20 symbols." };
    return { kind: "expression", symbols: [...table.names] };
  } catch (error) {
    if (error instanceof AnswerReadError) return { kind: "error", message: error.message };
    return { kind: "error", message: "This answer could not be read. Check the brackets and the symbols." };
  }
}

export const symbolLabels = (names: readonly string[]) => names.map(displayName);

/**
 * Sets the answer of one part from the text the author typed. The answer type, the symbols and the tolerance
 * are decided here. Settings that only More options shows (limits, angle unit, exclusions, tolerance) are kept
 * when the answer stays the same kind.
 */
export function applyAnswer(d: EditorDraft, partId: string, read: AnswerRead, text: string) {
  const ref = allParts(d).find((r) => r.part.id === partId);
  if (!ref) return;
  const entry = structuredClone(privateFor(d, partId));
  const old = entry.key;
  if (read.kind === "number") {
    const units = old?.kind === "numeric" ? old.units : "";
    entry.key =
      old?.kind === "numeric"
        ? { ...old, value: read.value, units }
        : { kind: "numeric", value: read.value, units, absTol: DEFAULT_ABS_TOL, relTol: DEFAULT_REL_TOL };
    ref.part.answerMode = "numeric";
  } else if (read.kind === "expression") {
    const expected = text.trim();
    if (old?.kind === "expression" && old.expected === expected) {
      /* Same answer: leave the whole key alone. */
    } else {
      const previous = old?.kind === "expression" ? old : null;
      entry.key = {
        kind: "expression",
        expected,
        // Symbols that stay keep their place and every setting. New ones follow, in the order the answer uses them.
        variables: [
          ...(previous?.variables.filter((v) => read.symbols.includes(normaliseName(v.name))) ?? []),
          ...read.symbols
            .filter((name) => !previous?.variables.some((v) => normaliseName(v.name) === name))
            .map((name) => ({ name, domain: "real" as const, assumptions: [] as ("positive" | "nonnegative" | "nonzero")[] })),
        ],
        angleUnit: previous?.angleUnit ?? "radians",
        exclusions: previous?.exclusions ?? [],
      };
    }
    ref.part.answerMode = "expression";
  } else if (read.kind === "empty") {
    // A cleared box goes back to the default, never to hand-grading.
    entry.key = null;
    ref.part.answerMode = DEFAULT_ANSWER_MODE;
  } else return; // An unreadable answer changes nothing, and Publish stays blocked.
  upsertPrivate(d, entry);
}
/** "Hide the unit from students". Off removes the field, so a key that never had it is saved as it was. */
export function setHideUnit(d: EditorDraft, partId: string, hide: boolean) {
  const entry = structuredClone(privateFor(d, partId));
  if (entry.key?.kind !== "numeric") return;
  const { hideUnit: _old, ...rest } = entry.key;
  void _old;
  entry.key = hide ? { ...rest, hideUnit: true } : rest;
  upsertPrivate(d, entry);
}
export function setUnits(d: EditorDraft, partId: string, units: string) {
  const entry = structuredClone(privateFor(d, partId));
  if (entry.key?.kind !== "numeric") return;
  entry.key = { ...entry.key, units };
  upsertPrivate(d, entry);
}

/**
 * True when the answer box can show and edit this part's saved answer. An empty expression, such as one just picked in
 * More options, belongs to the box. A saved expression the box cannot read is edited in More options instead.
 */
export function boxOwnsAnswer(entry: PrivatePart): boolean {
  const key = entry.key;
  if (!key || key.kind === "manual" || key.kind === "numeric") return true;
  return key.kind === "expression" && (!key.expected.trim() || readAnswer(key.expected).kind === "expression");
}
/**
 * A part is hand-graded only when its key is manual and the author picked that. A new part and a cleared answer box are
 * an expression with no answer yet, never manual. In the steps, an older manual key still asks for a final answer until
 * the author picks hand-grading: `marked` holds the part ids the author picked in this browser, and the draft does not
 * say which parts the published revision had, so a problem opened in another browser asks again. In PDF mode
 * (`fileFirst`) a saved manual key counts as picked.
 */
export function isHandGraded(d: EditorDraft, partId: string, marked: ReadonlySet<string> = new Set(), fileFirst = false): boolean {
  // In PDF mode a saved manual key is the author's choice, as it was in PDF mode's old answer panel, so it publishes as before.
  // A new part there is an expression, so a manual key only comes from the author picking it.
  return privateFor(d, partId).key?.kind === "manual" && (fileFirst || marked.has(partId));
}
/** Changes the answer type the way More options does, with the same default tolerances as an answer typed in the box. */
export function setSimpleAnswerMode(d: EditorDraft, partId: string, mode: "numeric" | "expression" | "manual") {
  // An expression with nothing typed yet is the default. Its key stays null, so the draft still saves.
  if (mode === "expression") return setDefaultAnswer(d, partId);
  setPartAnswerMode(d, partId, mode);
  const entry = d.privateParts.find((p) => p.partId === partId);
  if (entry?.key?.kind === "numeric") entry.key = { ...entry.key, absTol: DEFAULT_ABS_TOL, relTol: DEFAULT_REL_TOL };
}
/** True when More options holds something other than the defaults, so it should start open. */
export function partNeedsOptions(d: EditorDraft, partId: string): boolean {
  return privateFor(d, partId).hints.length > 0 || partNeedsAnswerOptions(d, partId);
}
/** The answer settings hold more than the defaults, or the box cannot show the answer. */
export function partNeedsAnswerOptions(d: EditorDraft, partId: string): boolean {
  const entry = privateFor(d, partId);
  const key = entry.key;
  if (!boxOwnsAnswer(entry)) return true;
  if (key?.kind === "numeric") return key.absTol !== DEFAULT_ABS_TOL || key.relTol !== DEFAULT_REL_TOL;
  if (key?.kind === "expression")
    return key.angleUnit !== "radians" || key.exclusions.length > 0 || key.variables.some((v) => v.min !== undefined || v.max !== undefined || v.assumptions.length > 0);
  return false;
}
/** The section's parts in moving units: a top level part with its sub-parts, or one stray part. */
function unitsOf(d: EditorDraft, parts: readonly Part[]): Part[][] {
  const units: Part[][] = [];
  for (let i = 0; i < parts.length; ) {
    const size = groupOf(d, parts[i].id).length;
    units.push(parts.slice(i, i + size));
    i += size;
  }
  return units;
}
/** Where a move goes: a whole group past the neighbouring group, or a sub-part past a sibling. Null when it cannot move. */
function planMove(d: EditorDraft, partId: string, delta: -1 | 1): { section: EditorDraft["content"]["sections"][number]; parts: Part[] } | null {
  const section = d.content.sections.find((s) => s.parts.some((p) => p.id === partId));
  if (!section) return null;
  const units = unitsOf(d, section.parts);
  const u = units.findIndex((unit) => unit.some((p) => p.id === partId));
  const unit = units[u];
  if (unit[0].id === partId) {
    if (!units[u + delta]) return null;
    return { section, parts: moveItem(units, u, delta).flat() };
  }
  const at = unit.findIndex((p) => p.id === partId);
  if (at + delta < 1 || at + delta >= unit.length) return null;
  units[u] = moveItem(unit, at, delta);
  return { section, parts: units.flat() };
}
export const canMovePart = (d: EditorDraft, partId: string, delta: -1 | 1) => planMove(d, partId, delta) !== null;
/** Moves a part up or down inside its section. A parent moves with its sub-parts, and a sub-part stays in its group. */
export function movePart(d: EditorDraft, partId: string, delta: -1 | 1) {
  const plan = planMove(d, partId, delta);
  if (plan) plan.section.parts = plan.parts;
}
/** Not a publish rule: a unit that is not in the list is a custom unit, which students must type exactly as the key spells it. */
export function unitHint(key: Key): string {
  return key?.kind === "numeric" && !knownUnit(key.units) ? `Custom unit. Students must type "${key.units.trim()}" exactly like this, with the same capitals.` : "";
}

// ---------------------------------------------------------------------------------------------------------------
// Publish rights
// ---------------------------------------------------------------------------------------------------------------

export type RightsState = "ticked" | "unticked" | "advanced";
/**
 * "advanced": a draft saved before the rights became the tick only holds the author's own wording. It is kept as it is and
 * still publishes, until the author replaces it with the tick. Nothing new can be written that way.
 */
/** The tick box text when the problem is adapted from somewhere else. The saved rights declaration is exactly this. */
export const ADAPTED_RIGHTS_TEXT = "I have permission to share this adapted problem on Physcratic.";

export type SourceState =
  | { choice: "wrote"; ticked: boolean }
  | { choice: "adapted"; ticked: boolean; source: string }
  | { choice: "advanced"; adapted: boolean; source: string; wording: string };
/** Where the problem is from, read from the saved provenance. Saved wording of the author's own is kept and not shown as a tick. */
export function sourceState(d: EditorDraft): SourceState {
  const { kind, source, rightsDeclaration } = d.content.provenance;
  const own = kind === "original" ? RIGHTS_TEXT : ADAPTED_RIGHTS_TEXT;
  if (rightsDeclaration !== own && rightsDeclaration.trim()) return { choice: "advanced", adapted: kind === "authorized", source, wording: rightsDeclaration };
  const ticked = rightsDeclaration === own;
  return kind === "original" ? { choice: "wrote", ticked } : { choice: "adapted", ticked, source };
}
export function rightsState(d: EditorDraft): RightsState {
  const state = sourceState(d);
  return state.choice === "advanced" ? "advanced" : state.ticked ? "ticked" : "unticked";
}
/** "I wrote it" or "Adapted from". Switching clears the tick, so a rights claim is never carried over to the other choice. */
export function setSourceChoice(d: EditorDraft, choice: "wrote" | "adapted") {
  if (sourceState(d).choice === "advanced") return;
  d.content.provenance = choice === "wrote"
    ? { kind: "original", source: "", rightsDeclaration: "" }
    : { kind: "authorized", source: d.content.provenance.source, rightsDeclaration: "" };
}
export function setSourceText(d: EditorDraft, text: string) {
  if (d.content.provenance.kind !== "authorized") return;
  d.content.provenance = { ...d.content.provenance, source: text.slice(0, 2000) };
}
/** The author's own saved wording goes, and the tick box takes its place, not ticked. Where it is from stays. */
export function replaceWordingWithTick(d: EditorDraft) {
  if (sourceState(d).choice !== "advanced") return;
  d.content.provenance = { ...d.content.provenance, rightsDeclaration: "" };
}
export function setRights(d: EditorDraft, ticked: boolean) {
  const state = sourceState(d);
  if (state.choice === "advanced") return;
  d.content.provenance = { ...d.content.provenance, rightsDeclaration: ticked ? (state.choice === "wrote" ? RIGHTS_TEXT : ADAPTED_RIGHTS_TEXT) : "" };
}

/** The difficulty rating, from the stored string. Null when there is none or it is an older free-text label. */
export const difficultyRating = (d: EditorDraft): number | null => parseRating(d.content.estimatedDifficulty ?? "");
/** An older label that is not a rating. It is kept until the author picks a band or types a rating. */
export const difficultyLabel = (d: EditorDraft): string => (difficultyRating(d) === null ? (d.content.estimatedDifficulty ?? "").trim() : "");
/** Saves a rating. Empty text, or anything that is not a whole rating from 0 to 4000, clears it, so Publish stays blocked until a valid one is typed. Returns whether a rating was saved. */
export function setDifficulty(d: EditorDraft, text: string): boolean {
  const rating = parseRating(text.trim());
  if (rating === null) {
    d.content.estimatedDifficulty = null;
    return false;
  }
  d.content.estimatedDifficulty = String(rating);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// What stops Publish, in plain words, each one tied to a field
// ---------------------------------------------------------------------------------------------------------------

const ALT_RULE = "Every image requires descriptive alternative text before publication";
const DUPLICATE_TAGS_RULE = "Duplicate tags";
const DUPLICATE_TAG: ReadonlySet<IssueCode> = new Set(["duplicate-tag"]);
/** The plain messages for the whole problem. Each one is shown by Simple itself, so the server's wording is not shown beside it. */
export const PROBLEM_MESSAGES = {
  images: "Describe each image in the shared setup and sections, in More options.",
  methodRepeated: "Each method tag can only be used once, in More options.",
  methodOther: "Check the method tags in More options. A problem can have up to 30, and each one can be up to 80 characters.",
  topicRepeated: "A topic is listed twice. Switch the repeated topic off and on again.",
  topicOther: "Check the topics. A problem can have up to 30, and each one can be up to 80 characters.",
} as const;
/** The server's publish rules that Simple words and shows next to its own fields, by code. Anything else is listed by the Publish button. */
const SIMPLE_OWNED_CODES: ReadonlySet<IssueCode> = new Set(["missing-title-or-rights", "missing-statement", "part-needs-key", "missing-difficulty", "image-needs-alt"]);
/** The same rules by message, only for an issue that has no code. */
const SIMPLE_OWNED_RULES = /^(Title and rights provenance required|Add a statement and at least one part\. Use text, statement images or a statement PDF\.|Every published part requires a key or explicit manual mode|Add a difficulty rating from 0 to 4,000\.|Every image requires descriptive alternative text before publication)$/;
const isTagPath = (path: readonly PropertyKey[]) => path[0] === "content" && (path[1] === "methodTags" || path[1] === "topicTags");
/** The server messages Simple does not already say in its own words, so each problem is shown once. Tags are Simple's whole, whatever the rule. */
export function otherIssueMessages(issues: readonly { message: string; path: readonly PropertyKey[] }[]): string[] {
  return issues.filter((i) => !isTagPath(i.path) && !isCode(i, SIMPLE_OWNED_CODES, SIMPLE_OWNED_RULES)).map((i) => i.message);
}
/** Whether an issue has one of these codes. The message is matched only when the issue has no code. */
function isCode(issue: { message: string }, codes: ReadonlySet<IssueCode>, fallback: RegExp | string): boolean {
  const code = codeOfIssue(issue);
  if (code !== "unknown") return codes.has(code);
  return typeof fallback === "string" ? issue.message === fallback : fallback.test(issue.message);
}
/** The `data-simple-field` an issue's field is shown at, and where Publish moves focus. A publish blocker is placed by its code. */
export function issueTarget(field: string): string;
export function issueTarget(blocker: PublishBlocker, draft: EditorDraft): string;
export function issueTarget(field: string | PublishBlocker, draft?: EditorDraft): string {
  if (typeof field !== "string") return issueTarget(draft ? blockerField(field, draft) : "options:problem");
  const [kind, id] = field.split(":");
  return kind === "question" ? `q:${id}` : kind === "answer" ? `a:${id}` : kind === "units" ? `u:${id}` : kind === "picture" ? `p:${id}` : kind === "solution" ? `s:${id}` : kind === "options" ? `o:${id}` : kind === "solution-options" ? `w:${id}` : kind;
}
export type SimpleIssue = { field: string; message: string };
/** True when the draft has an uploaded solution PDF. It is problem level, not tied to a part. */
export function hasSolutionPdf(d: Pick<EditorDraft, "content">): boolean {
  return d.content.attachments.some((a) => a.purpose === "solution-pdf");
}
/** `reads` holds what the author has typed for each part's answer, when it differs from the saved key. */
export function simpleIssues(d: EditorDraft, reads: Readonly<Record<string, string>> = {}, fileFirst = false, handGraded: ReadonlySet<string> = new Set()): SimpleIssue[] {
  const issues: SimpleIssue[] = [];
  const parts = allParts(d);
  if (fileFirst && !hasAuthoredStatement(d.content)) issues.push({ field: "statement", message: "Upload a statement PDF or add statement images or native instructions." });
  if (parts.length === 0) issues.push({ field: "parts", message: "Add a question first." });
  // The server wants a statement somewhere in the problem, not one in every part.
  if (!fileFirst && parts.length > 0 && !hasAuthoredStatement(d.content)) issues.push({ field: `question:${parts[0].part.id}`, message: "Write the question first." });
  // A worked solution is asked for on a problem that has never been published. Older problems publish without one.
  const neverPublished = d.state === "draft";
  // An uploaded solution PDF is the worked solution for the whole problem, so no part asks for typed working.
  const solutionPdf = hasSolutionPdf(d);
  for (const { part } of parts) {
    const pictures = part.blocks.filter((b) => b.kind === "image");
    // Simple shows the first picture of a part in its picture box. A later one is described in the part's More options.
    if (pictures.some((b) => !b.alt.trim())) {
      if (!pictures[0].alt.trim()) issues.push({ field: `picture:${part.id}`, message: "Describe the image so everyone can follow it." });
      else issues.push({ field: fileFirst ? `picture:${part.id}` : `options:${part.id}`, message: fileFirst ? "Describe each image above." : "Describe each image, in More options." });
    }
    const entry = privateFor(d, part.id);
    // The server also wants a description for every image in the hints and the worked solution.
    const undescribed = (blocks: readonly EditorBlock[]) => blocks.some((b) => b.kind === "image" && !b.alt.trim());
    // In the steps, the hints and extra solution blocks are in the More options on Worked solution.
    const solutionOptions = fileFirst ? `options:${part.id}` : `solution-options:${part.id}`;
    if (undescribed(entry.hints)) issues.push({ field: solutionOptions, message: "Describe each image in the hints." });
    if (undescribed(entry.solution)) issues.push({ field: solutionOptions, message: "Describe each image in the worked solution, in More options." });
    // A lead-in asks for nothing more. Its worked solution and hints stay optional, and its key is set when it is saved.
    if (isLeadIn(d, part.id)) continue;
    // Simple asks for a worked solution. Older problems can still publish without one.
    if (!fileFirst && neverPublished && !solutionPdf && !blocksSpans(entry.solution).some((s) => (s.kind === "text" ? s.text.trim() : s.latex.trim())))
      issues.push({ field: `solution:${part.id}`, message: "Add the worked solution, or upload a solution PDF." });
    const typed = part.id in reads ? reads[part.id] : answerText(entry.key);
    const read = readAnswer(typed);
    const keyOk = authoredKeySchema.safeParse(entry.key).success;
    // PDF mode has the same answer box as the steps, so it has the same rules.
    if (!boxOwnsAnswer(entry)) {
      // A key that the box cannot read is checked the way the server checks it.
      if (!keyOk) issues.push({ field: `answer:${part.id}`, message: "Complete the answer settings in More options." });
    } else if (read.kind === "empty") {
      // A part the author chose to hand-grade has no final answer and publishes as it is.
      if (!isHandGraded(d, part.id, handGraded, fileFirst)) issues.push({ field: `answer:${part.id}`, message: "Add the final answer." });
    } else if (read.kind === "error") issues.push({ field: `answer:${part.id}`, message: read.message });
    else if (!keyOk) issues.push({ field: `answer:${part.id}`, message: "Check the answer settings in More options." });
  }
  if (!d.content.title.trim()) issues.push({ field: "title", message: "Add a title." });
  const source = sourceState(d);
  if ((source.choice === "adapted" || (source.choice === "advanced" && source.adapted)) && !source.source.trim()) issues.push({ field: "source", message: "Say where it's from." });
  if (rightsState(d) === "unticked")
    issues.push({ field: "rights", message: source.choice === "adapted" ? "Tick the box to say you have permission to share it." : "Tick the box to say you wrote this problem." });
  if (difficultyRating(d) === null) issues.push({ field: "difficulty", message: "Add a difficulty rating from 0 to 4,000." });
  const contextPicture = contextPictureOf(d);
  if (contextPicture && !contextPicture.alt.trim()) issues.push({ field: "picture:main", message: "Describe the image so everyone can follow it." });
  const cardOnly = cardOnlyOf(d);
  if (cardOnly && !cardOnly.alt.trim()) issues.push({ field: "picture:card", message: "Describe the card picture so everyone can follow it." });
  // What More options holds is judged by the server schema itself, never by a copy of its rules.
  const server = publishableDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...draftPayload(withLeadInKeys(d)) }).error?.issues ?? [];
  const serverSays = (code: IssueCode, message: string) => server.some((i) => isCode(i, new Set([code]), message));
  const covered = (pattern: RegExp) => issues.some((i) => pattern.test(i.field));
  const inOptions = (message: string) => issues.push({ field: "options:problem", message });
  if (serverSays("image-needs-alt", ALT_RULE) && !covered(/^(picture|options|solution-options):/)) inOptions(PROBLEM_MESSAGES.images);
  // The title, the source and the rights tick each have their own field above, so the server's title and rights rule is always one of them.
  // Any tag problem is Simple's to word, so the server's own line is not shown beside it. Only a repeat has a message of its own.
  const tagIssues = (list: "methodTags" | "topicTags") => server.filter((i) => i.path[0] === "content" && i.path[1] === list);
  const method = tagIssues("methodTags");
  if (method.length) inOptions(method.some((i) => isCode(i, DUPLICATE_TAG, DUPLICATE_TAGS_RULE)) ? PROBLEM_MESSAGES.methodRepeated : PROBLEM_MESSAGES.methodOther);
  const topics = tagIssues("topicTags");
  if (topics.length) issues.push({ field: "topics", message: topics.some((i) => isCode(i, DUPLICATE_TAG, DUPLICATE_TAGS_RULE)) ? PROBLEM_MESSAGES.topicRepeated : PROBLEM_MESSAGES.topicOther });
  return issues;
}

// ---------------------------------------------------------------------------------------------------------------
// Test an answer: the same reader and checker a student gets, against this draft's own key
// ---------------------------------------------------------------------------------------------------------------

export type Verdict = "correct" | "incorrect" | "needs-review" | "ungraded";
/** The student's result for a Studio verdict. Words and tone come from lib/authored-feedback.ts, as on the student page. */
function studentResult(verdict: Verdict) {
  // The mapper only reads the status, and the reason for an ungraded one. A Studio part with no key is the manual case.
  const evaluation = (verdict === "ungraded" ? { status: "ungraded", reason: "manual" } : { status: verdict, reason: "" }) as GradeEvaluation;
  const shown = describeAuthoredResult(evaluation);
  if (!shown) throw new Error(`No student label for ${verdict}`);
  return shown;
}
/** The labels a student sees, taken from the same mapper as the student page. */
export const verdictLabel: Record<Verdict, string> = {
  correct: studentResult("correct").label,
  incorrect: studentResult("incorrect").label,
  "needs-review": studentResult("needs-review").label,
  ungraded: studentResult("ungraded").label,
};
export type TestResult =
  | { kind: "none"; message: string }
  | { kind: "unreadable"; message: string }
  | { kind: "checked"; verdict: Verdict; reason: string };

const zero = BigInt(0);
const one = BigInt(1);
const fractionMask = (one << BigInt(52)) - one;
type Dyadic = { coefficient: bigint; exponent: number };
function dyadic(value: number): Dyadic {
  const bytes = new DataView(new ArrayBuffer(8));
  bytes.setFloat64(0, value);
  const bits = bytes.getBigUint64(0);
  const exponent = Number((bits >> BigInt(52)) & BigInt(2047));
  const fraction = bits & fractionMask;
  const coefficient = exponent === 0 ? fraction : (one << BigInt(52)) + fraction;
  return { coefficient: bits >> BigInt(63) ? -coefficient : coefficient, exponent: exponent === 0 ? -1074 : exponent - 1075 };
}
function difference(a: Dyadic, b: Dyadic): Dyadic {
  const exponent = Math.min(a.exponent, b.exponent);
  const c = (a.coefficient << BigInt(a.exponent - exponent)) - (b.coefficient << BigInt(b.exponent - exponent));
  return { coefficient: c < zero ? -c : c, exponent };
}
function atMost(a: Dyadic, b: Dyadic) {
  const exponent = Math.min(a.exponent, b.exponent);
  return a.coefficient << BigInt(a.exponent - exponent) <= b.coefficient << BigInt(b.exponent - exponent);
}

type Evaluation = { status: Verdict; reason: string };
/** The numeric rule of lib/authored-numeric-grading.ts, exact over binary64 values. Parity is tested. */
export function checkNumberLikeStudent(answer: { value: number; units: string }, key: Extract<NonNullable<Key>, { kind: "numeric" }>): Evaluation {
  const expectedUnits = normalizeNumericUnits(key.units);
  const actualUnits = normalizeNumericUnits(answer.units);
  // A custom unit, one the list does not have, matches only the same label, capitals included.
  if (!unitSet.has(expectedUnits)) { if (actualUnits !== expectedUnits) return { status: "needs-review", reason: "units-mismatch" }; }
  else if (!unitSet.has(actualUnits)) return { status: "needs-review", reason: "units-unsupported" };
  else if (expectedUnits !== actualUnits) return { status: "needs-review", reason: "units-mismatch" };
  const value = typeof key.value === "number" ? key.value : Number(key.value);
  const expected = dyadic(value);
  const relative = dyadic(Number(key.relTol));
  const relativeTolerance = {
    coefficient: relative.coefficient * (expected.coefficient < zero ? -expected.coefficient : expected.coefficient),
    exponent: relative.exponent + expected.exponent,
  };
  const delta = difference(dyadic(answer.value), expected);
  return atMost(delta, dyadic(Number(key.absTol))) || atMost(delta, relativeTolerance)
    ? { status: "correct", reason: "within-tolerance" }
    : { status: "incorrect", reason: "outside-tolerance" };
}
/** The expression rule of lib/authored-symbolic-grading.ts. Parity is tested. */
export function checkExpressionLikeStudent(expression: string, key: Extract<NonNullable<Key>, { kind: "expression" }>, seed: string): Evaluation {
  const outcome = checkSampled({
    seed,
    answer: expression,
    references: [key.expected],
    symbols: key.variables.map((v) => ({ name: v.name, assumptions: v.assumptions, min: typeof v.min === "number" ? v.min : undefined, max: typeof v.max === "number" ? v.max : undefined })),
    exclusions: key.exclusions,
    angleUnit: key.angleUnit,
    maxCharacters: 180,
  });
  if (outcome.status === "correct") return { status: "correct", reason: "symbolic-equivalent" };
  if (outcome.status === "incorrect") return { status: "incorrect", reason: "symbolic-counterexample" };
  if (outcome.status === "invalid") return { status: "needs-review", reason: "symbolic-unsupported" };
  return { status: "needs-review", reason: outcome.reason };
}

/**
 * What a student would see for this answer. `seed` is `${problemId}:${partId}`, as on the student route.
 * The key is the one in the draft (already saved or not), parsed with the same schema the server uses.
 */
export function testAnswer(input: { key: Key; seed: string; text: string; units: string }): TestResult {
  const parsedKey = authoredKeySchema.safeParse(input.key);
  if (!parsedKey.success || parsedKey.data.kind === "manual")
    return { kind: "none", message: parsedKey.success ? "This part has no checkable answer yet." : "Finish the answer above first. The checker cannot read it yet." };
  const key = parsedKey.data;
  if (!input.text.trim()) return { kind: "none", message: "Type an answer to see what the checker says." };
  if (key.kind === "numeric") {
    let answer;
    try {
      answer = answerFromBuffer({ kind: "numeric", value: input.text, units: input.units });
    } catch (error) {
      return { kind: "unreadable", message: error instanceof Error ? error.message : "Enter a number." };
    }
    if (answer.kind !== "numeric") return { kind: "unreadable", message: "Enter a number." };
    const result = checkNumberLikeStudent(answer, key);
    return { kind: "checked", verdict: result.status, reason: result.reason };
  }
  let answer;
  try {
    answer = answerFromBuffer({ kind: "expression", expression: input.text });
  } catch {
    return { kind: "unreadable", message: "Enter an answer of at most 180 characters." };
  }
  if (answer.kind !== "expression") return { kind: "unreadable", message: "Enter an answer." };
  const result = checkExpressionLikeStudent(answer.expression, key, input.seed);
  return { kind: "checked", verdict: result.status, reason: result.reason };
}

/** Plain words under the verdict. The labels are the student's. The reasons are for the author. */
export function verdictExplanation(verdict: Verdict, reason: string): string {
  const sees = `A student who types this sees ${verdictLabel[verdict]}.`;
  switch (verdict) {
    case "correct":
      return sees;
    case "incorrect":
      return reason === "outside-tolerance" ? `${sees} It is outside the allowed tolerance.` : `${sees} It disagrees with your answer for some test values.`;
    case "ungraded":
      return "This part is not checked automatically.";
    default:
      if (reason === "units-mismatch") return `${sees} The unit is not the one in your answer.`;
      if (reason === "units-unsupported") return `${sees} The checker does not know this unit.`;
      if (reason === "symbolic-unsupported") return `${sees} The checker could not read it, or it uses a symbol the problem does not have.`;
      if (reason === "time-limit" || reason === "few-valid-sets" || reason === "key-unreadable" || reason === "exclusion")
        return `${sees} ${resultMessage("inconclusive", undecidedMessage(reason))}`;
      return sees;
  }
}

/**
 * What the Test an answer box prints for a result the checker gave. The label and the sentence under it are the
 * student page's words. An unreadable answer shows the student's label and message, not the reader's own error.
 * Null for the author only states with no student result (no key yet, nothing typed).
 */
export function describeTestResult(result: TestResult): { label: string; text: string } | null {
  if (result.kind === "checked") return { label: verdictLabel[result.verdict], text: verdictExplanation(result.verdict, result.reason) };
  if (result.kind === "unreadable") {
    const shown = describeAuthoredResult({ status: "ungraded", reason: "invalid-input" });
    return shown ? { label: shown.label, text: resultMessage(shown.status, shown.message ?? "") } : null;
  }
  return null;
}
