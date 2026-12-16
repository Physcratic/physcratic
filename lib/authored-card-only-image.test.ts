import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { PoolClient } from "pg";
import { authorMediaMaxBytes, collectAuthorMedia, normalizeStatementImages } from "./author-media";
import { cardImageRefusal, MediaReferenceError, replaceDraftMedia } from "./author-media-references";
import { cardImageBlock, firstImageBlock } from "./authored-first-image";
import { authoredDocumentSchema, authoredDraftSchema, publicAuthoredContent, publicAuthoredMetadata, publishableDraftSchema, type AuthoredDocument, type PrivatePart } from "./problem-authoring";
import { codeOfIssue } from "./problem-authoring-codes";

// The picture for the card only is `content.cardImage`: { mediaId, alt }. It is never a block, so no reader of the
// statement, hints, worked solution or preview can show it. It is a public statement image like every other picture.

const text = (t: string) => ({ id: randomUUID(), kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });
const image = (mediaId: string, alt = "A ramp") => ({ id: randomUUID(), kind: "image" as const, mediaId, alt, caption: "" });

/** A draft that publishes, with one part, a manual key and an optional statement picture. */
function draft(statementPicture?: string) {
  const partId = randomUUID();
  const content: AuthoredDocument = {
    title: "Block on a Ramp", topicTags: [], methodTags: [], estimatedDifficulty: "1200",
    context: [text("A block slides down a ramp."), ...(statementPicture ? [image(statementPicture)] : [])],
    sections: [{ id: randomUUID(), title: "", blocks: [], parts: [{ id: partId, label: "a", blocks: [text("Find the speed.")], answerMode: "manual" }] }],
    provenance: { kind: "original", source: "", rightsDeclaration: "I wrote this problem." },
    attachments: statementPicture ? [{ id: statementPicture, purpose: "statement-image" }] : [],
  };
  return { problemId: randomUUID(), version: 1, content, privateParts: [{ partId, key: { kind: "manual" }, hints: [], solution: [] }] as PrivatePart[] };
}
const withCard = (d: ReturnType<typeof draft>, mediaId: string, alt: string) => {
  d.content.cardImage = { mediaId, alt };
  normalizeStatementImages(d.content);
  return d;
};
const codes = (result: { error?: { issues: { message: string }[] } }) => (result.error?.issues ?? []).map(codeOfIssue);

test("a document without a picture for the card only parses exactly as before", () => {
  const d = draft(randomUUID());
  const parsed = authoredDocumentSchema.parse(structuredClone(d.content));
  assert.equal("cardImage" in parsed, false, "no key is added to an old document");
  assert.deepEqual(parsed, d.content);
  assert.ok(publishableDraftSchema.safeParse(d).success);
});

test("the picture for the card only is a strict { mediaId, alt } with a statement-image reference", () => {
  const card = randomUUID().toUpperCase();
  const d = withCard(draft(), card, "A cart on a hill");
  const parsed = authoredDocumentSchema.parse(d.content);
  assert.deepEqual(parsed.cardImage, { mediaId: card.toLowerCase(), alt: "A cart on a hill" }, "the id is stored lower case, like every other id");
  const bad = (cardImage: unknown, attachments = d.content.attachments) => authoredDocumentSchema.safeParse({ ...d.content, cardImage, attachments });
  assert.equal(bad({ mediaId: card, alt: "x", caption: "" }).success, false, "no extra key");
  assert.equal(bad({ mediaId: card, alt: "x", kind: "image" }).success, false, "it is not a block");
  assert.equal(bad({ mediaId: "not-a-uuid", alt: "x" }).success, false);
  assert.equal(bad({ mediaId: card }).success, false, "alt is always there, empty in a draft");
  assert.equal(bad({ mediaId: card, alt: "x".repeat(501) }).success, false, "the same 500 character limit as other image descriptions");
  assert.equal(bad(null).success, false, "absent, never null");
  const unreferenced = bad({ mediaId: card, alt: "x" }, []);
  assert.deepEqual(codes(unreferenced), ["image-needs-media"], "the server refuses a picture with no statement-image reference");
  const solutionPdf = bad({ mediaId: card, alt: "x" }, [{ id: card, purpose: "solution-pdf" }]);
  assert.deepEqual(codes(solutionPdf), ["image-needs-media"], "a solution PDF can never be the card picture");
});

test("a draft saves without a description, and Publish needs one, the same rule as every other picture", () => {
  const d = withCard(draft(), randomUUID(), "");
  assert.ok(authoredDraftSchema.safeParse(d).success, "a draft may be incomplete");
  assert.deepEqual(codes(publishableDraftSchema.safeParse(d)), ["image-needs-alt"]);
  d.content.cardImage!.alt = "   ";
  assert.deepEqual(codes(publishableDraftSchema.safeParse(d)), ["image-needs-alt"], "spaces are not a description");
  d.content.cardImage!.alt = "A cart on a hill";
  assert.ok(publishableDraftSchema.safeParse(d).success);
});

