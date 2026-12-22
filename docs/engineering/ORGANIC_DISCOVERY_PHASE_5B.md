# Organic Discovery Phase 5B operator qualification

This plan is for independent review. This phase prepares a local candidate and an operator package. Exact-head CI, merge, release, hosted access, hosted fixtures, migration, changes to privileges or settings, and feature activation each need their existing approvals. Keep discovery off, all five national guides unpublished, and the class recording blocked in source. Recording release requires owner permission, any necessary participant permissions, verified anonymous embedded playback and owner editorial approval. Keep Google sign-in, account deletion, staff actions, discussions, and the contest and rankings rollout under their existing release controls. IndexNow is outside this phase.

## Source and migration reconciliation

- Fetched main is `1beb1ebbc8b287459b216f6c58b1e948d0e71a4c` with tree `cfddcd36f722ed27575845c7e62b0b494b6371f8`. It is the same baseline as Phase 5A. The implementation starts from accepted Phase 5A `90398ebe17c4e281e93efb989bdf7016561e57ed` and tree `8ecf5c159fa914d8c6ab54e745bf5ea2b0979b65`. Review package revisions pin the exact Phase 5B commit and tree.
- Main contains 0029 and 0031. Open [account deletion #344](https://github.com/Physcratic/physcratic/pull/344) carries 0030, and #344 and #284 touch inputs pinned by the accepted recovery overlay. Open [contests #495](https://github.com/Physcratic/physcratic/pull/495) carries 0032 and 0033 and overlaps the CSP route inventory and pinned dependency files. Open [Forums #517](https://github.com/Physcratic/physcratic/pull/517) touches shared handoff material and its own recovery qualification. The full open-PR path inventory is in the review package. Review #258 and #260 for authored and Learn readers, UI and CSP overlaps, and #181 for sitemap assertions if any of them land first. Google sign-in #357 is merged upstream and its release remains separate.
- The reviewed Git heads show no competing 0034. Git filenames and PR status provide source inventory only. They cannot establish the deployed migration ledger. Resolve actual 0029, 0030, 0031, 0032 and 0033 status and any out-of-band SQL before approving a successor composition. Sign the exact predecessor actually in use. Treat a later installation of an earlier-numbered migration as a new composition review, including cache and privileges where applicable.
- Keep both canonical 0034 files byte-for-byte. The introduction commit is `61af459e7a0df2bdf798c2c6fd639f7128095f41`. Link its source provenance and the final release tree in the operator record.

| Artifact | SHA-256 |
|---|---|
| `migrations/0034_authored_discovery_fingerprint.up.sql` | `b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195` |
| `migrations/0034_authored_discovery_fingerprint.down.sql` | `12c30e70ba55c88b021eb96eefbc075ed5aff77a2a6b07eb33bec8d806cfefbb` |
| `scripts/authored-discovery-restore/RUNTIME_RECOVERY_SHA256SUMS` | `e788a9242abdcbd3b681239863bf44c555d2b26a674549eba5a82dc65f47944b` |

Run `sha256sum -c scripts/authored-discovery-restore/RUNTIME_RECOVERY_SHA256SUMS` from the reviewed repository root. The accepted recovery manifest Git blob is `d25c133c4c1d51966df66f2ebfc7698cd8cffdf6`. Prior checkpoints, test reports, and the independently reconstructed Phase 5A patch remain review inputs. The private [Phase 5A review ZIP](https://github.com/Physcratic/operator-downloads/raw/fee27ae6324e4e8525c7c1271d5f402f48659530/organic-discovery-phase-5a-review.zip) has SHA-256 `4b6bc44823dc90d67ad4d1bb59dd320f569180188f3011ea9c3052b610b12b1f`.

## Deployed ledger and recovery review

1. Under separate read-only approval, the operator selects the exact provider project, branch and endpoint, database, TLS-verified direct connection, authorized inspection identity, UTC, server version, extension set and currently serving deployment. Record these in the restricted operator record. Establish them independently of any ambient app connection or saved CLI project. Identify the actual serving connection with a separate direct and pooled check where applicable.
2. In one repeatable-read, read-only transaction inspect the actual ledger definition, owner, ACL and rows ordered by ID. Compare each ID, result, SHA-256 and source commit with canonical SQL and its authorized installation record. Preserve original applied-at and applied-by provenance. Compare the actual schema against historical and out-of-band changes. Verify the authored revision/state schema and immutable/sealed constraints, the moderation restriction schema and any solution policy columns used by the serving build. Verify existing 0034 objects and ledger rows even when 0034 is expected to be absent. A missing ledger, unresolved adoption, hash drift, partial objects or a duplicate use of ID 0034 blocks installation. Do not replay earlier migrations or create a replacement ledger.
3. Use this stable digest for the approved predecessor and compare it again under the migration lock. UTC and the same serialization are required in both reads. Preserve the exact ordered ledger and the schema/ACL evidence in restricted custody. Export counts, approved digests and verdicts for review without row content, connection strings, keys, or raw user data.

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL timezone = 'UTC';
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL statement_timeout = '5s';
SELECT current_database(), session_user, current_user,
       current_setting('server_version_num'), pg_is_in_recovery();
SELECT id, sha256, source_commit, applied_at, applied_by, result
FROM public.physcratic_production_migrations
ORDER BY id COLLATE "C";
SELECT count(*) AS rows, encode(sha256(convert_to(
  coalesce(jsonb_agg(to_jsonb(m) ORDER BY id COLLATE "C"), '[]'::jsonb)::text, 'UTF8'
)), 'hex') AS ledger_sha256
FROM public.physcratic_production_migrations m;
ROLLBACK;
```

4. Identify a recoverable pre-install point, retention and recovery ownership. In a separate quarantined restore rehearsed against the actual composition, verify the exact ledger and catalog, restore containment, effective roles, all relevant erasure, hold and permit fences, and applicable service checks. Review the before-install, after-install and rollback compositions independently. Include the ordered ledger and hashes, candidate tree, PostgreSQL version and settings relevant to the definitions, owner and runtime-role contracts, constraints and indexes, trusted recovery point and scope, and the quarantined recovery results in the canonical signed record. Use the existing approved custody and reviewer trust process. Verify signatures over the same bytes using independently pinned reviewer keys. Match the signed composition to the target at execution time. A restored database stays quarantined unless a separate reopening decision approves the full reconciliation.
5. The existing v3 `0028+0034-authored-discovery-v1` admits exactly five verified rows, 0018, 0026, 0027, 0028 and 0034, with synthetic roles and catalog definitions. The actual deployed ledger needs its own signed composition, including any other installed rows such as 0019 or 0029 through 0033. Preserve the disposable guard. Review and qualify any required recovery guard extension separately.

## Migration 0034 procedure

0034 creates two immutable invoker-rights functions and one ordinary partial expression index. `CREATE INDEX` scans the sealed revisions and blocks writes to `public.authored_revision` while its table lock is held. It neither updates stored statements nor republishes problems. Predicate-excluded rows are expected. Preserve the existing function and index bytes, and keep discovery off throughout installation and verification.

### Decide the lock window

1. Measure the current revision/index size, eligible fraction and active writer rate using reviewed, bounded probes, then reproduce that size and representative document widths in isolation. Qualify the exact server version, storage, compute class and transaction wrapper. Observe ordinary publisher sessions and concurrent new publication attempts in a disposable environment, including a busy lock, cancellation, interrupted connection, and retry. Measure advisory lock wait, table lock wait, time from SHARE lock grant through commit, index build time, blocked writes, query tail latency, WAL, index size, CPU and I/O. Record the upper bound the owner will accept. The accepted disposable fixture used about 14,000 revisions. Its timing does not set a hosted lock budget.
2. Draft starting caps for rehearsal are a 2-second lock timeout, 30-second statement timeout, 45-second total transaction timeout and 10-second idle in-transaction timeout on PostgreSQL 18. Include explicit verification and commit within the total window. Qualify the measured cap and abort threshold with the operator before using any hosted bound. Stop if the accepted budget cannot contain the full atomic build. Any switch to a concurrent or versioned successor requires review of a separate migration and its recovery consequences.
3. Obtain approval for the maintenance window and writer controls. Inventory and pause publishers and other clients that can insert revisions, including queues, long or prepared transactions and admin jobs. Wait for confirmed quiescence and keep a separate operator observer for the migration backend, blockers, `pg_stat_progress_create_index` where supported, and delayed publishes. Ordinary reads can remain available subject to the agreed budget. Resume paused writers only after a known commit or rollback and post-check. Stop on unexplained blockers, timing or resource budget breach, target drift or uncertainty about transaction outcome.

### Install once in the reviewed transaction

The separately authorized operator package must bind the target identity, signed predecessor ledger/layout digest and approved owner and timeout budget to the checks below. Use an explicit direct owner connection with TLS verification, `psql -X`, and `ON_ERROR_STOP`. Verify the manifest before connecting. Assemble and review the whole transaction offline, including the unchanged SQL and the pinned checks. The sequence below assumes the approved predecessor has no 0034. An already-matching installation takes the read-only verification path.

1. Begin one transaction. Set local trusted search path `pg_catalog, public, pg_temp`, UTC, the approved lock and statement caps, total transaction cap and idle cap. Assert the declared server version, primary database, authorized session and current owner, origin replication role, `authored_revision` ownership, expected schema, and the pre-approved app and writer privileges. Use the canonical migration advisory lock below and block other ledger writes with SHARE ROW EXCLUSIVE on the existing ledger.
2. In that lock scope, recompute the signed predecessor ledger and compare it to the approved digest. Reject any competing ID matching `^0034($|_)`. Require the two routine signatures and index name to be absent. Refuse partial installation and schema or privilege drift. Assert the expected effective default function privileges for the installation owner. The exact migration does not issue grants.
3. Acquire SHARE on `public.authored_revision`. Record lock grant and start timing. Apply the exact up file once. Before commit, verify ownership, predicates, definition hashes and permissions as described below. Verify the publisher retains required function execution for expression-index maintenance, including while discovery stays off. Recheck the reviewed time/resource limits and the transactional before/after state.
4. Insert the single verified ledger row in the same transaction after the catalog checks. Check there is one canonical 0034 row, with matching SQL checksum, immutable introduction commit and owner, and the predecessor digest is unchanged when excluding it. Commit once. Record the explicit commit result, successor ledger digest, elapsed and lock-hold times, and object/ACL evidence. Run the separate read-only post-check against a fresh connection. Under separate serving-check authorization confirm the off-state HTTP behavior and unchanged authorized publication workflow before resuming writers.

```sql
-- In the approved transaction, after the target checks and local timeouts
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1', 0));
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
-- Assert the signed predecessor ledger and exact preconditions here
LOCK TABLE public.authored_revision IN SHARE MODE;
\i migrations/0034_authored_discovery_fingerprint.up.sql
-- Assert the signed successor catalog and effective publisher privileges here
INSERT INTO public.physcratic_production_migrations (id, sha256, source_commit, result)
VALUES ('0034_authored_discovery_fingerprint',
        'b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195',
        '61af459e7a0df2bdf798c2c6fd639f7128095f41', 'verified');
-- Verify the ledger postconditions before the one COMMIT
```

### Verify catalog and resolve retries

- Compare `pg_get_functiondef` for `public.authored_statement_blocks_v1(jsonb)` and `public.authored_statement_v1(jsonb,integer)` with pinned hashes on the qualified server. Require the expected owners and ACLs, immutable and strict flags, invoker rights and the `pg_catalog` search path. Compare `pg_get_indexdef` for `public.authored_revision_statement_v1_idx` with the pinned definition, owning table, owners, partial predicate, key expression and key order. Require `indisvalid`, `indisready` and `indislive`. The disposable PostgreSQL 18.7 definition digests below are a reference. A server rendering or catalog difference needs independent reconciliation.
- Under approved scope, exercise a read-only canonicalization vector with synthetic JSON and verify that attachments and invalid shapes yield NULL. Confirm the index is usable with a selective digest lookup, and compare estimated coverage and size against the rehearsal. Measure backfill coverage and fresh revision index maintenance in the isolated copy. Avoid an unbounded content scan in the real maintenance transaction. Do not replace the indexed functions in place.
- After a known failure before commit, require a fresh read-only presentation of the signed predecessor with all three objects absent and no 0034 ledger entry before retrying at a newly approved window. For lost acknowledgement, inspect through a new direct connection and record one of three outcomes. All successor artifacts and the exact ledger present means verified installation after full post-check. The signed predecessor means no committed install. Any mixed state, unexpected applied identity or drift means stop for independent operator review. Do not use an idempotency bypass, ledger repair by guesswork, or concurrent index creation to resolve uncertainty.

| Catalog object | Reference definition SHA-256 |
|---|---|
| `public.authored_statement_blocks_v1(jsonb)` | `590111f2465ac3e429188653174d97df43652946ad0d824cb1d4494dff2e0bb7` |
| `public.authored_statement_v1(jsonb,integer)` | `acd49a9c7257140b7d1a985dfa44946d1f3a13610941854b6f38ec1fd179c4f5` |
| `public.authored_revision_statement_v1_idx` | `c9129ca0ddb5b8567876317ec590ba42690a45922ac3b3b280bc17a102eb2047` |

Use these catalog observations in the approved transaction and read-only verifier under the same trusted search path. Assert two matching function rows, one matching index row, and the signed role, ACL and catalog predicates. An empty result is a failed verification of an expected installation.

```sql
SELECT e.signature, p.proowner::regrole AS owner, p.provolatile,
       p.proisstrict, p.prosecdef, p.proconfig, p.proacl,
       encode(sha256(convert_to(pg_get_functiondef(p.oid), 'UTF8')), 'hex') AS definition_sha256
FROM (VALUES ('public.authored_statement_blocks_v1(jsonb)'),
             ('public.authored_statement_v1(jsonb,integer)')) e(signature)
JOIN pg_proc p ON p.oid = to_regprocedure(e.signature);

SELECT c.relowner::regrole AS index_owner, t.relowner::regrole AS table_owner,
       t.oid::regclass AS table_name, i.indisvalid, i.indisready, i.indislive,
       encode(sha256(convert_to(pg_get_indexdef(c.oid), 'UTF8')), 'hex') AS definition_sha256
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
JOIN pg_class t ON t.oid = i.indrelid
WHERE c.oid = to_regclass('public.authored_revision_statement_v1_idx')
  AND t.oid = to_regclass('public.authored_revision');
```

### Roll back exposure first

1. With separate authorization, verify the known off-state deployment, the gate off in both build and serving configuration, and drained enabled requests and cache exposure. Preserve app data, history and the current verified schema while serving is stable. The off-state sitemap remains the official URL set.
2. Schema rollback needs its own approval, a signed rollback composition, a verified successor with the exact 0034 ledger row, dependency inspection, and a rehearsed outage budget. The ordinary index drop can take ACCESS EXCLUSIVE on the revision table. Measure that path separately. With writers fenced, use the same advisory lock, locked ledger, bounded owner transaction and fresh catalog guards. Acquire the approved bounded ACCESS EXCLUSIVE lock and apply the exact down SQL once. Never use CASCADE. Require the index and both functions absent, and all other verified schema and authority preserved.
3. The existing ledger accepts only `result='verified'`. Before any committed schema rollback, preserve the complete active row and successor evidence in the separately signed append-only operator record. The rollback approval must specify the guarded removal of that exact active 0034 row, after catalog checks in the same transaction, with one matching ID, checksum, source and approved application identity. Verify the resulting ledger against the signed rollback composition before commit. A later migration or unresolved dependency invalidates a simple predecessor rollback. Keep exposure off and retain the index pending a fresh composition review if a safe schema rollback cannot be verified. Never mark a dropped object as installed or erase the audit history. Use a new read-only connection to verify known rollback and recheck the off-state behavior.

## Isolated hosted qualification

| Step | Required evidence before proceeding |
|---|---|
| Scope isolation | After separate authorization, nominate a separate Vercel project and isolated PostgreSQL branch with a reviewed schema and synthetic publications only. Use separate restricted runtime and migration identities, synthetic secrets, test accounts and disabled external senders. Demonstrate network and credential isolation from all live databases, storage and providers. Keep existing Integration fences in place. |
| Contain all hosts | Protect every generated, project and alternate hostname at the edge before any enabled code is deployed. Use an owner-approved all-deployment access control and no public alias or promotion. Probe guest and unapproved access and correlate denial with the actual edge control. A route-level 404 and robots rules do not prove containment. Fail closed if the provider cannot supply protection before deployment. |
| Exercise the real gate | The server requires both literal `AUTHORED_SEO_ENABLED=true` and provider `VERCEL_ENV=production`. Preview is a useful off-state control even if the flag is set. For the enabled matrix, use a deployment classified as Production **in the separate protected test project**, with flag and expected test origin at build and runtime. Verify the provider's real environment classification and the served candidate hash. Keep the canonical Production project and aliases outside this exercise. Do not override the provider environment, add a request-header bypass, or weaken the gate. |
| Rehearse and shut down | Capture the disabled and enabled HTTP/Flight, role, performance and cache matrix below. Deliberately remove selected read privileges or interrupt the synthetic database only on the isolated project after approval. Restore from the reviewed rollback state, verify protection, and leave the isolated discovery gate off when the window ends. |

### Serving-role checks

- Inspect the effective LOGIN for both direct and pooled serving bindings, database and current role. Verify that it is neither a privileged migration owner nor an erasure/service identity and has no unreviewed role membership, bypass RLS, schema CREATE or grant options. Inspect `pg_roles`, `pg_auth_members`, existing ACLs and default ACLs, `has_schema_privilege`, `has_table_privilege`, `has_column_privilege`, and `has_function_privilege` for the actual role and owner. Keep the evidence scoped to public reads. Existing grading and operator privileges retain their separate controls.
- Require schema usage and the existing public publication reads. The discovery SQL references `authored_problem` fields `id, owner_id, state, published_revision_id`. The revision projection uses the current revision row and `to_jsonb(r)` for compatibility with solution policy columns. Verify effective SELECT for that projection and fingerprint lookup, including the full revision row shape the reviewed query requires. Verify SELECT of only the required `community_restriction` columns `kind, restricted, problem_id, user_id` for discovery. Confirm EXECUTE of both exact invoker routines for serving and approved publishers. Run the actual SELECT under the effective LOGIN on the isolated binding. A catalog ACL listing or an owner session with a role substitution alone does not prove application behavior.
- In the isolated restricted discovery role, prove that off-state makes no discovery SQL calls, eligible documents use one statement, revoking a required moderation read fails closed, and an optional fingerprint failure can use one fresh publication-only read with no positive indexing metadata. Verify no new access to private part data, unpublished drafts, moderation details, author identities, staff controls, or outbound credentials. Audit SQL grants separately against the existing app paths before any approved hosted grant change.

### Hosted performance, HTTP and CDN matrix

| Area | Protected rehearsal |
|---|---|
| Load and capacity | Record exact deployment, regional and pooling layout, schema/ACL and fixture cardinality, eligible fraction, long documents, duplicate-group density, shard sizes and cursor boundaries. Measure cold starts and cold plans separately from warm reads. Sample single, 5 and 8 simultaneous requests, then an explicitly capped burst if approved. Cover an eligible reader, sitemap index/shard, short/full AI documents and continuation, library and topic. Use the same inputs for repeated runs and record sample counts, p50/p95/p99, errors, instance memory, serialized bytes, CPU/I/O, shared hits/reads, PostgreSQL statement times, pool waits and connection pressure across instances. |
| Budgets | Use the accepted limits and record actual behavior. The app pool holds at most five connections per process, with 5-second connection timeout and 10-second statement timeout. The 8-second shard loop limit governs starting another batch. It does not cancel an in-flight query. Confirm bounded completion for connection failure, lock wait and fan-out, no partial URLs on feed failure, and sufficient headroom below the shard and index capacities before choosing a release envelope. Establish numeric host-specific tail latency, error and resource limits with the reviewer before running hosted load or proposing activation. Local timings are comparative evidence only. |
| Status and content | Eligible documents return 200 with one current canonical and graph. Confirmed absence or a visibility-prohibited publication returns a real 404. Required read failure returns document 500 or 503 with no problem-specific title, canonical, graph or statement. Use browser and crawler user-agent probes and verify Flight payload privacy separately from its transport status. Both community feeds return generic 503, `Cache-Control: private, no-store` and `Retry-After: 60`. Successful, malformed and disabled route responses keep 200, 400 and 404 as applicable and omit the retry header. The root sitemap and official AI documents retain their accepted official output during community failure and remain 200. The static sitemap and prerendered official readers remain independent of live discovery. |
| Cache and withdrawal | With normal exact URLs and no request cache bypass, compare repeated GETs at the origin and the edge across approved regions or cache paths. Capture status, cache-control, CDN cache headers, age, validators and response schema. Repeat document, Flight, sitemap and AI requests before and after republish, withdraw and moderation changes. Verify no stale title, body, canonical or memberships in fresh server responses or conditional requests, and no shared-cache reuse of private responses. Test existing open readers using focus/recheck and distinguish already delivered browser content and search-index lag. Confirm official sitemap 200 even when the community shard returns 503. |

Qualify recovery on the isolated copy with healthy, failed and restored reads, without changing Production database access or visibility. Archive sanitized timings and status/header evidence, plus identity and manifest bindings in operator custody. Stop the authorized window on leaked or stale content, indexability drift, a confirmed status mismatch, auth/edge bypass, an unbounded resource trend, or loss of the approved isolation. Record the actual rollback boundary and retain the last known safe off deployment.

### Genuine Google and Bing

Local and protected hosts qualify response parity for test user agents. Genuine crawler access must be established separately on an owner-approved public serving path. Verify current robots and root/official sitemaps with Google Search Console and Bing Webmaster Tools on the verified property. Correlate the submitted or inspected URL, time, served revision, response code and CDN route with actual crawler observations. Validate crawler requests with the provider's published crawler IP ranges or reverse DNS followed by a forward lookup that matches the source IP. Record the engine's actual fetch and whether an access rule interfered. User-agent strings alone cannot authenticate crawlers. Keep generated and protected qualification hosts out of submissions.

Qualify Google and Bing access to the official sitemap independently of community discovery. For outage behavior, carry protected fault-injection evidence and corroborate with authorized public observations if a real outage occurs. Do not interrupt Production to manufacture a crawler result. If genuine crawler access or its required outage scenario cannot be observed, report the exact gap for the owner and architect to decide before closing that gate. Record indexing as a separate outcome from successful crawling and preserve the withdrawal monitors.

## Local corrective scope

The two community feed 503 paths share a fixed 60-second delay in their response helper. A successful result or rejected request carries no retry instruction. The official sitemap/AI fallback remains 200 and the authored document HTTP amendment still applies. See the focused results and wire observations in the Phase 5B review package. All other local qualification comes from the accepted Phase 5A evidence unless a later reconciliation changes its inputs.
