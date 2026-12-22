import "server-only";
import type { Pool, PoolClient } from "pg";
import { authoredRatingSql } from "./authored-library-api";
import type { PracticeCheckCatalogEntry } from "./practice-check-catalog";
import { practiceCheckCatalog } from "./practice-check-catalog";
import {
  authorDailyAwards, awardPoints, communityRating, goalOn, localDay, studentLevel, type GoalSettings, type PracticeGoal,
} from "./practice-points";
import { getEstimatedProblemElo } from "./problem-archive";
import type { ProblemKey } from "./unified-arena";

type Queryable = Pick<PoolClient | Pool, "query">;

/** One problem on its current version, as far as points need it. */
export type ScoredProblem = {
  key: ProblemKey;
  source: "arena" | "authored";
  problemId: string;
  version: string;
  /** Automatically checked parts. Self-review and manual parts are left out. */
  required: string[];
  rating: number;
  owner: string | null;
};

export function arenaProblem(problemId: string, catalog: () => PracticeCheckCatalogEntry[] = practiceCheckCatalog): ScoredProblem | null {
  const entry = catalog().find(item => item.kind === "arena" && item.metadata.problemId === problemId);
  if (!entry) return null;
  return {
    key: `arena:${problemId}`, source: "arena", problemId, version: entry.metadata.version,
    required: entry.metadata.parts.filter(part => part.kind !== "self-review").map(part => part.id),
    rating: getEstimatedProblemElo(problemId), owner: null,
  };
}

export async function authoredProblem(db: Queryable, problemId: string): Promise<ScoredProblem | null> {
  const { rows: [row] } = await db.query<{ version: string; owner: string; rating: number | null; required: string[] }>(
    `SELECT r.id AS version,p.owner_id AS owner,${authoredRatingSql} AS rating,
       ARRAY(SELECT rp.part_id::text FROM authored_revision_part rp WHERE rp.revision_id=r.id AND rp.answer_mode<>'manual' ORDER BY rp.part_id) AS required
     FROM authored_problem p JOIN authored_revision r ON r.problem_id=p.id AND r.id=p.published_revision_id
     WHERE p.id=$1::uuid AND p.state='published'`, [problemId]);
  return row ? {
    key: `authored:${problemId}`, source: "authored", problemId, version: row.version, required: row.required,
    rating: communityRating(row.rating), owner: row.owner,
  } : null;
}

export type PartRecord = { part: string; solvedBy: string | null; wrongAnswers: number; hintsOpened: number; solutionOpened: boolean };

const checked = {
  arena: `SELECT a.id::text AS id,a.created_at,r->>'partId' AS part,r->>'status' AS status,
      (SELECT regexp_replace(x->>'latex','\\s','','g') FROM jsonb_array_elements(a.answers) x WHERE x->>'partId'=r->>'partId' LIMIT 1) AS answer
    FROM practice_check_attempt a CROSS JOIN LATERAL jsonb_array_elements(a.results) r
    WHERE a.user_id=$1 AND a.kind='arena' AND a.problem_id=$2 AND a.version=$3 AND r->>'partId'=ANY($4::text[])`,
  authored: `SELECT a.id::text AS id,a.created_at,a.part_id::text AS part,a.status,a.answer::text AS answer
    FROM authored_attempt a WHERE a.user_id=$1 AND a.problem_id=$2::uuid AND a.revision_id=$3::uuid AND a.part_id=ANY($4::uuid[])`,
};

/** What the saved answers and private notes say about each required part, counted up to its first correct answer. */
export async function partRecords(db: Queryable, userId: string, problem: ScoredProblem): Promise<PartRecord[]> {
  const { rows } = await db.query<{ part: string; solved_by: string | null; wrong: number; hints: number; solution_opened: boolean }>(
    `WITH checked AS MATERIALIZED (${checked[problem.source]}), solved AS (
       SELECT DISTINCT ON (part) part,id,created_at FROM checked WHERE status='correct' ORDER BY part,created_at,id
     )
     SELECT p.part,s.id AS solved_by,
       (SELECT count(DISTINCT c.answer)::int FROM checked c WHERE c.part=p.part AND c.status='incorrect'
         AND (s.id IS NULL OR c.created_at<s.created_at)) AS wrong,
       coalesce((SELECT a.hints_opened FROM practice_point_assist a WHERE a.user_id=$1 AND a.problem_key=$5 AND a.scope=p.part),0) AS hints,
       EXISTS(SELECT 1 FROM practice_point_assist a WHERE a.user_id=$1 AND a.problem_key=$5 AND a.scope IN ('*',p.part)
         AND a.solution_opened_at IS NOT NULL AND (s.id IS NULL OR a.solution_opened_at<=s.created_at)) AS solution_opened
     FROM unnest($4::text[]) WITH ORDINALITY AS p(part,position) LEFT JOIN solved s ON s.part=p.part ORDER BY p.position`,
    [userId, problem.problemId, problem.version, problem.required, problem.key]);
  return rows.map(row => ({
    part: row.part, solvedBy: row.solved_by, wrongAnswers: row.wrong, hintsOpened: row.hints, solutionOpened: row.solution_opened,
  }));
}

