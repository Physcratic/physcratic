import type { ArenaCatalogEntry } from "@/lib/arena-schema";
import { ArenaReader, type ArenaReaderProps } from "./arena-reader";

/**
 * The Arena reader as the problem page renders it on the server. The page passes the catalogue entry, which holds the
 * hint text, so this keeps the hints out of the props sent to the browser and so out of the HTML. The reader gets only
 * the part letters, for a placeholder in each part's card, and loads the hint text with the problem when the page runs.
 */
export function ArenaProblemReader({ problem, ...props }: Omit<ArenaReaderProps, "problem" | "hintParts"> & { problem: ArenaCatalogEntry }) {
  const { hints, ...entry } = problem;
  const hintParts = Object.keys(hints ?? {}).filter((part) => hints![part].length > 0).sort();
  return <ArenaReader key={problem.id} {...props} problem={entry} hintParts={hintParts} />;
}
