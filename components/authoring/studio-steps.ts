/**
 * The five steps of the Simple editor. Pure, so the grouping is tested without a browser.
 * Each Simple field is shown in exactly one step. A blocker opens the step its field is in.
 */
import type { EditorDraft } from "@/lib/problem-authoring-editor";
import { PUBLISH_STEPS, blockerField, publishBlockers, type PublishBlocker, type PublishStep } from "./publish-blockers";
import { issueTarget, withLeadInKeys, type SimpleIssue } from "./simple-model";

export const STUDIO_STEPS = PUBLISH_STEPS;
export type StudioStep = PublishStep;
export const STEP_NAMES: Record<StudioStep, string> = {
  question: "Question",
  answer: "Answer",
  "worked-solution": "Worked solution",
  details: "Details",
  review: "Review",
};

/** The steps of the fields of a part. Its More options is split: label, order and extra question blocks on Question, answer settings on Answer, hints and extra solution blocks on Worked solution. */
const PART_FIELD_STEP: Record<string, StudioStep> = {
  question: "question",
  picture: "question",
  options: "question",
  answer: "answer",
  units: "answer",
  solution: "worked-solution",
  "solution-options": "worked-solution",
};
/** The fields of the whole problem. */
const PROBLEM_FIELD_STEP: Record<string, StudioStep> = {
  parts: "question",
  statement: "question",
  "picture:main": "question",
  // The card only picture is in the problem's More options, on Details.
  "picture:card": "details",
  title: "details",
  source: "details",
  rights: "details",
  difficulty: "details",
  topics: "details",
  "options:problem": "details",
  review: "review",
};

/** The step a Simple field is shown in, in the form simpleIssues and blockerField use. Null for a field Simple does not have. */
export function fieldStep(field: string): StudioStep | null {
  if (field in PROBLEM_FIELD_STEP) return PROBLEM_FIELD_STEP[field];
  const [kind, id] = field.split(":");
  return id && kind in PART_FIELD_STEP ? PART_FIELD_STEP[kind] : null;
}

/** The step to open and the field to focus for one blocker. */
export function blockerJump(b: PublishBlocker, d: EditorDraft): { step: StudioStep; field: string } {
  const field = blockerField(b, d);
  return { step: fieldStep(field) ?? b.step, field };
}

/** The bar's words for how much is left. */
export const barText = (count: number) => (count === 0 ? "Ready to publish" : count === 1 ? "1 thing left" : `${count} things left`);

/** Everything the rail and the bar show, from the server's own rules. Each blocker counts on the step its field is on. */
export function stepSummary(d: EditorDraft) {
  // A lead-in's key is set when the draft is saved, so the bar judges the draft as it will be saved.
  const blockers = publishBlockers(withLeadInKeys(d));
  const counts = Object.fromEntries(STUDIO_STEPS.map((s) => [s, 0])) as Record<StudioStep, number>;
  for (const b of blockers) counts[blockerJump(b, d).step]++;
  return { blockers, counts, text: barText(blockers.length) };
}

/** The fields of Details, top to bottom. */
const DETAILS_ORDER = ["title", "source", "difficulty", "topics", "options:problem", "picture:card", "rights"];

/** One thing left before Publish: the step and field it opens, and the words the bar shows. */
export type LeftItem = { key: string; step: StudioStep; field: string; label: string };

/**
 * Everything left before Publish, for the bar, the step list and the Publish button. It is every server blocker, worded by
 * Simple where Simple has a message at that field, plus each of Simple's own asks that no blocker covers, such as the
 * worked solution on a problem that has never been published. Publish takes the author to these same fields, so the
 * bar never says "Ready to publish" while Publish would still stop.
 */
export function leftToPublish(d: EditorDraft, issues: readonly SimpleIssue[]) {
  const summary = stepSummary(d);
  const used = new Set<SimpleIssue>();
  const items: LeftItem[] = summary.blockers.map((b, i) => {
    const jump = blockerJump(b, d);
    // Simple words most rules at its own field. When this blocker's field has no message of Simple's, the first one on the same step says it.
    const own = issues.find((issue) => issueTarget(issue.field) === issueTarget(jump.field)) ?? issues.find((issue) => fieldStep(issue.field) === jump.step);
    if (own) used.add(own);
    const field = own?.field ?? jump.field;
    // A rule Simple has no message for is said in the server's own words.
    const said = own?.message ?? b.message;
    return { key: `${b.code}:${b.partId ?? ""}:${b.blockId ?? ""}:${i}`, step: jump.step, field, label: said ? `${STEP_NAMES[jump.step]}: ${said}` : STEP_NAMES[jump.step] };
  });
  for (const issue of issues) {
    if (used.has(issue)) continue;
    const step = fieldStep(issue.field) ?? "review";
    items.push({ key: `simple:${issue.field}:${items.length}`, step, field: issue.field, label: `${STEP_NAMES[step]}: ${issue.message}` });
  }
  // In step order, and on Details in the order the fields are on the page. Everything else keeps its order.
  const rank = (item: LeftItem) => STUDIO_STEPS.indexOf(item.step);
  const place = (item: LeftItem) => Math.max(0, DETAILS_ORDER.indexOf(item.field));
  items.sort((x, y) => rank(x) - rank(y) || place(x) - place(y));
  const counts = Object.fromEntries(STUDIO_STEPS.map((s) => [s, items.filter((item) => item.step === s).length])) as Record<StudioStep, number>;
  return { items, counts, text: barText(items.length) };
}
