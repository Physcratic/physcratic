import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newProblem, type EditorDraft } from "../lib/problem-authoring-editor";
import { normalizeStatementImages } from "../lib/author-media";
import { authoredCardImage } from "../lib/authored-card-image";
import { cardImageBlock } from "../lib/authored-first-image";
import type { CollectionEntry } from "../lib/unified-arena";
import { addPart, allParts, cardOnlyOf, issueTarget, removeCardOnly, replacePicture, setCardOnly, setCardOnlyAlt, setIntro, setPictureAlt, simpleIssues } from "../components/authoring/simple-model";
import { CARD_ONLY_FIELD, CardOnlyPictureView, CardPictureView, removedNoteAfter, type CardOnlyPictureState, type CardPictureState } from "../components/authoring/simple-more-options";
import { authorMediaMaxBytes, pictureLimitsText } from "../lib/author-media";
import { cardImageRefusal } from "../lib/author-media-references";
import { blockerField, CARD_IMAGE_BLOCK, publishBlockers } from "../components/authoring/publish-blockers";
import { fieldStep } from "../components/authoring/studio-steps";
import { UnifiedProblemCard } from "../components/physics/unified-arena-collection";

(globalThis as { React?: typeof React }).React = React;

const uuid = () => crypto.randomUUID();
const draft = (): EditorDraft => ({ problemId: uuid(), version: 1, state: "draft", slug: "", ...structuredClone(newProblem()) });
/** A draft with a question and a described picture in its first part, as the editor keeps it. */
function withPartPicture() {
  const d = draft();
  setIntro(d, [{ kind: "text", text: "A block slides down a ramp." }]);
  addPart(d);
  const partId = allParts(d)[0].part.id;
  const picture = uuid();
  replacePicture(d, partId, picture);
  setPictureAlt(d, partId, "A ramp");
  normalizeStatementImages(d.content);
  return { d, picture };
}
const edit = (d: EditorDraft, fn: (d: EditorDraft) => void) => {
  fn(d);
  normalizeStatementImages(d.content);
};

test("set, describe, replace and remove the picture for the card only, never touching a block", () => {
  const { d, picture } = withPartPicture();
  const blocks = JSON.stringify([d.content.context, d.content.sections]);
  const card = uuid();
  edit(d, (x) => setCardOnly(x, card));
  assert.deepEqual(cardOnlyOf(d), { mediaId: card, alt: "" });
  edit(d, (x) => setCardOnlyAlt(x, "A cart on a hill"));
  assert.equal(cardOnlyOf(d)?.alt, "A cart on a hill");
  const next = uuid();
  edit(d, (x) => setCardOnly(x, next));
  assert.deepEqual(cardOnlyOf(d), { mediaId: next, alt: "" }, "a new picture never keeps the old description");
  assert.equal(JSON.stringify([d.content.context, d.content.sections]), blocks, "no statement block changed");
  assert.deepEqual(d.content.attachments.map((a) => a.id).sort(), [picture, next].sort());
  edit(d, (x) => removeCardOnly(x));
  assert.equal(cardOnlyOf(d), null);
  assert.equal("cardImage" in d.content, false, "removing leaves the document as it was before");
  assert.deepEqual(d.content.attachments.map((a) => a.id), [picture]);
  edit(d, (x) => setCardOnlyAlt(x, "nothing to describe"));
  assert.equal("cardImage" in d.content, false, "a description alone never makes a picture");
});

test("an undescribed picture for the card only blocks Publish at its own field in Details, and blames no other image", () => {
  const { d } = withPartPicture();
  edit(d, (x) => setCardOnly(x, uuid()));
  assert.deepEqual(simpleIssues(d).filter((i) => i.field.startsWith("picture:")), [{ field: "picture:card", message: "Describe the card picture so everyone can follow it." }]);
  assert.ok(!simpleIssues(d).some((i) => i.field === "options:problem"), "no second, general message");
  const blockers = publishBlockers(d).filter((b) => b.code === "image-needs-alt");
  assert.equal(blockers.length, 1, "only the card picture is listed");
  assert.equal(blockers[0].blockId, CARD_IMAGE_BLOCK);
  assert.equal(blockers[0].step, "details");
  assert.equal(blockerField(blockers[0], d), "picture:card");
  assert.equal(fieldStep("picture:card"), "details");
  assert.equal(issueTarget("picture:card"), CARD_ONLY_FIELD);
  edit(d, (x) => setCardOnlyAlt(x, "A cart"));
  assert.ok(!simpleIssues(d).some((i) => i.field === "picture:card"));
  assert.equal(publishBlockers(d).filter((b) => b.code === "image-needs-alt").length, 0);
  // An undescribed part picture is still blamed on the part, not on the card picture.
  setPictureAlt(d, allParts(d)[0].part.id, "");
  assert.deepEqual(publishBlockers(d).filter((b) => b.code === "image-needs-alt").map((b) => blockerField(b, d)), [`picture:${allParts(d)[0].part.id}`]);
});

