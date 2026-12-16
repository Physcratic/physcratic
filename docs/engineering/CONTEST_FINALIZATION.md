# Local contest result finalization

For a local alpha round that ended without anyone opening the results page, an operator can finish pending ratings in one pass. The existing participant result flow remains available. This command does not start a scheduler or publish private handles.

From the repo root, with the preview stopped or running, run the following in PowerShell against the local preview database named by the project's environment file.

```powershell
$env:ARENA_ELO_ALPHA = "true"
node --env-file=.env.local --require ./tests/server-only-register.cjs --import tsx scripts/reconcile-contest-elo.ts
```

For an isolated integration environment use the disposable database's DATABASE_URL instead of loading the preview file. The runner refuses production mode and all database targets except the project’s two designated loopback targets.

A pass discovers missing results for eligible submissions in published, ended, rated alpha rounds and runs at most one chronological replay. Live and unrated rounds, empty rounds, and registered players without graded submissions create no rating events. Public handles for existing results are retained. A busy Elo lock returns exit code 2 and a later pass can retry. A failed pass rolls back its transaction. An up-to-date pass makes no rating writes.

This CLI is local operational tooling. The hosted job below is implemented but unconfigured. Production still needs approved scheduler provisioning, monitoring and bulk-load qualification. The local command uses the existing full alpha-history replay.

## Hosted scheduler preparation

The optional hosted entry is `GET /api/jobs/contest-elo`. It opens no database connection until the server release gate, scheduler gate and bearer credential pass. HEAD cannot start a job. Nothing in this checkout registers a provider schedule.

1. Before a hosted pilot, obtain explicit approval for the target deployment, database grants, environment values, scheduler and activation. Check the current schema includes the immutable contest snapshots, attempts and rating event constraints. Rehearse on a disposable database, then qualify the expected closing-minute volume on the separately approved environment.
2. Provision a private, reviewed numeric-problem registry with the server-only `PHYSCRATIC_RATED_CATALOG_JSON` setting. Leave it unset for unrated-only service. The value is an array of records with unique `arena-rated-*` IDs, title, topic, statement, whole-problem integer difficulty, internal `reviewRef` and ordered numeric parts. Each part has a unique id, label, positive integer points, finite numeric target, unit and explicit absolute and relative tolerances. See the synthetic fixture in `lib/contest-elo-job.test.ts`. Only trusted operators may supply this private config. Confirm the original content is cleared for use, the certified author assigned marks and the key was independently checked. The review reference points to the private approval record. Keep the config out of Git, logs, client bundles, public issue trackers and preview screenshots. No actual fresh content is shipped here. The three local demo problem IDs cannot be selected or played in hosted mode.
3. Enable server-only `PHYSCRATIC_RATED_CONTESTS=1` and `PHYSCRATIC_ELO_SCHEDULER=1` in the approved environment. Production ignores the local competition preview switch. Choose a random scheduler credential of at least 32 characters in `CRON_SECRET`. Use a scheduler supporting an HTTPS GET with `Authorization: Bearer <secret>`. Never put the credential in the URL. Configure only the canonical deployment and choose a frequency compatible with the provider plan and promised result delay.
4. A healthy authenticated invocation returns 200 with `up-to-date` or `replayed`. A concurrent pass reports 503 `busy` and a transaction failure reports 503 `failed`, both with Retry-After 60. Use bounded retries with jitter or allow the next scheduled tick to retry. A transaction takes one database-clock cutoff and considers only rounds already ended at that instant. It commits rating changes together. Reads in the contest room continue polling for a result. End users cannot request a hosted replay.
5. Send the scheduler's HTTP status and structured `contest-elo` metric (status and elapsed milliseconds only) to approved monitoring. Alert if two expected ticks are missing, if no successful tick occurs within the promised delay, or if repeated failures or overlap persist. Check 401 against the configured credential and 404 against both gates. Inspect the private database's lock waits and query timings for repeated 503s. The scheduled path uses a 2-second lock wait, 4-second statement timeout, 20-second cooperative replay budget, and a maximum of 100 historical rounds on a replay. If exceeded, stop automatic retries and qualify a bounded incremental replay implementation. Do not bypass that ceiling by directing participants to finalize results.
6. To pause pending work, disable the scheduler gate and suspend the schedule after operator approval. Keep receipts and snapshots intact. To resume, restore the approved config, invoke one authorized pass and confirm a second pass is up to date. For an incorrect round use organizer exclusion and verify recalculated later events before communicating a correction. Each deployment, rollback and provider change needs separate owner approval.
