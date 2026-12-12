# Unrated contest release rehearsal

12 December 2026. Local evidence only. No provider setting, hosted database, production grant or deployment was changed.

## Reproduce locally

Run `bash scripts/test-problem-authoring.sh node --require ./tests/server-only-register.cjs --import tsx --test lib/contest-close-rehearsal.integration.test.ts lib/contest-server.test.ts lib/contest-snapshot.integration.test.ts`. The helper starts disposable PostgreSQL and sets the test database URL. Use UTF-8. The rehearsal refuses the shared preview port and any database name other than `physcratic_authoring_test`. It creates and drops a unique schema for this run. The service is real. Authenticated HTTP and the network are not part of the local load measurement.

The fixture publishes an unrated contest, registers 50 synthetic participants, injects a database write failure, verifies rollback, and retries with the same receipt key. It submits 50 answers concurrently during a shortened closing minute and verifies replies from an independent database pool. Eight further requests wait on registration locks while the deadline passes on the database clock. It verifies that new work is refused, all confirmed receipts can be replayed after the deadline, and the room score and attempt count agree. The fixture clock setup is disposable and must never be run on a shared round.

The first local burst had a 215 ms median and 281 ms p95. In a run with the existing lifecycle and concurrent-read tests alongside it, median was 982 ms and p95 was 1,629 ms. A final UTF-8 run of all three tests passed without skips, with median 526 ms and p95 777 ms. All three rehearsal runs finished with 51 distinct durable receipts (including the retry following the failed write), eight queued late requests refused, all exact-key retries returning the previously accepted receipt, and zero rating events. These times describe a workstation fixture. They do not establish hosted capacity.

## Scheduled cancellation

Migration [0033](../../migrations/0033_scheduled_contest_cancellation.up.sql) adds a cancellation timestamp. Only the creating organizer can cancel a published, scheduled **unrated** round before its start. A cancelled round remains in Studio, leaves public discovery, preserves registration history and serves a cancellation message on its original room link. It cannot accept answers. A stale version is rejected. Repeating an already accepted cancellation is safe. A pre-migration database still serves existing contests and does not offer cancellation.

The rehearsal exercises schema upgrade, unused-schema downgrade and reinstallation, refused downgrade after cancellation, another organizer's denial, stale versions, concurrent repeats, submission refusal and unchanged registration history. No email or push notice is sent to registrants in this version.

Before any approved installation, verify the target and ledger, take approved recovery evidence, and check least-privilege grants. A runtime role with column-specific contest update grants also needs UPDATE on the new cancelledAt column, in addition to its existing version and registrationOpen grants. No role or grant change is bundled with 0033. Until the grant and migration have been rehearsed with the real role, keep the public release disabled.

## Hosted rehearsal checklist

Use an owner-approved isolated preview and disposable hosted database. Do not run this rehearsal against production. Capture the exact commit, database version, role, flags, region, concurrency and timestamps with synthetic identifiers only. Enable only the approved unrated path. Leave rated writes and public rankings disabled.

1. Confirm a guest can discover a published round, cannot submit, and cannot read answer keys. Using verified organizer and participant accounts, publish, register and open the room from two browser sessions. Check a keyboard-only flow and a narrow viewport.
2. Run a scheduled cancellation with registered participants. Verify Studio, discovery and existing room links agree. No participant or second organizer can cancel. Verify that terminal state persists across refresh and does not reopen at the old start time.
3. Begin with 50 simultaneous active participants and 50 accepted submissions in the final minute. Collect request duration, timeout counts, database connection wait, 429/5xx counts and accepted receipt IDs. Repeat at the planned pilot size if greater than 50. This is a proposed pilot threshold, not a capacity claim.
4. Interrupt the connection after a confirmed POST but before the browser reads its response. Reopen the room, retry the exact key, and compare the receipt and score. Submit a fresh key at the cutoff and different content with an existing key. Require zero newly accepted late attempts, zero changed receipts and zero duplicated marks.
5. In the isolated environment, simulate a transient write rejection and a read outage. The failed write leaves no partial attempt. The read error must preserve confirmed receipts and unsent form text. After recovery each exact-key retry resolves to one authoritative result. Do not use real private answers in logs.
6. Pause participation while leaving discovery on. Verify writes are refused, reads of existing results remain usable, and resuming the same application restores no additional or duplicate receipts. With discovery off, verify its disabled behavior. Keep all cancelled rows and registrations. The SQL downgrade refuses to discard cancellations. Never redeploy a binary that ignores existing cancellation records while contest access is open.
7. Proposed pilot pass criteria are every acknowledged receipt recoverable, no private data exposed, zero duplicate attempts from retries, zero rating events, no post-cutoff new acceptances and no unexplained 5xxs. Aim for p95 under two seconds for accepted submission and post-close room reads separately at pilot size. Record actual latency and error distributions. A failed criterion keeps the pilot closed while the cause is investigated.

Hosted tests and owner approval are outstanding. After exact-head CI and a successful hosted rehearsal, authorize unrated publication separately from any rated launch.