export type StoredSettings = GoalSettings & { timeZone: string; zoneChangedAt: Date | null };

/** Server clock and saved settings from one read. */
export async function practiceClock(db: Queryable, userId: string) {
  const { rows: [row] } = await db.query<{
    now: Date; time_zone: string | null; zone_changed_at: Date | null; daily_goal: PracticeGoal; previous_goal: PracticeGoal; goal_from: string | null;
  }>(`SELECT clock_timestamp() AS now,s.time_zone,s.zone_changed_at,s.daily_goal,s.previous_goal,s.goal_from::text AS goal_from
      FROM (SELECT 1) seed LEFT JOIN practice_point_settings s ON s.user_id=$1`, [userId]);
  const settings: StoredSettings | null = row.time_zone === null ? null : {
    timeZone: row.time_zone, zoneChangedAt: row.zone_changed_at, dailyGoal: row.daily_goal, previousGoal: row.previous_goal, goalFrom: row.goal_from,
  };
  const timeZone = settings?.timeZone ?? "UTC";
  return { now: row.now, settings, timeZone, today: localDay(row.now, timeZone) };
}

/** What the problem pays this student before part scores: the level now, and the limit for many problems by one author. */
export async function awardTerms(db: Queryable, userId: string, problem: ScoredProblem) {
  const { rows } = await db.query<{ rating: number }>(
    "SELECT problem_rating AS rating FROM practice_point_award WHERE user_id=$1 AND points>0 ORDER BY problem_rating DESC LIMIT 5", [userId]);
  let authorLimited = false;
  if (problem.owner !== null) {
    const { rows: [recent] } = await db.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM practice_point_award a
         JOIN authored_problem p ON p.id=CASE WHEN a.problem_key LIKE 'authored:%' THEN substring(a.problem_key FROM 10)::uuid END
       WHERE a.user_id=$1 AND a.awarded_at>clock_timestamp()-interval '24 hours' AND p.owner_id=$2`, [userId, problem.owner]);
    authorLimited = recent.total >= authorDailyAwards;
  }
  return { rating: problem.rating, level: studentLevel(rows.map(row => row.rating)), authorLimited };
}

async function record(client: PoolClient, userId: string, attemptId: string, problem: ScoredProblem) {
  if (problem.required.length === 0 || problem.owner === userId) return;
  const { rows: [earlier] } = await client.query("SELECT 1 FROM practice_point_award WHERE user_id=$1 AND problem_key=$2", [userId, problem.key]);
  if (earlier) return;
  const parts = await partRecords(client, userId, problem);
  // Only a save that solves something new counts, so sending old answers again changes nothing.
  const solvedNow = parts.filter(part => part.solvedBy === attemptId);
  if (solvedNow.length === 0) return;
  const { settings, today } = await practiceClock(client, userId);
  let points = 0;
  if (parts.every(part => part.solvedBy !== null)) {
    const terms = await awardTerms(client, userId, problem);
    points = awardPoints({ ...terms, parts });
    await client.query(
      `INSERT INTO practice_point_award(user_id,problem_key,version,problem_rating,student_level,points,wrong_answers,hints_opened,solution_opened,author_limited,local_day)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [userId, problem.key, problem.version, terms.rating, terms.level, points, parts.reduce((sum, part) => sum + part.wrongAnswers, 0),
        parts.reduce((sum, part) => sum + part.hintsOpened, 0), parts.some(part => part.solutionOpened), terms.authorLimited, today]);
  }
  const counted = solvedNow.filter(part => !part.solutionOpened).length;
  if (counted === 0 && points === 0) return;
  await client.query(
    `INSERT INTO practice_point_day(user_id,local_day,parts_solved,points,daily_goal) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(user_id,local_day) DO UPDATE SET parts_solved=practice_point_day.parts_solved+EXCLUDED.parts_solved,
       points=practice_point_day.points+EXCLUDED.points`, [userId, today, counted, points, goalOn(settings, today)]);
}

/**
 * Scores one saved answer inside the caller's open transaction. The savepoint keeps the saved answer when scoring
 * fails, for example before migration 0035 is installed. Call it after the attempt row is written, before COMMIT.
 */
export async function recordPracticePoints(client: PoolClient, input: {
  userId: string;
  attemptId: string;
  problem: () => ScoredProblem | null | Promise<ScoredProblem | null>;
}) {
  await client.query("SAVEPOINT practice_points");
  try {
    const problem = await input.problem();
    if (problem) await record(client, input.userId, input.attemptId, problem);
    await client.query("RELEASE SAVEPOINT practice_points");
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT practice_points");
    // The code only. No account, problem or answer.
    console.error("Practice points were not recorded", { code: (error as { code?: unknown })?.code ?? "unknown" });
  }
}
