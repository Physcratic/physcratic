# 0030 release and rollback

The draft has no installation, credential, provider, scheduling or public activation approval. Keep the current persistence release and protected 0029 workflow available. Complete independent review of the exact commit, tests and package digest before sealing any deployment or installation decision.

## Install with automation off

1. In the existing private owner handoff, fill `plan-0030.example.json` with the approved UTC window and evidence references. Record the approved direct endpoint, off-state public deletion and file Cron settings, zero Blob retries, restricted recovery readiness and the application erasure fence. Pause erasure, file cleanup and hold mutation during Install and Verify. Preserve the original 19 holds, other account writers and Managed Auth. Resolve known live cases before authorizing the window. Keep encrypted artifacts, requests, receipts and unfinished obligations in place. A difference from the fixed predecessor, policy or hold digest stops the script and requires independent reconciliation.
2. Use a clean Windows checkout of the independently reviewed package. Load the already approved direct owner passfile and root certificate, keeping their paths and contents private. Set `PGSSLMODE=verify-full`. Clear the conflicting libpq variables identified by the runner before connecting. Use the approved commit, manifest SHA-256 and exact private plan SHA-256 from independent review.

```powershell
$packageCommit = '<reviewed full commit>'
$manifestSha = '<independently reviewed SHA-256>'
$plan = '<absolute path to sealed 0030 plan outside the checkout>'
$planSha = '<owner-approved plan SHA-256>'
$installer = '.\scripts\account-deletion-authorization\install-0028.ps1'
& $installer -Migration 0030 -Action Install -PackageCommit $packageCommit -ManifestSha256 $manifestSha -Plan $plan -PlanSha256 $planSha
```

3. The SQL wrapper takes the existing migration advisory lock, verifies the accepted predecessor ledger, policy and hold digest, and inserts the 0030 ledger row in the same transaction as DDL. Verify from a new connection using the same package and plan. Compare the entire reported ledger row and digest, policy and hold fingerprints before releasing the writer fence. Require client TLS, `AUTOMATION_0030_COMMITTED` and `AUTOMATION_0030_VERIFIED_READ_ONLY`. If acknowledgement is lost, run Verify first. Compare the actual ledger and catalogue before deciding whether Install can be retried.

```powershell
& $installer -Migration 0030 -Action Verify -PackageCommit $packageCommit -ManifestSha256 $manifestSha -Plan $plan -PlanSha256 $planSha
```

## Grant and bind separately

1. Qualify Drive and two independent keys using the [custody checklist](DRIVE_CUSTODY.md). Verify the effective identities before enabling any binding. The legacy eraser and operator keep their current privileges. The additional roles are `physcratic_account_custody` and `physcratic_account_file_worker`. Provision restricted SQL-created `LOGIN NOINHERIT` roles without broad membership or table grants. Use the reviewed Neon credential initialization and final reset procedure under a separate approval. Verify fresh authentication and any exact provider-managed administrative edge. Keep credentials unbound until the subsequent acceptance window.
2. Use the pinned [privilege SQL](privileges-0030.sql) after the disabled schema Verify. Confirm the exact sealed target and script SHA-256, the existing verify-full client configuration and the authorized window. Run first with `apply=false` and `expect_grants=false`. After separate approval for grants, use `apply=true` and `expect_grants=true`. Verify on a fresh connection with `apply=false` and `expect_grants=true`. The disabled-schema Verify purposely requires zero new grants and precedes this separate check.

```powershell
$grantFile = '.\scripts\account-deletion-authorization\privileges-0030.sql'
$grantSha = '<privilege file SHA-256 from the pinned package>'
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $grantFile).Hash.ToLowerInvariant() -cne $grantSha) { throw 'Privilege file changed' }
if ($env:PGSSLMODE -cne 'verify-full' -or !$env:PGSSLROOTCERT -or !$env:PGPASSFILE) { throw 'Load the approved TLS and passfile configuration' }
foreach ($name in 'PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS','PGPASSWORD','PGSSLNEGOTIATION') {
  if (Test-Path "Env:$name") { throw "Clear $name" }
}
$direct = 'host=ep-snowy-heart-b7c1220y.c-13.us-east-1.aws.neon.tech port=5432 dbname=neondb user=neondb_owner sslmode=verify-full gssencmode=disable connect_timeout=5'
$upSha = '<0030 migration SHA-256 from independent installation verification>'
$startUtc = '<separately approved grant window start UTC>'
$endUtc = '<separately approved grant window end UTC>'
$common = @('-X','-w','-qAt','--set=ON_ERROR_STOP=1','-d',$direct,'--set=database=neondb','--set=owner=neondb_owner',
  "--set=migration_sha=$upSha","--set=source_commit=$packageCommit","--set=window_starts=$startUtc","--set=window_ends=$endUtc",
  '--command=\conninfo')
psql @common --set=apply=false --set=expect_grants=false --file=$grantFile
# Following separate grant approval only:
psql @common --set=apply=true --set=expect_grants=true --file=$grantFile
psql @common --set=apply=false --set=expect_grants=true --file=$grantFile
```

Stop on an unexpected ACL, identity, hash, role membership, secret boundary or unconfirmed result. For a disputed grant acknowledgement, compare both read-only privilege states before any retry.

## Protected acceptance and later activation

Reuse the [protected acceptance runbook](protected-acceptance.md) with the same isolation and control-account invariants. In a separately approved protected exact-head deployment, prove ordinary deletion and same-tab receipt recovery without operator action, including an expired scope and a fresh custody generation. Prove an independently verified exceptional case with one admin and an unverified account flag. Prove app denial of direct custody and file-worker capabilities. Exercise one synthetic queued path and one synthetic held path, exact retained publication rights and persistence of the unrelated control account. Verify external matching and all 19 original hold generations. Users can use the support channel while qualification is pending.

Confirm Vercel's actual effective Function limit and included job, compute and Blob usage before adding one daily invocation. The route allows 60 seconds. It starts at most 25 jobs in the first 20 seconds by default. `ACCOUNT_DELETION_FILE_CRON_MAX_JOBS` accepts 1 to 100. `ACCOUNT_DELETION_FILE_CRON_BUDGET_SECONDS` accepts 1 to 30 and leaves time for the last job to settle. Plan using measured queue backlog and time per job. Review pending and held work daily and escalate deadlines through the existing support process. Keep file Cron unconfigured and off until approved. [Vercel duration](https://vercel.com/docs/functions/configuring-functions/duration) [Cron usage](https://vercel.com/docs/cron-jobs/usage-and-pricing)

## Stop or return to the protected manual channel

Suspend automated admissions and the scheduled worker under separate approval. Preserve the deployed persistence service. Use the unchanged protected 0029 channel on the same verified schema and legacy grants. A held or uncertain operation remains an obligation. Preserve all ciphertext, exact versions, permits, receipts and outbox records. A timed-out HTTP response does not settle a database commit or a provider write. Independently reconcile both before accepting a retry or closing a case. Do not run a down migration or restore an unreconciled copy. For actual recovery, enforce separate isolation, full committed-write coverage and reviewed reopening authorization. [Restore rehearsal](../account-deletion-restore/README.md)
