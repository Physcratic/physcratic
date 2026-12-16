import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { db } from "./db";
import { contestAttempts, contestProblems, contestRatings, contests } from "./db/schema";
import { arenaEloAlphaEnabled, arenaStandings, calculateArenaElo, startingArenaElo } from "./arena-elo";
import { readArenaEloSnapshot } from "./contest-alpha-catalog";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const arenaEloLock = (transaction: Transaction) =>
  transaction.execute(sql`select pg_advisory_xact_lock(hashtext('physcratic-arena-elo-alpha'))`);

const endOfContest = sql<Date>`${contests.startsAt} + ${contests.durationMinutes} * interval '1 minute'`;

// The catalog prefix and frozen model together isolate alpha replays from historical contest events.
const alphaContest = () => sql`jsonb_array_length(${contests.problemIds}) > 0 and not exists (
  select 1 from jsonb_array_elements_text(${contests.problemIds}) as problem(id)
  where problem.id not like 'arena-rated-%'
    and (${process.env.NODE_ENV === "production"} or problem.id not like 'arena-alpha-%')
)`;

export async function getArenaEloForUser(database: typeof db, userId: string) {
  if (!arenaEloAlphaEnabled()) return { rating: null, change: null, ratedContests: 0 };
  const [entry] = await database.select({
    rating: contestRatings.rating, change: contestRatings.change,
    ratedContests: sql<number>`count(*) over ()::int`,
  }).from(contestRatings)
    .innerJoin(contests, eq(contests.id, contestRatings.contestId))
    .where(and(eq(contestRatings.userId, userId), eq(contests.rated, true), eq(contests.published, true), alphaContest()))
    .orderBy(desc(endOfContest), desc(contests.id)).limit(1);
  return entry ?? { rating: null, change: null, ratedContests: 0 };
}

async function arenaRoundScores(transaction: Transaction, id: string, start: Date, end: Date) {
  const snapshots = await transaction.select({ id: contestProblems.problemId, definition: contestProblems.definition })
    .from(contestProblems).where(eq(contestProblems.contestId, id));
  const rated = snapshots.map(({ id, definition }) => ({ id, settings: readArenaEloSnapshot(definition) }));
  if (!rated.length || rated.some((problem) => !problem.settings)) return null;
  const parts = await transaction.selectDistinct({
    userId: contestAttempts.userId, problemId: contestAttempts.problemId,
    partId: sql<string>`part->>'partId'`, status: sql<string>`part->>'status'`,
  }).from(contestAttempts)
    .innerJoin(contestProblems, and(
      eq(contestAttempts.contestId, contestProblems.contestId),
      eq(contestAttempts.problemId, contestProblems.problemId),
      eq(contestAttempts.version, contestProblems.version),
    ))
    .innerJoin(sql`jsonb_array_elements(${contestAttempts.results}) AS part`, sql`true`)
    .where(and(
      eq(contestAttempts.contestId, id),
      sql`${contestAttempts.createdAt} >= ${start.toISOString()}::timestamptz and ${contestAttempts.createdAt} < ${end.toISOString()}::timestamptz`,
      sql`part->>'status' in ('correct', 'incorrect')`,
    ));
  const players = new Map<string, Set<string>>();
  for (const part of parts) {
    const earned = players.get(part.userId) ?? new Set<string>();
    if (part.status === "correct") earned.add(`${part.problemId}:${part.partId}`);
    players.set(part.userId, earned);
  }
  return [...players].map(([userId, earned]) => {
    const problems = rated.map(({ id, settings }) => {
      const { difficulty, parts } = settings!;
      return {
        difficulty,
        marks: parts.reduce((mark, part) => mark + (earned.has(`${id}:${part.id}`) ? part.points : 0), 0),
        maxMarks: parts.reduce((mark, part) => mark + part.points, 0),
      };
    });
    return { userId, problems, marks: problems.reduce((mark, problem) => mark + problem.marks, 0) };
  });
}

export async function arenaRoundStandings(transaction: Transaction, id: string, start: Date, end: Date, userId: string) {
  const scores = await arenaRoundScores(transaction, id, start, end);
  if (!scores) return undefined;
  const standings = arenaStandings(scores);
  const own = standings.find((row) => row.userId === userId);
  const top = standings.slice(0, 20);
  if (own && !top.includes(own)) top.push(own);
  return { rank: own?.rank ?? null, participants: standings.length, places: top.map((row) => ({
    rank: row.rank, marks: row.marks, you: row.userId === userId,
  })) };
}