const state = (over: Partial<CardOnlyPictureState> = {}): CardOnlyPictureState => ({ picture: null, hasFirstPicture: true, busy: false, error: "", note: "", locked: false, provisional: false, ...over });
const render = (s: CardOnlyPictureState) => renderToStaticMarkup(createElement(CardOnlyPictureView, { state: s, onFile: () => {}, onAlt: () => {}, onRemove: () => {}, onTouch: () => {} }));

test("empty: it says what the card shows now and offers one upload with the file limits", () => {
  const html = render(state());
  assert.match(html, /<h3[^>]*>Picture for the card only<\/h3>/);
  assert.match(html, /Shown on your problem card in place of the first picture\. It never shows in the problem\./);
  assert.match(html, /Your card shows the first picture of the problem\./);
  assert.match(render(state({ hasFirstPicture: false })), /Your card has no picture yet\./);
  assert.match(html, /<button[^>]*class="[^"]*min-h-11[^"]*"[^>]*>[\s\S]*Upload a picture for the card only/);
  assert.match(html, /PNG, JPEG or WebP, at most 3 MB\./);
  assert.match(html, /accept="image\/png,image\/jpeg,image\/webp"/);
  assert.match(html, /aria-label="Picture for the card only, file"/);
  assert.match(html, new RegExp(`data-simple-field="${CARD_ONLY_FIELD}"`));
  assert.doesNotMatch(html, /Describe the card picture|Remove picture for the card only/);
  assert.match(render(state({ provisional: true })), /<button[^>]*disabled=""[^>]*>[\s\S]*Upload a picture for the card only/);
});

test("set: a required 16px description with a visible error, Choose a different picture, and Remove", () => {
  const html = render(state({ picture: { mediaId: uuid(), alt: "" }, issue: "Describe the card picture so everyone can follow it." }));
  assert.match(html, /<label[^>]*>Describe the card picture \(required\)<\/label>/);
  const input = html.match(/<input id="[^"]*-alt"[^>]*>/)?.[0] ?? "";
  assert.match(input, /aria-invalid="true"/);
  assert.match(input, /text-base/, "inputs are 16px");
  assert.match(html, /<p id="[^"]*-alt-error" class="text-base text-destructive">Describe the card picture so everyone can follow it\.<\/p>/, "the error is words, not colour alone");
  assert.match(html, /Choose a different picture/);
  assert.match(html, /Remove picture for the card only/);
  for (const button of html.match(/<button[^>]*>/g) ?? []) assert.match(button, /min-h-11/, "every button is at least 44px high");
  assert.doesNotMatch(html, /Upload a picture for the card only|Your card shows the first picture/);
  // The file input comes after the description, so Publish focuses the description.
  assert.ok(html.indexOf("-alt\"") < html.indexOf('type="file"'));
});

test("Choose a different picture follows the same rule as the empty upload: off while an upload runs or before the first save", () => {
  const picture = { mediaId: uuid(), alt: "A cart" };
  const choose = (html: string) => html.match(/<button[^>]*>\s*Choose a different picture\s*<\/button>/)?.[0] ?? "";
  assert.match(choose(render(state({ picture, provisional: true }))), /disabled=""/, "provisional");
  assert.match(choose(render(state({ picture, locked: true }))), /disabled=""/, "locked");
  assert.doesNotMatch(choose(render(state({ picture }))), /disabled=""/);
  const upload = (html: string) => html.match(/<button[^>]*>[\s\S]*?Upload a picture for the card only<\/button>/)?.[0] ?? "";
  for (const over of [{ provisional: true }, { locked: true }]) assert.match(upload(render(state(over))), /disabled=""/, JSON.stringify(over));
});

test("the Removed line belongs to the removal it reports, and any later change of the card picture ends it", () => {
  const removed = { text: "Removed. Your card has no picture.", seen: null };
  assert.equal(removedNoteAfter(removed, null), removed, "still true while the card has no picture for the card only");
  const loaded = uuid();
  assert.equal(removedNoteAfter(removed, loaded), null, "a reload, a restored copy, a resolved conflict or an upload set one");
  assert.equal(removedNoteAfter(removedNoteAfter(removed, loaded), null), null, "and it does not come back when that one goes");
  assert.equal(removedNoteAfter(null, null), null);
});

