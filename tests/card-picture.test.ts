import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newProblem, draftPayload, type EditorBlock, type EditorDraft } from "../lib/problem-authoring-editor";
import { publishableDraftSchema } from "../lib/problem-authoring";
import { collectAuthorMedia, normalizeStatementImages } from "../lib/author-media";
import { firstImageBlock } from "../lib/authored-first-image";
import { addPart, allParts, coverOf, removeCover, replacePicture, setCover, setCoverAlt, setIntro, simpleIssues } from "../components/authoring/simple-model";
import { CardPictureView, type CardPictureState } from "../components/authoring/simple-more-options";

(globalThis as { React?: typeof React }).React = React;

const uuid = () => crypto.randomUUID();
const draft = (): EditorDraft => ({ problemId: uuid(), version: 1, state: "draft", slug: "", ...structuredClone(newProblem()) });
const image = (mediaId = uuid(), alt = ""): EditorBlock => ({ id: uuid(), kind: "image", mediaId, alt, caption: "" });
const images = (blocks: readonly EditorBlock[]) => blocks.filter((b) => b.kind === "image");
/** What the community card picks, with the same reader the card route and its SQL twin use. */
const cardMedia = (d: EditorDraft) => firstImageBlock(d.content)?.mediaId ?? null;

test("a new card picture goes first in the shared context and is what the card picks", () => {
  const d = draft();
  setIntro(d, [{ kind: "text", text: "A block slides down a ramp." }]);
  addPart(d);
  const partImage = uuid();
  replacePicture(d, allParts(d)[0].part.id, partImage);
  assert.equal(cardMedia(d), partImage, "before a card picture the card shows the part's picture");
  const cover = uuid();
  setCover(d, cover);
  assert.equal(d.content.context[0].kind, "image");
  assert.equal(d.content.context[0].kind === "image" && d.content.context[0].mediaId, cover);
  assert.equal(d.content.context[1].kind, "text", "the main question text stays and comes after it");
  assert.equal(coverOf(d)?.mediaId, cover);
  assert.equal(cardMedia(d), cover);
});

test("replacing the card picture keeps one block in its place and never adds a second", () => {
  const d = draft();
  setCover(d, uuid());
  setCoverAlt(d, "A ramp");
  d.content.context = d.content.context.map((b) => (b.kind === "image" ? { ...b, caption: "Figure 1" } : b));
  const before = coverOf(d)!;
  const next = uuid();
  setCover(d, next);
  const after = coverOf(d)!;
  assert.equal(images(d.content.context).length, 1);
  assert.equal(after.blockId, before.blockId);
  assert.equal(after.mediaId, next);
  assert.equal(after.alt, "", "a new picture never keeps the description written for the old one");
  assert.equal(d.content.context[0].kind === "image" && d.content.context[0].caption, "", "nor its caption");
  assert.equal(cardMedia(d), next);
});

test("an existing setup picture already is the card picture and is not duplicated", () => {
  const d = draft();
  const setup = uuid();
  d.content.context = [{ id: uuid(), kind: "text", spans: [{ kind: "text", text: "Setup" }] }, image(setup, "Old setup")];
  assert.equal(coverOf(d)?.mediaId, setup);
  assert.equal(cardMedia(d), setup);
  const next = uuid();
  setCover(d, next);
  assert.equal(images(d.content.context).length, 1);
  assert.equal(d.content.context[1].kind === "image" && d.content.context[1].mediaId, next, "it keeps its place after the text");
  assert.equal(coverOf(d)?.alt, "", "the old setup description is cleared for the new picture");
  assert.equal(cardMedia(d), next);
});

test("removing the card picture gives the card the next picture in reading order, or none", () => {
  const d = draft();
  addPart(d);
  const partImage = uuid();
  replacePicture(d, allParts(d)[0].part.id, partImage);
  setCover(d, uuid());
  removeCover(d);
  assert.equal(coverOf(d), null);
  assert.equal(cardMedia(d), partImage);
  const plain = draft();
  setIntro(plain, [{ kind: "text", text: "Text only" }]);
  setCover(plain, uuid());
  removeCover(plain);
  assert.equal(cardMedia(plain), null);
  assert.deepEqual(plain.content.context.map((b) => b.kind), ["text"]);
  removeCover(plain);
  assert.deepEqual(plain.content.context.map((b) => b.kind), ["text"], "removing with no card picture changes nothing");
});

