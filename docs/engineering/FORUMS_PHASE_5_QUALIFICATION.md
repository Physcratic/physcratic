# Forums Phase 5 disposable candidate qualification

The candidate targets the accepted Phase 4D integration `46f8c66820caa9a78f78deb7abbc9cb11d689568`. Architecture approval authorized disposable implementation. This candidate uses unnumbered fixture SQL. Deployment is disabled, the G3 Integration writer fence stays active, and hosted qualification requires a separate decision.

## Runtime authority and replay

The loopback App Router has five separate Forum pools. The public reader can read public projections. The member and staff LOGINs can consume only a proof for their assigned role. The issuer can issue only after looking up and proving possession of a current verified Better Auth session. The admission LOGIN can reserve only network buckets. Better Auth uses its own LOGIN. The fixture owner is NOLOGIN. Separate disposable standard erasure and maintenance LOGINs each execute only their checked wrapper. Recovery and repair require an operator connection authenticated before a hard fence.

The Next server pins one executor connection from BEGIN through COMMIT. It gets the backend PID and full top-level transaction ID directly from PostgreSQL. A separate autocommit connection issues the proof. Issuance uses a NOWAIT account lock and short lock and statement limits. It precedes executor account or session locking. Issuance hashes the exact JSONB operation arguments, records the audience and database OID, and caps expiry at 15 seconds or live session expiry. A per-proof challenge binds the existing token to the session lookup without sending the reusable Better Auth token through either SQL connection. Runtime grants deny proof and session storage and legacy actor-based routines.

Execution derives the actor from the proof and compares the audience, backend, transaction, database, generation, scope and expiry. It locks the actor and any required other account in existing order. Live session verification obtains a lock that serializes logout, rotation and use. Staff checks lock current role state, and mutations use the existing account restriction lock. The newest committed authority wins before the appropriate lock is acquired. Successful application calls commit before exposure, and failed calls roll back the complete transaction. The same-transaction savepoint exception can repeat the same private projection until its proof expires, with live auth and restriction checks each time. Its cursor and page size remain fixed. No cross-transaction or cross-generation replay succeeds. Rollback can restore consumption, so committed mutation and proof removal are atomic and attempts can repeat.

Bounded issuance uses existing class and account reservations, a 6,000-row hard cap and a 32-row bounded expired-row sweep per issuance. Account proof records, including expired proof rows that still exist, belong to the exact erasure inventory. Raw execution still consumes database resources. Valid private and mutation calls use two advisory slots per class even over direct SQL. Same-transaction read repetition has a time and projection bound. The statement count inside that window is not fixed. The disposable LOGIN connection limit is eight. Hosted role connection limits, provider settings and raw-call resource budgets require operator qualification. A stolen runtime LOGIN has no session material or issuer access. A stolen issuer LOGIN needs live session possession to mint. Full application or authentication compromise can expose live sessions and exercise enabled roles. The hosted containment rehearsal must distinguish all three.

## Unnumbered installation and repair

Use the disposable loader to compose the five schema fixtures and the visibility repair candidate under one bounded schema transaction. It validates canonical session, 0028 custody and 0029 exceptional routine anchors, NOLOGIN ownership, database name, loopback-backed harness binding and absence of object collisions. The disposable harness loads the canonical migration sources through 0029 and 0031 before installing. Real target predecessor ledger digests, migration and routine checksums and ownership attestations remain required before constructing a numbered installer. The supplied grants map is separate from installation and carries no authority to grant hosted roles.

The repair requires the same hard database fence as restoration. It recomputes exact contribution counts using a set-based oracle, suspends the reply delta trigger only within the repair transaction and re-enables it before verifying the result. The immutable-content and FK checks remain active. Erasure never suspends a trigger. The built App Router still requires the exact loopback listener and fixture database, with default-OFF and Production-denied paths verified in the browser suite.

## Whole-scope erasure and recovery

Ordinary and exceptional execution use the same reviewed scope and disposition routines. The typed reply-ancestry comparison preserves null and identity semantics while reducing per-row conversion work. The online statement budget remains five seconds. The disposable maintenance operation accepts an exact custody-bound plan and permits from a separate LOGIN. It verifies that database connections are disabled, all other target backends have drained, and no prepared transaction exists. The control connection drains an actual restricted writer through the separate control database. A forced 25 ms timeout rolls back before an exact-plan retry. The maintenance budget covers a whole transaction with one disposition and receipt commit.

The recovery adapter stores AES-256-GCM authenticated intent in two verified exclusive copies. The synthetic test reads it with the backup key after deleting the primary copy. The independent Ed25519 approval binds the one checkpoint manifest, target identity, new generations, original intent and receipt, and pathname disposition. The fixture-clone manifest identifies the disposable checkpoint and exact source scopes. Hosted archive integrity and independent physical custody require separate evidence. The runner pins the one operator connection under a hard fence, rotates both generations, checks exact evidence and cleanup scope, then reuses the canonical authorization and execution contracts. Held paths remain held, and post-checkpoint unmatched paths require separately tracked obligations before reconciliation. A missing source receipt or conflicting scope requires independent adjudication and a reviewed recovery procedure. The conformance test covers ordinary and exceptional cases, exact replay, changed evidence refusal and derived-state repair while isolated. Current hosted policy still serves only intact verified Production.

