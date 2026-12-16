export const arenaEloModel = "arena-elo-v1";
export const startingArenaElo = 1200;
const contestK = 64;

export function arenaEloAlphaEnabled(env: Record<string, string | undefined> = process.env) {
  if (env.PHYSCRATIC_RATED_CONTESTS !== undefined) return env.PHYSCRATIC_RATED_CONTESTS === "1";
  return env.NODE_ENV !== "production" && (env.ARENA_ELO_ALPHA === "true" ||
    (env.ARENA_ELO_ALPHA === undefined && env.NODE_ENV === "development" && env.NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS === "1"));
}

export type ArenaEloProblem = {
  difficulty: number;
  parts: readonly { id: string; points: number }[];
};

export function calculateArenaElo(before: number, problems: readonly {
  difficulty: number; marks: number; maxMarks: number;
}[]) {
  if (problems.length === 0) throw new Error("Arena Elo requires a rated problem.");
  const adjustment = problems.reduce((sum, problem) => {
    const expected = 1 / (1 + 10 ** ((problem.difficulty - before) / 400));
    return sum + problem.marks / problem.maxMarks - expected;
  }, 0);
  const rating = Math.max(0, Math.min(4000, Math.round(before + contestK * adjustment / problems.length)));
  return { rating, change: rating - before };
}

export function arenaStandings(rows: readonly { userId: string; marks: number }[]) {
  const ordered = [...rows].sort((a, b) => b.marks - a.marks || a.userId.localeCompare(b.userId));
  let rank = 0;
  return ordered.map((row, index) => {
    if (index === 0 || row.marks < ordered[index - 1].marks) rank = index + 1;
    return { ...row, rank };
  });
}
