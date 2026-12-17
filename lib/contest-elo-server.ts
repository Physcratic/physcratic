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
    .innerJoin(contestProblems, sameSnapshot)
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

// An eligible submission without a rating identifies the first gap, even when
// another participant in the same round has already been scored.
const eligibleAttempt = sql`
  ${contestAttempts.createdAt} >= ${contests.startsAt} and ${contestAttempts.createdAt} < ${endOfContest}
  and jsonb_path_exists(${contestAttempts.results}, '$[*] ? (@.status == "correct" || @.status == "incorrect")')`;
const sameSnapshot = and(eq(contestProblems.contestId, contestAttempts.contestId),
  eq(contestProblems.problemId, contestAttempts.problemId), eq(contestProblems.version, contestAttempts.version));
const roundOrder = sql`(${endOfContest}, ${contests.id})`;
type Position = { end: string; id: string };
const position = ({ end, id }: Position) => sql`(${end}::timestamptz, ${id})`;
const activeRound = () => and(eq(contests.rated, true), eq(contests.published, true), alphaContest());

async function firstPending(transaction: Transaction, cutoff: string, roundId?: string) {
  const [first] = await transaction.select({ id: contests.id, end: sql<string>`(${endOfContest})::text` })
    .from(contestAttempts)
    .innerJoin(contests, eq(contests.id, contestAttempts.contestId))
    .innerJoin(contestProblems, sameSnapshot)
    .where(and(roundId === undefined ? undefined : eq(contests.id, roundId),
      activeRound(), sql`${endOfContest} <= ${cutoff}::timestamptz`, eligibleAttempt,
      sql`not exists (select 1 from ${contestRatings} where ${contestRatings.contestId} = ${contests.id}
        and ${contestRatings.userId} = ${contestAttempts.userId})`))
    .orderBy(asc(endOfContest), asc(contests.id)).limit(1);
  return first;
}

async function reconciliationCutoff(transaction: Transaction) {
  const clock = await transaction.execute<{ cutoff: string }>(sql`select clock_timestamp()::text as cutoff`);
  return clock.rows[0].cutoff;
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
    return replayArenaElo(transaction, { scheduled: options.scheduled, deadline: options.scheduled ? deadline : undefined });
  });
}

const pageSize = 25;

type ReplayOptions = {
  scheduled?: boolean;
  deadline?: number;
  requestedId?: string;
  excluded?: Position;
};

// Under the Elo lock, process a chronological page starting with the last
// published rating BEFORE the page for each participant. Equal end times use
// contest ID throughout the rating history, including across page boundaries.
async function scorePage(transaction: Transaction, rounds: (Position & { start: Date })[], checkDeadline: () => void) {
  const scored = [];
  const players = new Set<string>();
  for (const round of rounds) {
    checkDeadline();
    const scores = await arenaRoundScores(transaction, round.id, round.start, new Date(round.end));
    if (!scores) throw new Error("Contest Elo snapshot unavailable.");
    scored.push({ round, scores });
    for (const { userId } of scores) players.add(userId);
  }
  const previous = await transaction.selectDistinctOn([contestRatings.userId], {
    userId: contestRatings.userId, rating: contestRatings.rating,
  }).from(contestRatings)
    .innerJoin(contests, eq(contests.id, contestRatings.contestId))
    .where(and(activeRound(), sql`${roundOrder} < ${position(rounds[0])}`,
      sql`${contestRatings.userId} = any(${sql.param([...players])}::text[])`))
    .orderBy(asc(contestRatings.userId), desc(endOfContest), desc(contests.id));
  const latest = new Map(previous.map(row => [row.userId, row.rating]));
  const entries = scored.flatMap(({ round, scores }) => scores.map(({ userId, problems }) => {
    const event = calculateArenaElo(latest.get(userId) ?? startingArenaElo, problems);
    latest.set(userId, event.rating);
    return sql`(${randomUUID()}, ${userId}, ${round.id}, ${event.rating}, ${event.change}, ${round.end}::timestamptz)`;
  }));
  for (let index = 0; index < entries.length; index += 500) {
    checkDeadline();
    // List the six scoring columns explicitly. The scoring role cannot write
    // legacy handles, reassign events or delete history.
    await transaction.execute(sql`insert into ${contestRatings} (id, "userId", "contestId", rating, change, "createdAt")
      values ${sql.join(entries.slice(index, index + 500), sql`, `)}
      on conflict ("userId", "contestId") do update
      set rating = excluded.rating, change = excluded.change, "createdAt" = excluded."createdAt"
      where (${contestRatings.rating}, ${contestRatings.change}, ${contestRatings.createdAt})
        is distinct from (excluded.rating, excluded.change, excluded."createdAt")`);
  }
}

// The caller holds arenaEloLock. Excluded events remain as historical records.
// All reads and seed queries ignore them through contest.rated.
export async function replayArenaElo(transaction: Transaction, options: ReplayOptions) {
  const checkDeadline = () => {
    if (options.deadline !== undefined && Date.now() >= options.deadline)
      throw new Error("Contest Elo replay exceeded its time budget.");
  };
  const cutoff = await reconciliationCutoff(transaction);
  if (options.requestedId && !await firstPending(transaction, cutoff, options.requestedId)) return "up-to-date" as const;
  const first = options.excluded ?? await firstPending(transaction, cutoff);
  if (!first) return "up-to-date" as const;

  let cursor: Position | undefined;
  for (;;) {
    checkDeadline();
    const rows = await transaction.select({
      id: contests.id, start: contests.startsAt, end: sql<string>`(${endOfContest})::text`,
    }).from(contests).where(and(activeRound(), sql`${endOfContest} <= ${cutoff}::timestamptz`,
      cursor ? sql`${roundOrder} > ${position(cursor)}` : sql`${roundOrder} >= ${position(first)}`,
      sql`exists (select 1 from ${contestAttempts} join ${contestProblems} on ${sameSnapshot}
        where ${contestAttempts.contestId} = ${contests.id} and ${eligibleAttempt})`))
      .orderBy(asc(endOfContest), asc(contests.id)).limit(pageSize + 1).for("update");
    if (!rows.length) break;
    const page = rows.slice(0, pageSize);
    await scorePage(transaction, page, checkDeadline);
    if (rows.length <= pageSize) break;
    cursor = page[page.length - 1];
    if (options.scheduled) {
      // New backlog can resume on the next tick. A repaired gap with later
      // results must update the affected suffix in this same transaction.
      const [later] = await transaction.select({ id: contests.id }).from(contestRatings)
        .innerJoin(contests, eq(contests.id, contestRatings.contestId))
        .where(and(activeRound(), sql`${roundOrder} > ${position(cursor)}`)).limit(1);
      if (!later) return "more-pending" as const;
    }
  }
  checkDeadline();
  if (!options.excluded && await firstPending(transaction, cutoff))
    throw new Error("Contest Elo reconciliation incomplete.");
  return "replayed" as const;
}
