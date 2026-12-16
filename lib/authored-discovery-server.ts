import "server-only";

import type { Pool } from "pg";
import { authoredDiscoveryFields, authoredPath, type AuthoredDiscoveryFields } from "./authored-discovery";
import { revisionSolutionColumns } from "./authored-solution-policy";
import { publicStudentRevision, type PublicRevision } from "./authored-student";

// Materialize the point lookup locally before evaluating any content predicates.
// This keeps the planner from scanning a problem's revision history for its current row.
const currentRevision = `
  SELECT revision.* FROM public.authored_revision revision
  WHERE revision.id = p.published_revision_id
  OFFSET 0
`;

const publication = (id: "$1::uuid" | "k.id") => `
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
    WHERE p.id = ${id} AND p.state = 'published' AND NOT EXISTS (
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

const indexReady = `EXISTS (SELECT FROM pg_catalog.pg_index i
  WHERE i.indexrelid = pg_catalog.to_regclass('public.authored_revision_statement_v1_idx')
    AND i.indrelid = 'public.authored_revision'::regclass
    AND i.indisvalid AND i.indisready AND i.indislive)`;

const discoveryQuery = (id: "$1::uuid" | "k.id") => publication(id) + `
  , screening AS MATERIALIZED (
    SELECT t."targetId", octet_length(t.content::text) AS bytes,
      t.content->'attachments' <> '[]'::jsonb AS has_media,
      ${indexReady} AS index_ready,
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
type DiscoveryRow = { id: string | null; ineligible: boolean; candidates?: Candidate[] | null; publishedAt?: string | Date };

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
      text: publication("$1::uuid") + " SELECT * FROM target", values: [problemId], query_timeout: 5000,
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
    const query = { text: discoveryQuery("$1::uuid"), values: [problemId], query_timeout: 5000 };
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
  const eligibility: Eligibility = row ? classify(row, result.revision) : { kind: "unresolved" };
  return { ...result, seo: eligibility.kind === "eligible" ? eligibility.seo : null };
}

type Eligibility =
  | { kind: "eligible"; seo: AuthoredDiscoveryFields }
  | { kind: "ineligible" | "unresolved" };

function classify(row: DiscoveryRow, revision: PublicRevision): Eligibility {
  try {
    if (row.ineligible) return { kind: "ineligible" };
    const seo = authoredDiscoveryFields(revision.content);
    if (!seo) return { kind: "ineligible" };
    if (!row.candidates) return { kind: "unresolved" };
    for (const input of row.candidates) {
      const candidate = screeningRevision(input);
      if (candidate && authoredDiscoveryFields(candidate.content)) return { kind: "ineligible" };
    }
    return { kind: "eligible", seo };
  } catch {
    return { kind: "unresolved" };
  }
}

export type CommunityEntry = {
  id: string;
  revisionId: string;
  path: string;
  title: string;
  topics: string[];
  lastmod: string;
};

export type CommunityPage = {
  kind: "page";
  entries: CommunityEntry[];
  next: string | null;
  inspected: number;
  ineligible: number;
  unresolved: number;
  requiredFailures: number;
} | { kind: "unavailable" };

export const communityBatchSize = 24;
const pageBytes = 1024 * 1024;
const minimumUuid = "'00000000-0000-0000-0000-000000000000'::uuid";
const maximumUuid = "'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid";
const endOfRange = `id <= coalesce($2::uuid, ${maximumUuid})`;
const cursorPredicate = (cursor: string) =>
  `id >= coalesce(${cursor}, ${minimumUuid}) AND (${cursor} IS NULL OR id <> ${cursor})`;

