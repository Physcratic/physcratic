import "server-only";
import type { Pool } from "pg";
import { z } from "zod";
import type { PracticeCheckCatalogEntry } from "./practice-check-catalog";
import { practiceCheckCatalog } from "./practice-check-catalog";
import { awardPoints, changeGoal, goalOn, knownTimeZone, mayChangeZone, practiceStreak, practiceWeek, addDays } from "./practice-points";
import {
  practiceBadgesSchema, practiceKeySchema, practiceNoteSchema, practicePointWritesPerMinute, practiceProblemSchema, practiceSettingSchema, practiceSummarySchema,
  type PracticeBadges, type PracticeProblem, type PracticeSummary,
} from "./practice-points-contracts";
import { arenaProblem, authoredProblem, awardTerms, partRecords, practiceClock } from "./practice-points-store";
import { earnedPracticeBadges, practiceBadgeStates, practiceTopicIds } from "./practice-badges";
import { readPracticeBadgeFacts } from "./practice-badges-store";
import { readRequestBytes, RequestBodyTimeoutError } from "./submission-request";
import type { ProblemKey } from "./unified-arena";

type Dependencies = {
  pool: Pool;
  user: (request: Request) => Promise<{ id: string; emailVerified?: boolean } | null | undefined>;
  origin: (request: Request) => boolean;
  catalog?: () => PracticeCheckCatalogEntry[];
};

class PointsError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function practicePointsReply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: {
    "Cache-Control": "private, no-store", "Vary": "Cookie, X-Practice-Account", "X-Content-Type-Options": "nosniff",
  } });
}

const problemQuery = z.strictObject({ key: practiceKeySchema });
const badgesQuery = z.strictObject({ view: z.literal("badges") });

async function readBadges(pool: Pool, userId: string): Promise<PracticeBadges> {
  const facts = await readPracticeBadgeFacts(pool, userId);
  return practiceBadgesSchema.parse({ badges: practiceBadgeStates(facts), topics: practiceTopicIds.map(id => ({ id, solved: facts.topics[id] })) });
}

async function readSummary(pool: Pool, userId: string): Promise<PracticeSummary> {
  const clock = await practiceClock(pool, userId);
  const [{ rows: [{ total }] }, { rows: days }] = await Promise.all([
    pool.query<{ total: number }>("SELECT coalesce(sum(points),0)::int AS total FROM practice_point_award WHERE user_id=$1", [userId]),
    pool.query<{ day: string; points: number; partsSolved: number; goal: number }>(
      `SELECT local_day::text AS day,points,parts_solved AS "partsSolved",daily_goal AS goal FROM practice_point_day WHERE user_id=$1 ORDER BY local_day`, [userId]),
  ]);
  const { today, settings, timeZone, now } = clock;
  const streak = practiceStreak(days.filter(day => day.partsSolved > 0).map(day => day.day), today);
  const saved = days.find(day => day.day === today);
  const goal = saved?.goal ?? goalOn(settings, today), next = goalOn(settings, addDays(today, 1));
  return practiceSummarySchema.parse({
    total, streak: streak.count, freezeUsed: streak.freezeUsed,
    today: { day: today, points: saved?.points ?? 0, goal },
    nextGoal: next === goal ? null : next,
    week: practiceWeek(days, today), timeZone, zoneMayChange: mayChangeZone(settings?.zoneChangedAt ?? null, now),
  });
}