test("the picture for the card only never counts as the statement", () => {
  const d = withCard(draft(), randomUUID(), "A cart");
  d.content.context = [];
  d.content.sections[0].parts[0].blocks = [];
  assert.ok(codes(publishableDraftSchema.safeParse(d)).includes("missing-statement"));
});

test("it is collected and sealed as a statement image, and the normaliser keeps its reference in step", () => {
  const statement = randomUUID(), card = randomUUID();
  const d = withCard(draft(statement), card, "A cart");
  assert.deepEqual(d.content.attachments, [{ id: statement, purpose: "statement-image" }, { id: card, purpose: "statement-image" }]);
  assert.deepEqual(collectAuthorMedia(d.content, d.privateParts), [{ id: statement, purpose: "statement-image" }, { id: card, purpose: "statement-image" }]);
  // The same file as a statement picture and the card picture is one public reference.
  const same = withCard(draft(statement), statement, "A ramp");
  assert.deepEqual(same.content.attachments, [{ id: statement, purpose: "statement-image" }]);
  // Removing it takes its reference away, and leaves the statement picture.
  delete d.content.cardImage;
  normalizeStatementImages(d.content);
  assert.deepEqual(d.content.attachments, [{ id: statement, purpose: "statement-image" }]);
  // A solution image can never also be the card picture.
  const leak = withCard(draft(), card, "A cart");
  leak.privateParts[0].solution = [image(card)];
  assert.throws(() => collectAuthorMedia(leak.content, leak.privateParts));
});

test("the card shows the picture for the card only when set, and the first picture otherwise", () => {
  const statement = randomUUID(), card = randomUUID();
  const plain = draft(statement);
  assert.deepEqual(cardImageBlock(plain.content), firstImageBlock(plain.content), "an old document picks exactly what it always did");
  assert.equal(cardImageBlock(plain.content)?.mediaId, statement);
  assert.equal(cardImageBlock(draft().content), null);
  const set = withCard(draft(statement), card, "A cart");
  assert.deepEqual(cardImageBlock(set.content), { mediaId: card, alt: "A cart" });
  assert.equal(firstImageBlock(set.content)?.mediaId, statement, "the statement's own first picture is unchanged");
  for (const junk of [null, 5, "x", { cardImage: "x" }]) assert.equal(cardImageBlock(junk), null);
});

test("the public problem returns the picture for the card only, and the card metadata does not", () => {
  const card = randomUUID();
  const d = withCard(draft(randomUUID()), card, "A cart");
  assert.deepEqual(publicAuthoredContent(d.content).cardImage, { mediaId: card, alt: "A cart" });
  assert.equal("cardImage" in publicAuthoredMetadata(d.content), false);
  assert.equal("cardImage" in publicAuthoredContent(draft().content), false);
});

/** A client that answers replaceDraftMedia's lookup with the given files and records the rest. */
function client(files: { id: string; purpose?: string; state?: string; media_type: string; bytes: number }[]) {
  const writes: string[] = [];
  const c = {
    query: async (sql: string) => {
      if (sql.startsWith("SELECT")) return { rows: files.map((f) => ({ purpose: "statement-image", state: "ready", ...f })) };
      writes.push(sql.split(" ")[0]);
      return { rows: [] };
    },
  };
  return { c: c as unknown as PoolClient, writes };
}

test("the server checks the type and size of the picture for the card only again on every save and publish", async () => {
  const card = randomUUID();
  const d = withCard(draft(), card, "A cart");
  for (const [mediaType, bytes] of [["image/png", 10], ["image/jpeg", authorMediaMaxBytes], ["image/webp", 1]] as const) {
    const { c, writes } = client([{ id: card, media_type: mediaType, bytes }]);
    assert.deepEqual(await replaceDraftMedia(c, d.problemId, "owner", d.content, d.privateParts), [{ id: card, purpose: "statement-image" }], mediaType);
    assert.deepEqual(writes, ["DELETE", "INSERT"]);
  }
  for (const [mediaType, bytes] of [["image/gif", 10], ["image/svg+xml", 10], ["application/pdf", 10], ["image/png", authorMediaMaxBytes + 1], ["image/png", 0]] as const) {
    const { c, writes } = client([{ id: card, media_type: mediaType, bytes }]);
    await assert.rejects(replaceDraftMedia(c, d.problemId, "owner", d.content, d.privateParts), (e: Error) => e instanceof MediaReferenceError && e.message === cardImageRefusal, `${mediaType} ${bytes}`);
    assert.deepEqual(writes, [], "nothing is written");
  }
  // A file that is not ready, belongs elsewhere or has the wrong purpose is refused as before.
  const { c } = client([{ id: card, media_type: "image/png", bytes: 10, purpose: "solution-image" }]);
  await assert.rejects(replaceDraftMedia(c, d.problemId, "owner", d.content, d.privateParts), MediaReferenceError);
  assert.doesNotMatch(cardImageRefusal, /[\u2013\u2014;]/);
  assert.equal(cardImageRefusal, "Choose another card picture. PNG, JPEG or WebP, at most 3 MB.");
});