// Under the Elo lock, a missing event for any eligible participant indicates pending
// work, including a partially populated round. Absent players have no event to create.
export async function hasPendingArenaElo(transaction: Transaction, roundId?: string, cutoff?: string) {
  const rows = await transaction.select({ id: contests.id }).from(contestAttempts)
    .innerJoin(contests, eq(contests.id, contestAttempts.contestId))
    .innerJoin(contestProblems, and(eq(contestProblems.contestId, contestAttempts.contestId),
      eq(contestProblems.problemId, contestAttempts.problemId), eq(contestProblems.version, contestAttempts.version)))
    .where(and(roundId === undefined ? undefined : eq(contests.id, roundId),
      eq(contests.rated, true), eq(contests.published, true), alphaContest(),
      sql`${endOfContest} <= ${cutoff ? sql`${cutoff}::timestamptz` : sql`clock_timestamp()`}`,
      sql`${contestAttempts.createdAt} >= ${contests.startsAt} and ${contestAttempts.createdAt} < ${endOfContest}`,
      sql`jsonb_path_exists(${contestAttempts.results}, '$[*] ? (@.status == "correct" || @.status == "incorrect")')`,
      sql`not exists (select 1 from ${contestRatings} where ${contestRatings.contestId} = ${contests.id}
        and ${contestRatings.userId} = ${contestAttempts.userId})`)).limit(1);
  return rows.length > 0;
}

/** One operator-initiated pass. A second overlapping pass can be skipped safely. */
export async function reconcileEndedArenaElo(database: typeof db, options: { scheduled?: boolean } = {}) {
  if (!arenaEloAlphaEnabled()) throw new Error("Contest Elo alpha is disabled.");
  return database.transaction(async transaction => {
    const deadline = Date.now() + 20_000;
    if (options.scheduled) {
      await transaction.execute(sql`set local lock_timeout = '2s'`);
      await transaction.execute(sql`set local statement_timeout = '4s'`);
    }
    const lock = await transaction.execute<{ acquired: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext('physcratic-arena-elo-alpha')) as acquired`);
    if (!lock.rows[0]?.acquired) return "busy" as const;
    const clock = await transaction.execute<{ cutoff: string }>(sql`select clock_timestamp()::text as cutoff`);
    const cutoff = clock.rows[0].cutoff;
    if (!await hasPendingArenaElo(transaction, undefined, cutoff)) return "up-to-date" as const;
    await replayArenaElo(transaction, cutoff, options.scheduled ? deadline : undefined);
    if (await hasPendingArenaElo(transaction, undefined, cutoff)) throw new Error("Contest Elo reconciliation incomplete.");
    return "replayed" as const;
  });
}

export async function replayArenaElo(transaction: Transaction, cutoff?: string, deadline?: number) {
  const checkDeadline = () => {
    if (deadline !== undefined && Date.now() >= deadline) throw new Error("Scheduled replay exceeded its time budget.");
  };
  const query = transaction.select({
    id: contests.id, start: contests.startsAt, duration: contests.durationMinutes, rated: contests.rated,
  }).from(contests).where(and(eq(contests.published, true), alphaContest(), sql`${endOfContest} <= ${cutoff ? sql`${cutoff}::timestamptz` : sql`clock_timestamp()`}`))
    .orderBy(asc(endOfContest), asc(contests.id)).for("update");
  const rounds = await (deadline === undefined ? query : query.limit(101));
  if (deadline !== undefined && rounds.length > 100) throw new Error("Scheduled replay capacity exceeded.");
  const valid = [];
  for (const round of rounds) {
    checkDeadline();
    const end = new Date(round.start.getTime() + round.duration * 60_000);
    const scores = await arenaRoundScores(transaction, round.id, round.start, end);
    if (scores) valid.push({ ...round, end, scores });
  }

  const latest = new Map<string, number>();
  for (const round of valid) {
    checkDeadline();
    // Keep existing event identities and publication choices. Remove only events
    // that no longer belong in this round after the correction.
    const players = round.rated ? round.scores.map(score => score.userId) : [];
    await transaction.delete(contestRatings).where(and(eq(contestRatings.contestId, round.id),
      sql`${contestRatings.userId} <> all(${sql.param(players)}::text[])`));
    if (!round.rated) continue;
    const entries = round.scores.map(({ userId, problems }) => {
      const event = calculateArenaElo(latest.get(userId) ?? startingArenaElo, problems);
      latest.set(userId, event.rating);
      return { id: randomUUID(), userId, contestId: round.id, ...event, createdAt: round.end };
    });
    for (let index = 0; index < entries.length; index += 500) {
      checkDeadline();
      await transaction.insert(contestRatings).values(entries.slice(index, index + 500)).onConflictDoUpdate({
        target: [contestRatings.userId, contestRatings.contestId],
        set: { rating: sql`excluded.rating`, change: sql`excluded.change`, createdAt: round.end },
      });
    }
  }
}
