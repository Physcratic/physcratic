import "server-only";
import { z } from "zod";
import { archiveVersion, publicArchiveMetadata } from "./archive-grading/catalog";
import { numeric, type ArchiveDefinition } from "./archive-grading/definitions";
import { arenaEloModel, type ArenaEloProblem } from "./arena-elo";

export type ArenaEloSnapshot = ArenaEloProblem & { model: typeof arenaEloModel };

const ratedProblems = [
  {
    id: "arena-alpha-field-cart", title: "Cart on a test track", difficulty: 900,
    statement: "A 2 kg cart starts from rest on a level frictionless track. A constant horizontal force of 6 N acts for 4 seconds. Find its final speed and the distance it travels in those 4 seconds.",
    parts: [numeric("speed", "Final speed", 12, "m/s"), numeric("distance", "Distance travelled", 24, "m")],
    marks: [1, 2],
  },
  {
    id: "arena-alpha-trolley-spring", title: "Trolley and spring", difficulty: 1200,
    statement: "A 2 kg trolley moving at 3 m/s crosses a rough horizontal strip 2 m long. The kinetic friction force on the strip is 2 N. After the strip, the track is smooth and the trolley compresses a spring of constant 40 N/m. Find the trolley's kinetic energy just after the strip and the maximum spring compression.",
    parts: [numeric("energy", "Kinetic energy after the strip", 5, "J"), numeric("compression", "Maximum compression", 0.5, "m")],
    marks: [2, 3],
  },
  {
    id: "arena-alpha-drop-rail", title: "Coupled trolleys", difficulty: 1500,
    statement: "A 1 kg trolley moving at 6 m/s on a level track strikes a stationary 2 kg trolley and couples to it. After the collision, the pair crosses a rough strip where the friction force is 3 N. Find their common speed immediately after the collision, the kinetic energy lost in the collision, and the minimum length of rough strip needed to stop the pair. Give each answer as a positive magnitude.",
    parts: [numeric("speed", "Common speed", 2, "m/s"), numeric("lost-energy", "Energy lost in the collision", 12, "J"), numeric("length", "Minimum stopping length", 2, "m")],
    marks: [1, 2, 3],
  },
];

// A trusted operator supplies this private registry. Keep live statements and keys off the client.
const partSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).max(40), label: z.string().trim().min(1).max(160),
  points: z.number().int().min(1).max(1000), target: z.number().finite().min(-1e50).max(1e50),
  unit: z.string().max(48), absTol: z.number().min(0).max(1e20), relTol: z.number().min(0).max(0.1),
});
const reviewedSchema = z.array(z.strictObject({
  id: z.string().regex(/^arena-rated-[a-z]+(?:-[a-z]+)*$/).max(100),
  title: z.string().trim().min(1).max(120), topic: z.string().trim().min(1).max(60),
  statement: z.string().trim().min(1).max(16000), difficulty: z.number().int().min(0).max(4000),
  reviewRef: z.string().trim().min(1).max(120), parts: z.array(partSchema).min(1).max(32),
})).max(50);
function availableProblems() {
  const raw = process.env.PHYSCRATIC_RATED_CATALOG_JSON;
  let reviewed: z.infer<typeof reviewedSchema> = [];
  if (raw !== undefined) {
    try {
      if (Buffer.byteLength(raw) > 65536) throw new Error();
      reviewed = reviewedSchema.parse(JSON.parse(raw));
      if (new Set(reviewed.map(p => p.id)).size !== reviewed.length ||
          reviewed.some(p => new Set(p.parts.map(part => part.id)).size !== p.parts.length)) throw new Error();
    } catch { throw new Error("The reviewed contest catalog is invalid."); }
  }
  return [
    ...(process.env.NODE_ENV === "production" ? [] : ratedProblems.map(p => ({ ...p, topic: "Mechanics" }))),
    ...reviewed.map(p => ({
      id: p.id, topic: p.topic, title: p.title, difficulty: p.difficulty, statement: p.statement,
      reviewRef: p.reviewRef,
      parts: p.parts.map(part => numeric(part.id, part.label, part.target, part.unit, { absTol: part.absTol, relTol: part.relTol })),
      marks: p.parts.map(part => part.points),
    })),
  ];
}

export function ratedIdsAllowed(ids: string[]) {
  return process.env.NODE_ENV !== "production" || !ids.some(id => id.startsWith("arena-alpha-"));
}

export function arenaAlphaProblemSnapshot(id: string) {
  const problem = availableProblems().find((item) => item.id === id);
  if (!problem) return null;
  const content = JSON.stringify({ title: problem.title, topic: problem.topic, statement: problem.statement });
  const elo: ArenaEloSnapshot = {
    model: arenaEloModel,
    difficulty: problem.difficulty,
    parts: problem.parts.map((part, index) => ({ id: part.id, points: problem.marks[index] })),
  };
  const definition: ArchiveDefinition & { elo: ArenaEloSnapshot } = {
    problemId: id, keyVersion: 1, content, parts: problem.parts, elo,
    ...("reviewRef" in problem ? { reviewRef: problem.reviewRef } : {}),
  };
  return {
    problemId: id, title: problem.title, topic: problem.topic, statement: problem.statement,
    metadata: publicArchiveMetadata(definition), version: archiveVersion(definition), definition,
  };
}

export function arenaAlphaProblemOptions() {
  return availableProblems().map((problem) => ({
    id: problem.id, title: problem.title, topic: problem.topic,
    points: problem.marks.reduce((sum, marks) => sum + marks, 0),
    rated: true as const,
  }));
}

export function isArenaAlphaProblemId(id: string) { return id.startsWith("arena-alpha-") || id.startsWith("arena-rated-"); }

export function readArenaEloSnapshot(definition: ArchiveDefinition | { elo: unknown }) {
  const snapshot = (definition as { elo?: ArenaEloSnapshot }).elo;
  return snapshot?.model === arenaEloModel && Number.isInteger(snapshot.difficulty) &&
    Array.isArray(snapshot.parts) && snapshot.parts.length > 0 &&
    snapshot.parts.every(({ id, points }) => typeof id === "string" && Number.isSafeInteger(points) && points > 0)
    ? snapshot : undefined;
}
