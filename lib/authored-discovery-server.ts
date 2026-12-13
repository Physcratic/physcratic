import "server-only";

import type { Pool } from "pg";
import { authoredDiscoveryFields, type AuthoredDiscoveryFields } from "./authored-discovery";
import { revisionSolutionColumns } from "./authored-solution-policy";
import { publicStudentRevision, type PublicRevision } from "./authored-student";

// Materialize the point lookup locally before evaluating any content predicates.
// This keeps the planner from scanning a problem's revision history for its current row.
const currentRevision = `
  SELECT revision.* FROM public.authored_revision revision
  WHERE revision.id = p.published_revision_id
  OFFSET 0
`;

const publication = `
  WITH RECURSIVE target AS MATERIALIZED (
    SELECT p.id AS "targetId", p.owner_id = '__physcratic_deleted_principal_v1__' OR EXISTS (
      SELECT 1 FROM public.community_restriction c
      WHERE c.kind = 'user' AND c.user_id = p.owner_id AND c.restricted
    ) AS ineligible, r.id, r.problem_id AS "problemId", r.number, r.schema_version AS "schemaVersion",
      r.content, r.published_at AS "publishedAt", ${revisionSolutionColumns}
    FROM public.authored_problem p
    LEFT JOIN LATERAL (
      ${currentRevision}
    ) r ON r.problem_id = p.id
    WHERE p.id = $1::uuid AND p.state = 'published' AND NOT EXISTS (
      SELECT 1 FROM public.community_restriction c
      WHERE c.kind = 'problem' AND c.problem_id = p.id AND c.restricted
    )
  )
`;

// Each index seek yields one problem UUID. Jump to the next UUID even when the
// previous problem has thousands of revisions with the same digest.
const matchingDigest = `
  SELECT history.problem_id
  FROM public.authored_revision history
  WHERE public.authored_statement_v1(history.content, history.schema_version) IS NOT NULL
    AND pg_catalog.sha256(public.authored_statement_v1(history.content, history.schema_version)) = d.digest
    AND history.problem_id < d."targetId"
`;

const discoveryQuery = publication + `
  , screening AS MATERIALIZED (
    SELECT t."targetId", octet_length(t.content::text) AS bytes,
      t.content->'attachments' <> '[]'::jsonb AS has_media,
      EXISTS (SELECT FROM pg_catalog.pg_index i
        WHERE i.indexrelid = pg_catalog.to_regclass('public.authored_revision_statement_v1_idx')
          AND i.indrelid = 'public.authored_revision'::regclass
          AND i.indisvalid AND i.indisready AND i.indislive) AS index_ready,
      t.content, t."schemaVersion"
    FROM target t WHERE t.id IS NOT NULL AND NOT t.ineligible
  ), canonical AS MATERIALIZED (
    SELECT s."targetId", public.authored_statement_v1(s.content, s."schemaVersion") AS bytes
    FROM screening s WHERE s.index_ready AND NOT s.has_media AND s.bytes <= 32768
  ), digest_target AS MATERIALIZED (
    SELECT c.*, pg_catalog.sha256(c.bytes) AS digest FROM canonical c WHERE c.bytes IS NOT NULL
  ), digest_groups(problem_id, position) AS (
    SELECT hit.problem_id, 1
    FROM digest_target d CROSS JOIN LATERAL (
      ${matchingDigest} ORDER BY history.problem_id LIMIT 1
    ) hit
    UNION ALL
    SELECT hit.problem_id, g.position + 1
    FROM digest_groups g CROSS JOIN digest_target d CROSS JOIN LATERAL (
      ${matchingDigest} AND history.problem_id > g.problem_id ORDER BY history.problem_id LIMIT 1
    ) hit WHERE g.position < 65
  ), current_matches AS MATERIALIZED (
    SELECT candidate.*
    FROM digest_groups g CROSS JOIN digest_target d CROSS JOIN LATERAL (
      SELECT r.id, r.problem_id AS "problemId", r.number, r.schema_version AS "schemaVersion", r.content,
        extract(epoch FROM r.published_at)::double precision * 1000 AS "publishedAtMs",
        ${revisionSolutionColumns}, octet_length(r.content::text) AS bytes
      FROM public.authored_problem p
      JOIN LATERAL (
        ${currentRevision}
      ) r ON r.problem_id = p.id
      WHERE p.id = g.problem_id AND p.state = 'published' AND isfinite(r.published_at)
        AND p.owner_id <> '__physcratic_deleted_principal_v1__'
        AND NOT EXISTS (SELECT FROM public.community_restriction c
          WHERE c.kind = 'problem' AND c.problem_id = p.id AND c.restricted)
        AND NOT EXISTS (SELECT FROM public.community_restriction c
          WHERE c.kind = 'user' AND c.user_id = p.owner_id AND c.restricted)
        AND public.authored_statement_v1(r.content, r.schema_version) = d.bytes
      OFFSET 0
    ) candidate
    WHERE (SELECT count(*) FROM digest_groups) <= 64
  )
  SELECT t.*, CASE
    WHEN s.index_ready AND s.bytes <= 32768 AND s.has_media THEN '[]'::jsonb
    WHEN EXISTS (SELECT FROM digest_target) AND (SELECT count(*) FROM digest_groups) <= 64
      AND s.bytes + (SELECT coalesce(sum(bytes), 0) FROM current_matches) <= 524288
    THEN (SELECT coalesce(jsonb_agg(to_jsonb(current_matches) - 'bytes'), '[]'::jsonb) FROM current_matches)
  END AS candidates
  FROM target t LEFT JOIN screening s USING ("targetId")
`;