### Local commit-inclusive erasure samples

PostgreSQL 18.7 generated hold-free fixtures with two replies and one dismissed case per post. Each row below is one complete run. Statement time includes exact revalidation, typed tombstoning, canonical execution and receipt creation. Planning includes encrypted custody and arming. Fence time for maintenance includes denial, draining, the forced rollback and exact receipt replay. WAL deltas include any concurrent disposable work on the cluster.

| Posts | Path | Scope bytes | Planning | Statement | Commit | Replay | Fence | WAL |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 250 | Ordinary standard | 167,751 | 49 ms | 134 ms | 1 ms | 5 ms | 138 ms | 0.81 MB |
| 2,500 | Exceptional standard | 1,677,501 | 329 ms | 667 ms | 2 ms | 39 ms | 672 ms | 7.97 MB |
| 10,000 | Ordinary maintenance | 6,710,001 | 1,551 ms | 2,844 ms | 1 ms | 156 ms | 3,232 ms | 32.30 MB |
| 10,000 | Exceptional maintenance | 6,710,001 | 1,455 ms | 2,847 ms | 2 ms | 153 ms | 3,225 ms | 31.12 MB |

At 10,000 posts, PostgreSQL function statistics measured the two inventory calls at 773 and 923 ms combined per path. Forum disposition was 2,611 and 2,594 ms inclusive. Canonical execution was 72 and 91 ms inclusive. The inventory calls are nested inside disposition and canonical checks, so the readings overlap. Scale equivalence separately compares the full ordered serialized inventory with the accepted reference. These local samples establish feasibility for the fixture. The hosted tail latency and operational envelope remain qualification gates.

## Reproduction

In a clean worktree with Node 22 and frozen pnpm dependencies, use the standard CI PostgreSQL service and synthetic `physcratic_authoring_test` database on IPv4 loopback. Run the following with the existing disposable connection in `AUTHORING_TEST_DATABASE_URL`. The harness creates and drops only its uniquely named fixture databases and LOGINs. Qualification uses canonical migration files as inputs and never rewrites them.

```sh
sha256sum -c scripts/forums-persistence/CANDIDATE_SHA256SUMS
pnpm install --frozen-lockfile
pnpm build
pnpm exec tsx --conditions=react-server --test lib/forums.test.ts lib/forums-persistence.pg.test.ts lib/forums-erasure.pg.test.ts
```

Set `FORUM_APP_BROWSER_TOOLS` and `FORUM_PERSISTENCE_BROWSER_TOOLS` to the synthetic Playwright/axe tool directory to include the two persistent browser flows. Run `node tests/forums.browser.mjs` using the fixture Preview configuration documented in the unchanged Forums workflow. These checks require access only to the disposable service and loopback app.

## Hosted operator acceptance proposal

| Step | Required evidence before continuing |
| --- | --- |
| Pin the environment | Record the reviewed build, serving URLs, exact branch, database, pooler and restricted LOGIN identities. Recheck the predecessor ledger, roles, NOLOGIN owners, ACLs and routine hashes from the actual serving bindings. Check equivalent flag-OFF behaviour on the old schema and both runtime and build environments. Confirm the G3 fence with the separate workstream before requesting any protected exception. |
| Verify ingress | Probe excluded visitors at the exact immutable URL, aliases and direct API paths. Verify one trusted proxy source with IPv4 and IPv6, spoofed forwarding headers, missing attribution and shared NAT. Require zero excluded successes and zero private data in public responses or logs. |
| Qualify capacity with exposure protected | Run two independent app instances and a restart. Exercise 60 approved synthetic accounts behind one egress address. Confirm no counter overshoot at the window boundary, bounded proof rows, accurate 429s, fail-closed 503s, and safe cleanup. Measure issuer and admission contention, pool wait and reserved connection headroom including auth. Target p95 admission plus proof at or below 350 ms, public HTTP at or below 750 ms and private HTTP at or below 1,000 ms at agreed load. Establish a per-LOGIN provider cap before accepting load evidence. |
| Contain each credential | Demonstrate isolated runtime, admission and issuer credential revocation using synthetic bindings. Include existing transactions, direct and pooled sessions, revoked app sessions and revoked staff roles. Record the wider process-wide compromise case and the credentials that require replacement. Require zero unauthorized protected projections or mutations. |
| Fence and reconcile | Inventory serving aliases and all DB writers, including auth, admission, issuer, pruner, staff, cleanup, maintenance and operators. Verify actual database denial and zero remaining writer transactions and prepared transactions. Use an independently recoverable approved checkpoint and custodian backup. Measure full ordinary and exceptional execution with an online p95 of at most four seconds in the approved envelope. Qualify the maintenance budget, evidence holds and external obligations using whole transactions. Require exact reconciliation and separate approval before reopening. |

Open gates are hosted proof and pool qualification, provider-level revocation and physical fencing, custody and evidence governance, the selected oversized budget and independent implementation acceptance. Migration 0034 is reported for organic discovery and SEO. The candidate reserves no number. Source main contains 0031. PR #344 proposes 0030 and PR #495 proposes 0032–0033. Recheck the live workstream and ledger immediately before any assignment. [Architecture decision](FORUMS_PHASE_5.md)
