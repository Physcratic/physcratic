import "server-only";

import type { Pool } from "pg";
import { authoredDiscoveryFields, type AuthoredDiscoveryFields } from "./authored-discovery";
import { revisionSolutionColumns } from "./authored-solution-policy";
import { publicStudentRevision, type PublicRevision } from "./authored-student";

const publication = `
  WITH target AS MATERIALIZED (
    SELECT p.id AS "targetId", p.owner_id = '__physcratic_deleted_principal_v1__' OR EXISTS (
      SELECT 1 FROM public.community_restriction c
      WHERE c.kind = 'user' AND c.user_id = p.owner_id AND c.restricted
    ) AS ineligible, r.id, r.problem_id AS "problemId", r.number, r.schema_version AS "schemaVersion",
      r.content, r.published_at AS "publishedAt", ${revisionSolutionColumns}
    FROM public.authored_problem p
    LEFT JOIN public.authored_revision r ON r.id = p.published_revision_id AND r.problem_id = p.id
    WHERE p.id = $1::uuid AND p.state = 'published' AND NOT EXISTS (
      SELECT 1 FROM public.community_restriction c
      WHERE c.kind = 'problem' AND c.problem_id = p.id AND c.restricted
    )
  )
`;

// Only lower UUIDs can represent an exact duplicate. Bound published keys before
// joining revisions or checking their restrictions, even if most keys are ineligible.
const discoveryQuery = publication + `
  , candidate_keys AS MATERIALIZED (
    SELECT k.*
    FROM target t
    CROSS JOIN LATERAL (
      SELECT p.id, p.owner_id, p.published_revision_id
      FROM public.authored_problem p
      WHERE p.state = 'published' AND p.id < t."targetId"
      ORDER BY p.id
      LIMIT 64
    ) k
    WHERE t.id IS NOT NULL AND NOT t.ineligible
      AND t.content->'attachments' = '[]'::jsonb
      AND octet_length(t.content::text) <= 32768
  ), sized AS MATERIALIZED (
    SELECT r.id, r.problem_id AS "problemId", r.number, r.schema_version AS "schemaVersion", r.content,
      extract(epoch FROM r.published_at)::double precision * 1000 AS "publishedAtMs",
      ${revisionSolutionColumns}, octet_length(r.content::text) AS bytes
    FROM candidate_keys k
    JOIN public.authored_revision r ON r.id = k.published_revision_id AND r.problem_id = k.id
    CROSS JOIN target t
    WHERE (SELECT count(*) FROM candidate_keys) < 64 AND r.schema_version = 1 AND isfinite(r.published_at)
      AND k.owner_id <> '__physcratic_deleted_principal_v1__'
      AND r.content->'attachments' = '[]'::jsonb
      AND (r.content#>'{context,0,kind}', r.content#>'{context,0,spans}', r.content#>'{context,0,latex}')
        IS NOT DISTINCT FROM
        (t.content#>'{context,0,kind}', t.content#>'{context,0,spans}', t.content#>'{context,0,latex}')
      AND NOT EXISTS (
        SELECT 1 FROM public.community_restriction c
        WHERE c.kind = 'problem' AND c.problem_id = k.id AND c.restricted
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.community_restriction c
        WHERE c.kind = 'user' AND c.user_id = k.owner_id AND c.restricted
      )
  )
  SELECT t.*, CASE
    WHEN (SELECT count(*) FROM candidate_keys) < 64
      AND octet_length(t.content::text) <= 32768
      AND octet_length(t.content::text) +
        (SELECT coalesce(sum(bytes), 0) FROM sized WHERE bytes <= 32768) <= 524288
    THEN (SELECT coalesce(jsonb_agg(to_jsonb(sized) - 'bytes'), '[]'::jsonb) FROM sized WHERE bytes <= 32768)
  END AS candidates
  FROM target t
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
    const fields = authoredDiscoveryFields(result.revision.content);
    if (!fields) return noindex;
    const { fingerprint, ...seo } = fields;
    if (fingerprint !== null) {
      for (const input of row.candidates) {
        const candidate = screeningRevision(input);
        if (candidate && authoredDiscoveryFields(candidate.content)?.fingerprint === fingerprint) return noindex;
      }
    }
    return { ...result, seo };
  } catch {
    return noindex;
  }
}