test("the card picture is a public statement image and needs a description to publish", () => {
  const d = draft();
  d.content.title = "Ramp";
  addPart(d);
  const cover = uuid();
  setCover(d, cover);
  // The editor runs this on every edit (components/authoring/problem-editor.tsx).
  normalizeStatementImages(d.content);
  const payload = draftPayload(d);
  assert.deepEqual(payload.content.attachments.filter((a) => a.id === cover), [{ id: cover, purpose: "statement-image" }]);
  assert.deepEqual(collectAuthorMedia(payload.content, payload.privateParts).filter((r) => r.id === cover), [{ id: cover, purpose: "statement-image" }]);
  assert.ok(simpleIssues(d).some((i) => i.field === "picture:main"), "no description blocks publishing");
  assert.equal(publishableDraftSchema.safeParse({ problemId: d.problemId, version: d.version, ...payload }).success, false);
  setCoverAlt(d, "A block on a ramp");
  assert.ok(!simpleIssues(d).some((i) => i.field === "picture:main"));
});

const state = (over: Partial<CardPictureState> = {}): CardPictureState => ({ picture: null, busy: false, error: "", note: "", locked: false, provisional: false, ...over });
const render = (s: CardPictureState) => renderToStaticMarkup(createElement(CardPictureView, { state: s, fieldKey: "p:main", onFile: () => {}, onAlt: () => {}, onRemove: () => {}, onTouch: () => {} }));

test("Card picture shows its empty state with the file limits", () => {
  const html = render(state());
  assert.match(html, /<h3[^>]*>Card picture<\/h3>/);
  assert.match(html, /Shown on your problem card and at the top of the problem\./);
  assert.match(html, /Upload a card picture/);
  assert.match(html, /PNG, JPEG or WebP, at most 3 MiB\./);
  assert.match(html, /accept="image\/png,image\/jpeg,image\/webp"/);
  assert.doesNotMatch(html, /Describe the image \(required\)/);
  assert.doesNotMatch(html, /Remove card picture/);
  assert.match(html, /data-simple-field="p:main"/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(CardPictureView, { state: state(), onFile: () => {}, onAlt: () => {}, onRemove: () => {}, onTouch: () => {} })), /data-simple-field/, "the steps give it no field key");
  assert.match(render(state({ provisional: true })), /<button[^>]*disabled=""[^>]*>[\s\S]*Upload a card picture/);
});

test("Card picture shows an uploaded picture with a required description and Remove", () => {
  const html = render(state({ picture: { blockId: uuid(), mediaId: uuid(), alt: "" }, issue: "Describe the image so everyone can follow it." }));
  assert.match(html, /Describe the image \(required\)/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /Describe the image so everyone can follow it\./);
  assert.match(html, /Choose a different picture/);
  assert.match(html, /Remove card picture/);
  assert.doesNotMatch(html, /Upload a card picture/);
});

test("Remove card picture waits while an upload runs, so a late upload cannot set a picture after a removal", () => {
  const picture = { blockId: uuid(), mediaId: uuid(), alt: "A ramp" };
  const removeButton = (html: string) => html.match(/<button[^>]*>\s*Remove card picture\s*<\/button>/)?.[0] ?? "";
  assert.match(removeButton(render(state({ picture, busy: true, locked: true }))), /disabled=""/);
  assert.doesNotMatch(removeButton(render(state({ picture }))), /disabled=""/, "enabled again when no upload runs");
});

test("Card picture says when an upload is in progress or failed", () => {
  const busy = render(state({ busy: true, locked: true }));
  assert.match(busy, /role="status"[^>]*>Uploading…</);
  const failed = render(state({ error: "Daily upload limit reached." }));
  assert.match(failed, /role="alert"[^>]*>Daily upload limit reached\.</);
  assert.doesNotMatch(render(state()), /role="alert"/);
});
