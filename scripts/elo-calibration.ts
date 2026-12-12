/** Offline experiment only. This module must not supply player ratings to the app. */
import { calculateArenaElo, startingArenaElo } from "../lib/arena-elo";

type Score = { difficulty: number; marks: number; maxMarks: number };
export type Rubric = "independent" | "scaled";
export type Model = "current" | "weighted";
export const expected = (rating: number, difficulty: number) => 1 / (1 + 10 ** ((difficulty - rating) / 400));

export function update(model: Model, rating: number, scores: readonly Score[] | null) {
  if (scores === null) return rating; // Registered but made no graded submission.
  if (model === "current") return calculateArenaElo(rating, scores).rating;
  const total = scores.reduce((sum, p) => sum + p.maxMarks, 0);
  if (!total) throw new Error("Rated problems need marks");
  const earned = scores.reduce((sum, p) => sum + p.marks, 0);
  const predicted = scores.reduce((sum, p) => sum + p.maxMarks * expected(rating, p.difficulty), 0);
  return Math.max(0, Math.min(4000, Math.round(rating + 64 * (earned - predicted) / total)));
}

function rng(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;
export const seeds = [421, 867, 1327, 2467, 3779, 5167, 6337, 8521];
export function season(seed: number, rubric: Rubric) {
  const random = rng(seed);
  const players = Array.from({ length: 72 }, (_, i) => ({
    skill: i === 0 ? 2350 : 800 + random() * 1300,
    enters: i < 54 ? 0 : 65, improves: i % 6 === 1,
    rounds: 0, current: startingArenaElo, weighted: startingArenaElo,
  }));
  const metrics = () => ({ squared: [] as number[], totalSquared: [] as number[], drift: [] as number[],
    bands: [[], [], []] as number[][], error1: [] as number[], error10: [] as number[],
    smallMoves: [] as number[], peak: 0 });
  const stats = { current: metrics(), weighted: metrics() };
  let noShows = 0, solo = 0;
  for (let round = 0; round < 100; round++) {
    const pool = players.filter(player => player.enters <= round);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const size = [1, 6, 24, 48][round % 4];
    const problems = [2, 6, 12].map(maxMarks => {
      const difficulty = [900, 1300, 1800][Math.floor(random() * 3)];
      return { maxMarks, difficulty, trueDifficulty: difficulty + (random() - 0.5) * 160 };
    });
    const participants = pool.slice(0, size).filter(() => random() >= 0.12);
    noShows += size - participants.length;
    if (participants.length === 1) solo++;
    for (const player of participants) {
      const skill = player.skill + (player.improves ? 2 * (round - player.enters) : 0);
      const scores = problems.map(p => {
        const parts = rubric === "scaled" ? 2 : p.maxMarks;
        let correct = 0;
        for (let k = 0; k < parts; k++) if (random() < expected(skill, p.trueDifficulty)) correct++;
        return { ...p, marks: correct * p.maxMarks / parts };
      });
      player.rounds++;
      for (const model of ["current", "weighted"] as const) {
        const before = player[model], after = update(model, before, scores), m = stats[model];
        if (round >= 70) {
          // Score the prediction before applying any current-round evidence.
          let predicted = 0, earned = 0;
          for (const p of scores) {
            const prediction = expected(before, p.difficulty);
            const error = prediction - p.marks / p.maxMarks;
            m.squared.push(error ** 2);
            m.bands[[900, 1300, 1800].indexOf(p.difficulty)].push(error);
            predicted += prediction * p.maxMarks;
            earned += p.marks;
          }
          m.totalSquared.push(((predicted - earned) / 20) ** 2);
          if (participants.length <= 6) m.smallMoves.push(Math.abs(after - before));
          if (!player.improves) m.drift.push(after - before);
        }
        if (player.enters && player.rounds === 1) m.error1.push(Math.abs(after - skill));
        if (player.enters && player.rounds === 10) m.error10.push(Math.abs(after - skill));
        player[model] = after;
        m.peak = Math.max(m.peak, after);
      }
    }
  }
  const summarize = (m: ReturnType<typeof metrics>) => ({
    problemRMSE: Math.sqrt(mean(m.squared)), contestRMSE: Math.sqrt(mean(m.totalSquared)),
    bandBias: m.bands.map(mean), drift: mean(m.drift), smallMove: mean(m.smallMoves),
    newcomer1: mean(m.error1), newcomer10: mean(m.error10), peak: m.peak,
  });
  return { rubric, seed, noShows, solo, heldOutPlayerRounds: stats.current.totalSquared.length,
    current: summarize(stats.current), weighted: summarize(stats.weighted) };
}
