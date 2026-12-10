"use client";
import { MathPreview, MathTextBlock } from "@/components/authoring/editor-fields";
import type { AuthoredDocument } from "@/lib/problem-authoring";
import { StatementBlocks } from "./public-content";

/*
 * Community blocks as a reader sees them: the statement, each part, the hints and the worked solution all use this, so they
 * agree, and the Studio preview uses the same text rule (MathTextBlock). An equation alone on its line is centred like a display
 * equation on an Arena problem. Pictures go through StatementBlocks, which keeps their loading, failure and media URL rules.
 * public-content.tsx is pinned by the owner's public solutions release package, so it stays as it is.
 */
export function AuthoredBlocks({
  blocks,
  problemId,
  revisionId,
  mediaUrls,
}: {
  mediaUrls?: Readonly<Record<string, string>>;
  blocks: AuthoredDocument["context"];
  problemId: string;
  revisionId: string;
}) {
  return (
    <div className="min-w-0 space-y-5">
      {blocks.map((block) =>
        block.kind === "text" ? (
          <MathTextBlock key={block.id} spans={block.spans} className="whitespace-pre-wrap break-words leading-8" keyboardScrollable />
        ) : block.kind === "math" ? (
          <MathPreview key={block.id} latex={block.latex} keyboardScrollable />
        ) : (
          <StatementBlocks
            key={`${revisionId}:${block.mediaId}:${block.id}`}
            blocks={[block]}
            problemId={problemId}
            revisionId={revisionId}
            mediaUrls={mediaUrls}
          />
        ),
      )}
    </div>
  );
}
