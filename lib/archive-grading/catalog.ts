import "server-only";
import { olympiadDefinitions } from "../olympiad/keys";
import { createHash } from "node:crypto";
import { archiveMetadataSchema, type ArchiveMetadata } from "../archive-grading-contracts";
import { problems } from "../physics";
import { arenaSeeds } from "../arena/sources";
import { arenaKeys } from "./sources";
import { numeric, type ArchiveDefinition } from "./definitions";

export const archiveDefinitions: ArchiveDefinition[] = [
  ...arenaSeeds.map((seed) => {
    const parts = arenaKeys[seed.id];
    if (!parts?.length) throw new Error(`Missing Arena grading disposition: ${seed.id}`);
    return { problemId: seed.id, keyVersion: 1, content: JSON.stringify(seed), parts: parts.map((part) => ({ ...part, sourceReference: `${seed.solutionFile ?? seed.statementFile?.replace("_Problem.pdf", "_Solution.pdf") ?? `Physcratic worked solution, ${seed.id}`} § ${part.sourcePart}` })) };
  }),
  ...problems.map((problem) => ({ problemId: problem.id, keyVersion: 1, content: JSON.stringify(problem), parts: [
    { ...numeric("answer", "Final answer", problem.answer, problem.unit, { sourcePart: "Answer", help: "Answers within 1% are accepted." }), sourceReference: `lib/physics.ts: ${problem.id}, worked solution` },
  ] })),
];
const byId = new Map([...archiveDefinitions, ...olympiadDefinitions].map((definition) => [definition.problemId, definition]));
export function getArchiveDefinition(problemId: string) { return byId.get(problemId); }
export function archiveVersion(definition: ArchiveDefinition): string {
  return createHash("sha256").update(JSON.stringify({ engine: "sampled-v1", ...definition })).digest("hex");
}
export function publicArchiveMetadata(definition: ArchiveDefinition): ArchiveMetadata {
  return archiveMetadataSchema.parse({ problemId: definition.problemId, version: archiveVersion(definition), parts: definition.parts.map((part) => ({
    id: part.id, sourcePart: part.sourcePart, label: part.label, kind: part.kind,
    unit: part.unit, symbols: part.symbols.map((symbol) => symbol.latex), help: part.help,
    symbolConditions: part.symbols
      .filter((symbol) => symbol.assumptions.length > 0 || symbol.min !== undefined || symbol.max !== undefined)
      .map((symbol) => ({ symbol: symbol.latex, assumptions: symbol.assumptions, ...(symbol.min !== undefined ? { min: symbol.min } : {}), ...(symbol.max !== undefined ? { max: symbol.max } : {}) })),
  })), ...(definition.referenceNotation !== undefined ? { referenceNotation: definition.referenceNotation } : {}) });
}