test("one wording for the picture limit, in the controls and in the server refusal", () => {
  assert.equal(pictureLimitsText, "PNG, JPEG or WebP, at most 3 MB.");
  assert.equal(authorMediaMaxBytes, 3 * 1024 * 1024, "the real limit, which every upload message calls 3 MB");
  assert.equal(cardImageRefusal, `Choose another card picture. ${pictureLimitsText}`);
  for (const html of [render(state()), render(state({ picture: { mediaId: uuid(), alt: "" } }))]) {
    assert.ok(html.includes(pictureLimitsText));
    assert.doesNotMatch(html, /MiB/);
  }
  const card = renderToStaticMarkup(createElement(CardPictureView, { state: { picture: null, busy: false, error: "", note: "", locked: false, provisional: false }, onFile: () => {}, onAlt: () => {}, onRemove: () => {}, onTouch: () => {} }));
  assert.ok(card.includes(pictureLimitsText), "Card picture says it the same way");
  assert.doesNotMatch(card, /MiB/);
});

test("Remove waits for an upload, and an upload error is said in words", () => {
  const picture = { mediaId: uuid(), alt: "A cart" };
  const removeButton = (html: string) => html.match(/<button[^>]*>\s*Remove picture for the card only\s*<\/button>/)?.[0] ?? "";
  assert.match(removeButton(render(state({ picture, busy: true, locked: true }))), /disabled=""/);
  assert.doesNotMatch(removeButton(render(state({ picture }))), /disabled=""/);
  assert.match(render(state({ busy: true, locked: true })), /role="status"[^>]*>Uploading…</);
  assert.match(render(state({ error: "Daily upload limit reached." })), /role="alert"[^>]*>Daily upload limit reached\.</);
  assert.match(render(state({ note: "Removed. Your card shows the first picture of the problem again." })), /role="status"[^>]*>Removed\. Your card shows the first picture of the problem again\.</);
});

test("the Card picture help says when the card shows the picture for the card only instead", () => {
  const base: CardPictureState = { picture: null, busy: false, error: "", note: "", locked: false, provisional: false };
  const html = (s: CardPictureState) => renderToStaticMarkup(createElement(CardPictureView, { state: s, onFile: () => {}, onAlt: () => {}, onRemove: () => {}, onTouch: () => {} }));
  assert.match(html(base), /Shown on your problem card and at the top of the problem\./, "unchanged without one");
  assert.match(html({ ...base, overridden: true }), /Shown at the top of the problem\. Your card shows the picture for the card only instead\./);
});

test("every new string follows the copy rules", () => {
  const all = [render(state()), render(state({ hasFirstPicture: false })), render(state({ picture: { mediaId: uuid(), alt: "" }, issue: "x" }))].join("");
  // Visible words only: the class names carry HTML entities.
  const words = all.replace(/<[^>]*>/g, " ");
  assert.match(words, /Picture for the card only/);
  assert.doesNotMatch(words, /[\u2013\u2014;\u00b7\u2022]/);
});

// The card: content → cardImageBlock (the same choice the card route and the library SQL make) → the card image → the card.
const problemId = "11111111-1111-4111-8111-111111111111", revisionId = "22222222-2222-4222-8222-222222222222";
function cardFor(content: unknown) {
  const chosen = cardImageBlock(content);
  const image = chosen ? authoredCardImage(problemId, revisionId, chosen.alt) : undefined;
  const entry: CollectionEntry = { key: `authored:${problemId}`, kind: "authored", id: problemId, title: "Block on a Ramp", tags: [], summary: "Published community problem", estimatedDifficulty: null, author: null, ...(image ? { image } : {}) };
  return renderToStaticMarkup(createElement(UnifiedProblemCard, { problem: entry }));
}
const imgOf = (html: string) => html.match(/<img [^>]*>/)?.[0] ?? "";

test("the card shows the picture for the card only when set, and the first picture otherwise", () => {
  const { d } = withPartPicture();
  const first = imgOf(cardFor(d.content));
  assert.match(first, /alt="A ramp"/, "the first picture of the problem by default");
  assert.match(first, new RegExp(`src="/card-images/${problemId}/${revisionId}"`));
  edit(d, (x) => setCardOnly(x, uuid()));
  edit(d, (x) => setCardOnlyAlt(x, "A cart on a hill"));
  const cardOnly = imgOf(cardFor(d.content));
  assert.match(cardOnly, /alt="A cart on a hill"/);
  assert.equal((cardFor(d.content).match(/<img /g) ?? []).length, 1, "one picture on the card");
  edit(d, (x) => removeCardOnly(x));
  assert.equal(imgOf(cardFor(d.content)), first, "after Remove the card is exactly as before");
  const none = draft();
  setIntro(none, [{ kind: "text", text: "Text only" }]);
  assert.doesNotMatch(cardFor(none.content), /<img|data-card-image/, "no picture at all shows none, as today");
});
