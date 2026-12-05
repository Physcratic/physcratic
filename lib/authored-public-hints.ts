import { z } from "zod";
import { publicHintsSchema, publicSolutionSchema, type PublicSolution } from "./authored-public-solution-contracts";
import { workedSolutionSchema } from "./authored-solution-contracts";
import { bareLabel } from "./part-colors";

/*
 * The browser side of the public solution read. The server still replies through the strict publicSolutionSchema.
 * A reply from an older deploy or cache has no hints field, and a hints field that does not parse must never hide
 * the worked solution, so hints are checked on their own and dropped to an empty list when anything is wrong.
 */
const tolerantPart = z.strictObject({ partId: z.uuid(), label: z.string().max(80), hints: z.unknown().optional(), solution: workedSolutionSchema });
const tolerantSolution = publicSolutionSchema.extend({ parts: z.array(tolerantPart).max(1500) });

type Block = PublicSolution["parts"][number]["solution"][number];

/** Parses a public solution reply. Throws only when the worked solution itself is wrong. Bad or missing hints become []. */
export function parsePublicSolution(raw: unknown): PublicSolution {
  const data = tolerantSolution.parse(raw);
  const images = new Set(data.media.filter(m => m.purpose === "solution-image").map(m => m.id));
  return {
    ...data,
    parts: data.parts.map(({ hints: rawHints, ...part }) => {
      const hints = publicHintsSchema.safeParse(rawHints);
      // A hint picture must be one the reply serves, or the whole part's hints are left out.
      const usable = hints.success && hints.data.every(b => b.kind !== "image" || images.has(b.mediaId));
      return { ...part, hints: usable ? hints.data : [] };
    }),
  };
}

/** True when a block would show something: an image, an equation or non-blank text. */
export function blockHasContent(block: Block) {
  return block.kind === "image" || (block.kind === "math" ? block.latex.trim() !== "" : block.spans.some(s => (s.kind === "text" ? s.text : s.latex).trim() !== ""));
}

export type PartHints = { partId: string; label: string; hints: Block[][] };

/**
 * Studio keeps a part's hints as one list of blocks. Each text block starts a new hint, and the display equations and
 * pictures after it belong to that hint, so an equation is never revealed apart from the sentence that leads into it.
 */
export function groupHints(blocks: readonly Block[]): Block[][] {
  const groups: Block[][] = [];
  for (const block of blocks.filter(blockHasContent)) {
    if (block.kind === "text" || !groups.length) groups.push([block]);
    else groups[groups.length - 1].push(block);
  }
  return groups;
}

/** The parts that have at least one hint with content, in stored order, with the label as students read it. */
export function partsWithHints(solution: PublicSolution): PartHints[] {
  return solution.parts.flatMap((part, i) => {
    const hints = groupHints(part.hints ?? []);
    return hints.length ? [{ partId: part.partId, label: bareLabel(part.label) || String(i + 1), hints }] : [];
  });
}