export function createPracticePointsApi(deps: Dependencies) {
  const catalog = deps.catalog ?? practiceCheckCatalog;
  const findProblem = async (key: ProblemKey) => {
    const problem = key.startsWith("arena:") ? arenaProblem(key.slice(6), catalog) : await authoredProblem(deps.pool, key.slice(9));
    if (!problem) throw new PointsError(404, "This problem is not available.");
    return problem;
  };

  async function readProblem(userId: string, key: ProblemKey): Promise<PracticeProblem> {
    const [problem, clock, { rows: [award] }, facts] = await Promise.all([
      findProblem(key), practiceClock(deps.pool, userId),
      deps.pool.query<{ points: number; hintsOpened: number; solutionOpened: boolean; authorLimited: boolean }>(
        `SELECT points,hints_opened AS "hintsOpened",solution_opened AS "solutionOpened",author_limited AS "authorLimited"
         FROM practice_point_award WHERE user_id=$1 AND problem_key=$2`, [userId, key]),
      readPracticeBadgeFacts(deps.pool, userId),
    ]);
    let available: number | null = null;
    if (!award && problem.required.length > 0 && problem.owner !== userId) {
      const [parts, terms] = await Promise.all([partRecords(deps.pool, userId, problem), awardTerms(deps.pool, userId, problem)]);
      // Solved before points started. Such a solve earns nothing.
      if (parts.some(part => part.solvedBy === null)) available = awardPoints({ ...terms, parts });
    }
    return practiceProblemSchema.parse({
      key, award: award ?? null, available, timeZone: clock.timeZone, zoneMayChange: mayChangeZone(clock.settings?.zoneChangedAt ?? null, clock.now),
      badges: earnedPracticeBadges(facts),
    });
  }

  /** Charged on its own, so refused and failed writes still count. Missing accounts write nothing. */
  async function charge(userId: string) {
    const { rows: [bucket] } = await deps.pool.query<{ requests: number }>(
      `INSERT INTO practice_point_rate(user_id,window_start,requests)
        SELECT u.id,date_trunc('minute',statement_timestamp()),1 FROM "user" u WHERE u.id=$1
        ON CONFLICT(user_id) DO UPDATE SET window_start=greatest(practice_point_rate.window_start,EXCLUDED.window_start),
          requests=CASE WHEN practice_point_rate.window_start>=EXCLUDED.window_start THEN least(practice_point_rate.requests+1,61) ELSE 1 END
        RETURNING requests`, [userId]);
    if (!bucket) throw new PointsError(401, "Sign in again to continue.");
    if (bucket.requests > practicePointWritesPerMinute) throw new PointsError(429, "Too many requests in a minute. Wait a moment and try again.");
  }

  /** A private note that help was opened. Parts already solved keep their score, so their notes are dropped. */
  async function saveNote(userId: string, note: z.output<typeof practiceNoteSchema>) {
    const problem = await findProblem(note.key);
    if (problem.owner === userId) return false;
    const { rows: [award] } = await deps.pool.query("SELECT 1 FROM practice_point_award WHERE user_id=$1 AND problem_key=$2", [userId, note.key]);
    if (award) return false;
    const open = (await partRecords(deps.pool, userId, problem)).filter(part => part.solvedBy === null).map(part => part.part);
    // An Arena hint belongs to a letter. It counts for every open part under that letter.
    const letter = new Map(problem.source === "arena" ? catalog().find(item => item.metadata.problemId === problem.problemId)!.metadata.parts
      .map(part => [part.id, part.sourcePart.split(".")[0]]) : []);
    const scopes = note.part === undefined ? (open.length ? ["*"] : [])
      : open.filter(part => part === note.part || (note.opened === "hint" && letter.get(part) === note.part));
    if (scopes.length === 0) return false;
    if (note.opened === "hint") {
      await deps.pool.query(
        `INSERT INTO practice_point_assist(user_id,problem_key,scope,hints_opened) SELECT $1,$2,scope,$4 FROM unnest($3::text[]) AS scope
         ON CONFLICT(user_id,problem_key,scope) DO UPDATE SET hints_opened=greatest(practice_point_assist.hints_opened,EXCLUDED.hints_opened)`,
        [userId, note.key, scopes, note.count]);
    } else {
      await deps.pool.query(
        `INSERT INTO practice_point_assist(user_id,problem_key,scope,solution_opened_at) SELECT $1,$2,scope,clock_timestamp() FROM unnest($3::text[]) AS scope
         ON CONFLICT(user_id,problem_key,scope) DO UPDATE SET solution_opened_at=coalesce(practice_point_assist.solution_opened_at,EXCLUDED.solution_opened_at)`,
        [userId, note.key, scopes]);
    }
    return true;
  }

  async function saveSetting(userId: string, setting: z.output<typeof practiceSettingSchema>) {
    const client = await deps.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s'");
      await client.query("INSERT INTO practice_point_settings(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING", [userId]);
      await client.query("SELECT 1 FROM practice_point_settings WHERE user_id=$1 FOR UPDATE", [userId]);
      const { settings, today, now } = await practiceClock(client, userId);
      if ("dailyGoal" in setting) {
        const next = changeGoal(settings, setting.dailyGoal, today);
        await client.query("UPDATE practice_point_settings SET daily_goal=$2,previous_goal=$3,goal_from=$4 WHERE user_id=$1",
          [userId, next.dailyGoal, next.previousGoal, next.goalFrom]);
      } else {
        const zone = knownTimeZone(setting.timeZone);
        if (!zone) throw new PointsError(400, "This time zone is not supported.");
        if (zone !== settings!.timeZone || settings!.zoneChangedAt === null) {
          if (!mayChangeZone(settings!.zoneChangedAt, now)) throw new PointsError(409, "The time zone can change once every seven days.");
          await client.query("UPDATE practice_point_settings SET time_zone=$2,zone_changed_at=clock_timestamp() WHERE user_id=$1", [userId, zone]);
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  return async (request: Request): Promise<Response> => {
    try {
      if (!["GET", "POST", "PUT"].includes(request.method)) throw new PointsError(405, "Method not allowed.");
      const user = await deps.user(request);
      if (!user) throw new PointsError(401, "Sign in to see your practice points.");
      if (request.headers.get("x-practice-account") !== user.id) throw new PointsError(409, "Your account changed. Reload the page to continue.");
      const url = new URL(request.url);
      if (request.url.length > 4096 || [...url.searchParams.keys()].some(key => url.searchParams.getAll(key).length !== 1)) throw new PointsError(400, "Reload the page and try again.");
      if (request.method === "GET") {
        if (!url.search) return practicePointsReply(await readSummary(deps.pool, user.id));
        if (url.searchParams.has("view")) { badgesQuery.parse(Object.fromEntries(url.searchParams)); return practicePointsReply(await readBadges(deps.pool, user.id)); }
        return practicePointsReply(await readProblem(user.id, problemQuery.parse(Object.fromEntries(url.searchParams)).key));
      }
      if (user.emailVerified !== true) throw new PointsError(403, "Verify your email first.");
      if (!deps.origin(request) || url.search) throw new PointsError(403, "Reload the page and try again.");
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new PointsError(415, "Reload the page and try again.");
      await charge(user.id);
      const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readRequestBytes(request, 2048, 5000)));
      if (request.method === "POST") return practicePointsReply({ recorded: await saveNote(user.id, practiceNoteSchema.parse(body)) });
      await saveSetting(user.id, practiceSettingSchema.parse(body));
      return practicePointsReply(await readSummary(deps.pool, user.id));
    } catch (error) {
      if (error instanceof PointsError) {
        const response = practicePointsReply({ error: error.message }, error.status);
        if (error.status === 429) response.headers.set("Retry-After", "60");
        return response;
      }
      // The account was erased while this request was running.
      if ((error as { code?: unknown })?.code === "23503") return practicePointsReply({ error: "Sign in again to continue." }, 401);
      if (error instanceof RangeError) return practicePointsReply({ error: "Reload the page and try again." }, 413);
      if (error instanceof RequestBodyTimeoutError) return practicePointsReply({ error: "That took too long to send." }, 408);
      if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError) return practicePointsReply({ error: "Reload the page and try again." }, 400);
      return practicePointsReply({ error: "Practice points are temporarily unavailable." }, 503);
    }
  };
}
