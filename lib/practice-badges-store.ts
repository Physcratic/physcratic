import "server-only";
import type { Pool, PoolClient } from "pg";
import arena from "./arena/index.json";
import { practiceBadgeFacts, type BadgeAward, type PracticeBadgeFacts } from "./practice-badges";

type Queryable = Pick<PoolClient | Pool, "query">;

let arenaTopics: Map<string, string> | undefined;
/** Arena topics live in the build catalog only. */
const arenaTopic = (problemId: string) =>
  (arenaTopics ??= new Map(arena.problems.map(problem => [problem.id, problem.topic]))).get(problemId);

/**
 * Reads only this student's awards and streak days, plus the topic tags of the community problem version each award was for.
 * Nothing here is public, and nothing reads or writes the showcase.
 */
export async function readPracticeBadgeFacts(db: Queryable, userId: string): Promise<PracticeBadgeFacts> {
  const [{ rows: awards }, { rows: days }] = await Promise.all([
    db.query<{ key: string; rating: number; points: number; solutionOpened: boolean; topicTags: unknown }>(
      `SELECT a.problem_key AS key,a.problem_rating AS rating,a.points,a.solution_opened AS "solutionOpened",
         CASE WHEN a.problem_key LIKE 'authored:%' THEN (SELECT r.content->'topicTags' FROM authored_revision r
           WHERE r.id=a.version::uuid AND r.problem_id=substring(a.problem_key FROM 10)::uuid) END AS "topicTags"
       FROM practice_point_award a WHERE a.user_id=$1`, [userId]),
    db.query<{ day: string }>("SELECT local_day::text AS day FROM practice_point_day WHERE user_id=$1 AND parts_solved>0", [userId]),
  ]);
  return practiceBadgeFacts({
    awards: awards.map((award): BadgeAward => {
      const topics = award.key.startsWith("arena:") ? [arenaTopic(award.key.slice(6))].filter((topic): topic is string => topic !== undefined)
        : Array.isArray(award.topicTags) ? award.topicTags.filter((tag): tag is string => typeof tag === "string") : [];
      return { rating: award.rating, points: award.points, solutionOpened: award.solutionOpened, topics };
    }),
    solvedDays: days.map(day => day.day),
  });
}