// One bounded keyset and one correlated SQL projection, under the same statement snapshot.
// Enumerating all identities by the primary key makes sparse publication ranges bounded too.
const communityQuery = `
  WITH readiness AS MATERIALIZED (
    SELECT ${indexReady}
      AND pg_catalog.has_function_privilege(pg_catalog.to_regprocedure('public.authored_statement_v1(jsonb,integer)'), 'EXECUTE')
      AND pg_catalog.has_function_privilege(pg_catalog.to_regprocedure('public.authored_statement_blocks_v1(jsonb)'), 'EXECUTE')
      AS ready
  ), keys AS MATERIALIZED (
    SELECT id FROM public.authored_problem
    WHERE (SELECT ready FROM readiness) AND ${cursorPredicate("$1::uuid")} AND ${endOfRange}
    ORDER BY id LIMIT ${communityBatchSize + 1}
  ), projected AS MATERIALIZED (
    SELECT k.id, CASE WHEN t.content IS NOT NULL AND octet_length(t.content::text) > 32768
      THEN '{"oversized":true}'::jsonb ELSE to_jsonb(t) END AS payload
    FROM (SELECT id FROM keys ORDER BY id LIMIT ${communityBatchSize}) k
    LEFT JOIN LATERAL (
      ${discoveryQuery("k.id")}
    ) t ON true
  ), sized AS (
    SELECT id, payload, sum(coalesce(octet_length(payload::text), 0) + 128) OVER (ORDER BY id) AS bytes
    FROM projected
  )
  SELECT ready, (SELECT count(*)::int FROM keys) AS available, page.id, page.payload
  FROM readiness LEFT JOIN LATERAL (
    SELECT id, payload FROM sized WHERE bytes <= ${pageBytes}
  ) page ON true ORDER BY page.id
`;

type CommunityRow = {
  ready: boolean;
  available: number;
  id: string | null;
  payload: (DiscoveryRow & { publishedAt: string }) | { oversized: true } | null;
};

export async function readCommunityPage(
  pool: Pick<Pool, "query">,
  { after = null, through = null }: { after?: string | null; through?: string | null } = {},
): Promise<CommunityPage> {
  try {
    const query = { text: communityQuery, values: [after, through], query_timeout: 5000 };
    const { rows } = await pool.query<CommunityRow>(query);
    if (!rows[0]?.ready) return { kind: "unavailable" };
    const entries: CommunityEntry[] = [];
    let ineligible = 0;
    let unresolved = 0;
    let requiredFailures = 0;
    let inspected = 0;
    let last = null;
    for (const { id, payload } of rows) {
      if (!id) continue;
      last = id;
      inspected++;
      if (!payload || "oversized" in payload) {
        ineligible++;
        continue;
      }
      try {
        const result = readPublication({ ...payload, publishedAt: new Date(payload.publishedAt) }, id);
        if (result.kind !== "public") {
          requiredFailures++;
          continue;
        }
        const verdict = classify(payload, result.revision);
        if (verdict.kind === "eligible") {
          const { title, topics } = verdict.seo;
          entries.push({ id, revisionId: result.revision.id, path: authoredPath(id), title, topics, lastmod: result.revision.publishedAt });
        } else if (verdict.kind === "ineligible") ineligible++;
        else unresolved++;
      } catch {
        requiredFailures++;
      }
    }
    if (rows[0].available > 0 && !last) return { kind: "unavailable" };
    return { kind: "page", entries, inspected, ineligible, unresolved, requiredFailures,
      next: rows[0].available > inspected ? last : null };
  } catch {
    return { kind: "unavailable" };
  }
}

// Route addresses are ranges, not persisted publication state. A later shard read
// revalidates every identity. Headroom absorbs ordinary insertions between reads.
export const communityShardSize = 256;
export const maxCommunityShards = 256;
const boundaryQuery = `
  WITH RECURSIVE boundaries(id, position) AS (
    SELECT NULL::uuid, 0
    UNION ALL
    SELECT next.id, b.position + 1
    FROM boundaries b CROSS JOIN LATERAL (
      SELECT id FROM public.authored_problem
      WHERE ${cursorPredicate("b.id")}
      ORDER BY id LIMIT 1 OFFSET ${communityShardSize - 1}
    ) next
    WHERE b.position < ${maxCommunityShards}
  )
  SELECT id FROM boundaries WHERE position > 0 ORDER BY position
`;

export async function readCommunityBoundaries(pool: Pick<Pool, "query">): Promise<string[] | null> {
  try {
    const query = { text: boundaryQuery, query_timeout: 5000 };
    const { rows } = await pool.query<{ id: string }>(query);
    return rows.length < maxCommunityShards ? rows.map(({ id }) => id) : null;
  } catch {
    return null;
  }
}
