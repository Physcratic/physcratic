import { z } from "zod";
import type { AuthoredDocument, PrivatePart } from "./problem-authoring";
export const authorMediaPurpose = z.enum([
  "statement-image",
  "solution-image",
  "statement-pdf",
  "solution-pdf",
]);
export type AuthorMediaPurpose = z.infer<typeof authorMediaPurpose>;
export type AuthorMediaInfo = {
  id: string;
  problemId: string;
  purpose: AuthorMediaPurpose;
  mediaType: string;
  filename: string;
  bytes: number;
  inDraft?: boolean;
  inHistory?: boolean;
  /** ISO time of the upload. Only the owner's list carries it. */
  createdAt?: string;
};
export const authorMediaMaxBytes = 3 * 1024 * 1024;
/** The picture limits a Studio picture control shows. The limit is 3 x 1024 x 1024 bytes, said as 3 MB like every upload message. */
export const pictureLimitsText = "PNG, JPEG or WebP, at most 3 MB.";
/** Shown by Studio before upload and by the server for the same check. */
export const authorMediaSizeMessage = "That file is empty or over 3 MB. Choose another.";
export function authorMediaPath(
  problemId: string,
  mediaId: string,
  revisionId?: string,
) {
  return `/api/authored-problems/${encodeURIComponent(problemId)}/media/${encodeURIComponent(mediaId)}${revisionId ? `?revision=${encodeURIComponent(revisionId)}` : ""}`;
}
export function collectAuthorMedia(
  content: AuthoredDocument,
  privateParts: Pick<PrivatePart, "hints" | "solution">[],
) {
  const refs = new Map<string, AuthorMediaPurpose>();
  function add(id: string, purpose: AuthorMediaPurpose) {
    if (refs.has(id) && refs.get(id) !== purpose)
      throw new Error("A file cannot have multiple visibility purposes.");
    refs.set(id, purpose);
  }
  content.attachments.forEach((ref) => add(ref.id, ref.purpose));
  [
    ...content.context,
    ...content.sections.flatMap((s) => [
      ...s.blocks,
      ...s.parts.flatMap((p) => p.blocks),
    ]),
  ].forEach((b) => {
    if (b.kind === "image") add(b.mediaId, "statement-image");
  });
  // The card only picture is public like every statement image, and it is sealed with the revision the same way.
  if (content.cardImage) add(content.cardImage.mediaId, "statement-image");
  privateParts
    .flatMap((p) => [...p.hints, ...p.solution])
    .forEach((b) => {
      if (b.kind === "image") add(b.mediaId, "solution-image");
    });
  return [...refs].map(([id, purpose]) => ({ id, purpose }));
}
// Only statement images enter the public document's attachment index. Private
// image IDs remain exclusively in private hint/solution rows. The card only
// picture is a statement image too, so it keeps its reference here.
export function normalizeStatementImages(content: AuthoredDocument) {
  const ids = new Set(
    [
      ...content.context,
      ...content.sections.flatMap((s) => [
        ...s.blocks,
        ...s.parts.flatMap((p) => p.blocks),
      ]),
    ]
      .filter((b) => b.kind === "image")
      .map((b) => b.mediaId)
      .concat(content.cardImage ? [content.cardImage.mediaId] : []),
  );
  content.attachments = [
    ...content.attachments.filter((a) => a.purpose !== "statement-image"),
    ...[...ids].map((id) => ({ id, purpose: "statement-image" as const })),
  ];
}
