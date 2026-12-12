import "server-only";

import type { Pool } from "pg";
import { authoredDiscoveryFields, type AuthoredDiscoveryFields } from "./authored-discovery";
import { revisionSolutionColumns } from "./authored-solution-policy";
import { publicStudentRevision, type PublicRevision } from "./authored-student";

// The outer result separates absence, a broken publication pointer, and a saturated pilot.
// The target and the bounded deduplication inputs share one PostgreSQL statement snapshot.
const discoveryQuery = `
  WITH target AS MATERIALIZED (
    SELECT p.id, p.published_revision_id,
      p.owner_id = '__physcratic_deleted_principal_v1__' OR EXISTS (
        SELECT 1 FROM public.community_restriction c
        WHERE c.kind = 'user' AND c.user_id = p.owner_id AND c.restricted
      ) AS ineligible
    FROM public.authored_problem p
    WHERE p.id = $1::uuid AND p.state = 'published' AND NOT EXISTS (
      SELECT 1 FROM public.community_restriction c
      WHERE c.kind = 'problem' AND c.problem_id = p.id AND c.restricted
    )
  ), candidate_keys AS MATERIALIZED (
    SELECT p.id, p.published_revision_id
    FROM public.authored_problem p
    JOIN public.authored_revision r ON r.id = p.published_revision_id AND r.problem_id = p.id
    WHERE EXISTS (SELECT 1 FROM target WHERE NOT ineligible)
      AND p.state = 'published' AND p.owner_id <> '__physcratic_deleted_principal_v1__'
      AND NOT EXISTS (
        SELECT 1 FROM public.community_restriction c
        WHERE c.kind = 'problem' AND c.problem_id = p.id AND c.restricted
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.community_restriction c
        WHERE c.kind = 'user' AND c.user_id = p.owner_id AND c.restricted
      )
    ORDER BY p.id
    LIMIT 65
  ), inputs AS MATERIALIZED (
    SELECT k.id, r.id AS revision_id, r.schema_version,
      jsonb_build_object(
        'title', r.content->'title', 'topicTags', r.content->'topicTags',
        'context', r.content->'context', 'sections', r.content->'sections',
        'provenanceKind', r.content#>'{provenance,kind}',
        'rightsDeclared', coalesce(btrim(r.content#>>'{provenance,rightsDeclaration}'), '') <> '',
        'sourceForValidation', CASE WHEN r.content#>>'{provenance,kind}' = 'authorized'
          THEN r.content#>>'{provenance,source}' END
      ) AS input
    FROM candidate_keys k
    JOIN public.authored_revision r ON r.id = k.published_revision_id AND r.problem_id = k.id
    WHERE (SELECT count(*) FROM candidate_keys) <= 64
  ), sized AS MATERIALIZED (
    SELECT *, octet_length(input::text) AS bytes FROM inputs
  )
  SELECT t.ineligible, r.id, r.problem_id AS "problemId", r.number, r.schema_version AS "schemaVersion",
    r.content, r.published_at AS "publishedAt", ${revisionSolutionColumns},
    CASE WHEN (SELECT count(*) FROM candidate_keys) <= 64
      AND (SELECT coalesce(sum(bytes), 0) FROM sized WHERE bytes <= 32768) <= 524288
    THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'problemId', id, 'revisionId', revision_id, 'schemaVersion', schema_version,
      'input', CASE WHEN bytes <= 32768 THEN input END
    ) ORDER BY id), '[]'::jsonb) FROM sized) END AS candidates
  FROM target t
  LEFT JOIN public.authored_revision r ON r.id = t.published_revision_id AND r.problem_id = t.id
`;

type DiscoveryRow = {
  id: string | null;
  ineligible: boolean;
  candidates: Array<{ problemId: string; revisionId: string; schemaVersion: number; input: unknown }> | null;
};

export type AuthoredDiscoveryResult =
  | { kind: "absent" }
  | { kind: "unavailable" }
  | { kind: "public"; revision: PublicRevision; seo: AuthoredDiscoveryFields | null };

export async function readAuthoredDiscovery(pool: Pick<Pool, "query">, problemId: string): Promise<AuthoredDiscoveryResult> {
  try {
    const query = { text: discoveryQuery, values: [problemId], query_timeout: 5000 };
    const { rows: [row] } = await pool.query<DiscoveryRow>(query);
    if (!row) return { kind: "absent" };
    if (!row.id) return { kind: "unavailable" };
    const revision = publicStudentRevision(row, problemId);
    if (row.ineligible) return { kind: "public", revision, seo: null };
    if (!row.candidates) return { kind: "unavailable" };
    const target = row.candidates.find(candidate => candidate.problemId === problemId);
    if (target?.revisionId !== revision.id) return { kind: "unavailable" };

    const fields = authoredDiscoveryFields(target.input);
    if (!fields) return { kind: "public", revision, seo: null };
    // SQL orders candidates by UUID. Only an earlier eligible exact match can suppress this URL.
    for (const candidate of row.candidates) {
      if (candidate.problemId === problemId) break;
      if (candidate.schemaVersion === 1 && authoredDiscoveryFields(candidate.input)?.fingerprint === fields.fingerprint)
        return { kind: "public", revision, seo: null };
    }
    const { title, description, topics } = fields;
    return { kind: "public", revision, seo: { title, description, topics } };
  } catch {
    // Keep connection, SQL, permission and row-validation details out of HTTP and RSC.
    return { kind: "unavailable" };
  }
}