type PublicationResult = { kind: "absent" } | { kind: "unavailable" } | { kind: "public"; revision: PublicRevision };

export type AuthoredDiscoveryResult =
  | Exclude<PublicationResult, { kind: "public" }>
  | { kind: "public"; revision: PublicRevision; seo: AuthoredDiscoveryFields | null };

type Candidate = { problemId: string; publishedAtMs: number };
type DiscoveryRow = { id: string | null; ineligible: boolean; candidates?: Candidate[] | null };

function screeningRevision(row: Candidate) {
  try {
    return publicStudentRevision({ ...row, publishedAt: new Date(row.publishedAtMs) }, row.problemId);
  } catch {
    return null;
  }
}

function readPublication(row: DiscoveryRow | undefined, problemId: string): PublicationResult {
  if (!row) return { kind: "absent" };
  if (!row.id) return { kind: "unavailable" };
  return { kind: "public", revision: publicStudentRevision(row, problemId) };
}

export async function readAuthoredPublication(pool: Pick<Pool, "query">, problemId: string): Promise<PublicationResult> {
  try {
    const query = {
      text: publication + " SELECT * FROM target", values: [problemId], query_timeout: 5000,
    };
    const { rows: [row] } = await pool.query<DiscoveryRow>(query);
    return readPublication(row, problemId);
  } catch {
    return { kind: "unavailable" };
  }
}

export async function readAuthoredDiscovery(pool: Pick<Pool, "query">, problemId: string): Promise<AuthoredDiscoveryResult> {
  let row: DiscoveryRow | undefined;
  try {
    const query = { text: discoveryQuery, values: [problemId], query_timeout: 5000 };
    ({ rows: [row] } = await pool.query<DiscoveryRow>(query));
  } catch {
    // A screening statement can fail before yielding the target. Make one fresh
    // publication-only read, with no positive metadata regardless of its outcome.
    const result = await readAuthoredPublication(pool, problemId);
    return result.kind === "public" ? { ...result, seo: null } : result;
  }

  let result: PublicationResult;
  try {
    result = readPublication(row, problemId);
  } catch {
    // A required row that failed validation must never reach the reader.
    return { kind: "unavailable" };
  }
  if (result.kind !== "public") return result;
  const noindex = { ...result, seo: null };
  if (row?.ineligible || !row?.candidates) return noindex;

  try {
    const seo = authoredDiscoveryFields(result.revision.content);
    if (!seo) return noindex;
    for (const input of row.candidates) {
      const candidate = screeningRevision(input);
      if (candidate && authoredDiscoveryFields(candidate.content)) return noindex;
    }
    return { ...result, seo };
  } catch {
    return noindex;
  }
}
