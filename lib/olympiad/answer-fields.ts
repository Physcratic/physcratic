import "server-only";
import type { ArchiveDefinition } from "../archive-grading/definitions";
import type { ArchiveMetadata } from "../archive-grading-contracts";
import { publicArchiveMetadata } from "../archive-grading/catalog";

/**
 * The public files the build writes for olympiad keys: one grading metadata file per keyed problem, native or key
 * only, and the client-safe list of ids that show answer boxes. Every keyed id must be a known archive problem.
 */
export function olympiadAnswerFiles(definitions: ArchiveDefinition[], knownIds: Iterable<string>): { ids: string[]; grading: { path: string; metadata: ArchiveMetadata }[] } {
  const known = new Set(knownIds);
  for (const definition of definitions) if (!known.has(definition.problemId)) throw Error("Unknown archive identity: " + definition.problemId);
  return {
    ids: definitions.map(d => d.problemId).sort((a, b) => a.localeCompare(b, "en")),
    grading: definitions.map(definition => ({ path: "/corpus/grading/" + definition.problemId + ".json", metadata: publicArchiveMetadata(definition) })),
  };
}
