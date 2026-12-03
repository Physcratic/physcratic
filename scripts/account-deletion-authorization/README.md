# Account erasure permits and independent custody

**Code and disposable qualification only.** Keep `ACCOUNT_DELETION_ENABLED` unset. Owner-approved policy, custody, operators, provider rehearsals, installation and activation are separate gates.

## Prerequisites

- Approve the exact checkout and `sha256sum -c scripts/account-deletion-authorization/PACKAGE_SHA256SUMS`. Require the reviewed 0024 Tally reference. Install 0026 separately through its [reviewed operator package](../account-deletion-0026/README.md). Verify the eraser, staff and ordinary LOGIN boundaries. The operator acting as the trusted erasure owner may issue permits. The erasure LOGIN can execute the existing gated routine. The staff LOGIN can review evidence and run leased cleanup. The scripts add no service grants.
- Keep deletion off and fence erasure entry points, old serving code and native auth deletion throughout the cutover. Require canonically installed 0026 and 0027 and the trusted routine owner. Install 0028 through the guarded procedure below. Both deletion endpoints and the case operator require the 0028 schema.
- Before service activation, approve a restricted encrypted case location recoverable independently of PostgreSQL, named primary and backup custodians, access controls and retention. Generate a fresh random 32-byte binary key per case using the existing approved key store. Preserve an independently recoverable key copy in separate restricted custody. The encrypted case carries minimal identifiers and obligations. Keep key bytes, password, session and request tokens outside the case file, command line, transcripts and repository.

## Install custody hardening while deletion is off

Keep `ACCOUNT_DELETION_ENABLED` and `PERSONAL_COMPLETIONS_ENABLED` unset, service LOGINs unbound and the upload, cleanup, erasure and DDL fences active throughout. Verify the serving and candidate configuration. Keep `VERCEL_BLOB_RETRIES=0` on the reviewed candidate before opening upgraded-schema uploads. Preserve every unresolved upload marker.

### Off-state recovery prerequisite

Preapprove rollback by transaction abort and repair forward after any committed step. Record the exact current pre-DDL recovery point under the writer fence and demonstrate recovery with access closed. A six-hour Neon history window requires an explicit abort margin and a verified usable point. Preserve existing snapshots and branches. The older copies are historical recovery assets. If the existing Neon project cannot provide a proved first-connection fence, only an independently approved and rehearsed encrypted export to existing offline custody can substitute for the recovery point. Record the production recovery sequence, data-loss limit, role and ACL recovery evidence, and reopen authority before cutover. Verify that the approved point covers all prior erasures and unresolved obligations. If any are missing, require a separately qualified reconciliation path before relying on the point. Live replay of post-checkpoint erasures remains a separate activation gate.

### Install and independently verify 0026

Follow the [0026 target and plan procedure](../account-deletion-0026/README.md#owner-cutover-with-deletion-off). On the verified direct connection, run `Inspect` with the checksum-pinned draft. Review the predecessor ledger, held inventory and both reported digests. Obtain independent approval of the finished plan, its checksum and installation window before `Install`.

```powershell
$uploadInstaller = '.\scripts\account-deletion-0026\install.ps1'
$uploadPackage = @{ PackageCommit=$ApprovedPackageCommit; ManifestSha256=$Approved0026Manifest }
& $uploadInstaller -Action Inspect @uploadPackage -Plan $Draft0026Plan -PlanSha256 $Draft0026PlanSha
& $uploadInstaller -Action Install @uploadPackage -Plan $Approved0026Plan -PlanSha256 $Approved0026PlanSha
& $uploadInstaller -Action Verify @uploadPackage -Plan $Approved0026Plan -PlanSha256 $Approved0026PlanSha
```

Run `Verify` from an independent connection while the original fence and inventory are intact. Proceed to 0027 only after it confirms the exact committed row, acknowledgement grant and held-path backfill. If the install outcome is uncertain, keep the fence and verify before considering a retry.

### Install and independently verify canonical 0027

The canonical 0027 SHA-256 is `de7fa4287c32f05c5c636be537ff1b09fa9d8f1df50e0d881d63906479c8f0e4`. Use the existing PowerShell launcher with `-Migration 0027`. The #284 replacement was review evidence only.

Use the same private direct-target fields documented for 0028 below. Add `completionsOff: true` and `writerFenceEvidence`. For `Inspect`, provide the authority reference for the inspection in `ownerApproval` and checksum the draft. Capture the full predecessor ledger and the routine ACL digest with 0026 verified. Independently approve those outputs, the approved window and actual installation authorization. Record `ledgerSha256` and `routineAclSha256` in the installation plan and approve its new checksum. The ACL digest pins the owner, raw ACL, security mode and function settings of the eraser, request opener and upload acknowledgement. Keep both plans and the audit output outside Git.

```powershell
$authorizationInstaller = '.\scripts\account-deletion-authorization\install-0028.ps1'
$package = @{ PackageCommit=$ApprovedPackageCommit; ManifestSha256=$ApprovedAuthorizationManifest }
& $authorizationInstaller -Migration 0027 -Action Inspect @package -Plan $Draft0027Plan -PlanSha256 $Draft0027PlanSha
& $authorizationInstaller -Migration 0027 -Action Install @package -Plan $Approved0027Plan -PlanSha256 $Approved0027PlanSha
& $authorizationInstaller -Migration 0027 -Action Verify @package -Plan $Approved0027Plan -PlanSha256 $Approved0027PlanSha
```

The installer extracts the single outer transaction from the checksum-verified migration. The common migration lock, DDL, catalogue and ACL assertions, and ledger recording share one transaction. Require `AUTHORIZATION_0027_VERIFIED` from an independent connection before advancing. After a lost acknowledgement use `Verify` first. Preserve the approved plan and halt if commit status cannot be established. The final digest on a successful 0027 verification is the full predecessor ledger for 0028. Use it after review in the distinct 0028 plan.

### Install and independently verify 0028

Before 0028, independently inventory pending requests, active and revoked permit digests, receipts, held uploads and external records. Preserve the exact restricted evidence without copying case data into the repo. Treat uncertain legacy outcomes as uncertain. A duplicate non-null receipt digest stops installation and requires independent adjudication without deleting or relabeling evidence to make the upgrade pass.

Use a clean exact checkout and a private checksum-approved JSON plan with `endpoint`, `port`, `database`, `loginRole`, `migrationOwner`, `serverVersion`, `ledgerSha256`, `endpointEvidence`, `ownerApproval`, `recoveryEvidence`, `erasureFenceEvidence`, `legacyCaseReviewEvidence`, `deletionOff: true`, and `windowEndsUtc` in UTC. The approved ledger hash is the SHA-256 of the UTF-8 PostgreSQL JSONB array of complete ledger rows sorted by ID, with the session time zone set to UTC and excluding exactly `0028_account_deletion_custody`. Read it through the separately approved ledger inspection. Use the established direct connection, password file, trusted CA and `PGSSLMODE=verify-full`.

```powershell
$package = @{
    PackageCommit = $ApprovedPackageCommit
    ManifestSha256 = $ApprovedAuthorizationManifest
    Plan = $ApprovedPrivatePlan
    PlanSha256 = $ApprovedPrivatePlanSha256
}
& .\scripts\account-deletion-authorization\install-0028.ps1 -Action Install @package
& .\scripts\account-deletion-authorization\install-0028.ps1 -Action Verify @package
```

The wrapper verifies the original migration bytes before extracting the single outer transaction. The DDL, assertions and ledger row commit together under the common migration lock. After any lost acknowledgement, use `Verify` on the approved target before considering a retry. An already recorded install is refused. Issue no new grants through this package. The fence function carries an explicit 0028 catalogue marker so both app services and the operator reject the intermediate schema and the superseded test schema. Function signatures, bodies, access and cleanup contracts match the reviewed hardening.

Require `CUSTODY_0028_VERIFIED` from an independent connection, confirm the actual ordinary LOGIN and narrow 0026 grant, attest the final catalogue and flags, and reopen only approved compatible non-erasure writers. Service credentials, custody, Tally acceptance, live erasure recovery and public activation are separate approvals. The Account deletion recovery workflow runs `bash scripts/account-deletion-authorization/install-0027-local.test.sh`. It uses PostgreSQL 18.7 on a networkless container and checks the required client TLS arguments. The existing 0026 rehearsal supplies direct and proxy TLS evidence.

0028 retains every legacy request, permit digest, expiry, revoked digest, receipt, cleanup job and upload hold. Its new epoch and scope make existing 0027 permits stale. Keep old intent files and legacy receipt evidence in restricted custody, including unresolved Tally and Blob dispositions. A legacy receipt can still be recovered with its existing receipt token. Treat it as evidence of the old transaction and its recorded file state. Independently establish custody, external and retained-copy dispositions. An absent or expired receipt calls for independent reconciliation.

Review an outstanding legacy case and explicitly revoke its exact stale permit with `-Action DisarmLegacy -IntentSha256 $ReviewedLegacyDigest` and the verified case parameters below. This action can only revoke. Obtain fresh user proof and a new independently recovered encrypted intent with the current scope before arming. For an unarmed legacy request, review and record fresh evidence against the current scope. Use an independently approved recovery procedure for legacy risks that cannot satisfy the new record contract. Keep those targets isolated.

## Prepare and use a permit

1. Have the verified subject open a request in Settings using fresh proof. Use the opaque review reference from the response. Verify authority and exact stable subject before reviewing publication and mixed evidence, and complete the required independent approvals before recording scope. Keep subject verification and provider bindings in the restricted case workflow.
2. Use PowerShell 7, Node 22 and psql with the approved direct endpoint, trusted CA and existing `PGPASSFILE`. Share no credentials. The operator command forces client `verify-full`. On the approved target, call `ReviewScope` to obtain the stable subject fingerprint, verified address digest and recorded award IDs. Independently verify Tally on the approved form and downstream copies, including submissions without awards. Produce a restricted JSON review with those exact fingerprints, a named evidence `reference`, and `submissions` entries with `id`, `kind` (`awarded` or `unawarded`) and `dispositionRef`. Use an empty array only after verifying an empty match. Unresolved identity matching or incomplete evidence requires review before issuing a permit. Pending, verified dispositions stay pending in custody. Fence changes to external matches during the handoff or re-review and record them before proceeding.
3. Record the intent. The scope includes exact revision and evidence decisions, registered paths, held state and each reservation's digest. The helper creates a fresh authenticated encrypted file, flushes it and reads it back. Failure produces no permit. Back up the encrypted bytes independently of the database. Before arming, the backup custodian must retrieve and decrypt that copy using the independently recovered key, verify the case against the scope and communicate the exact verified digest. The issuer relies on this custody decision. The database can enforce the pinned digest and current scope.
4. Arm only the verified case. Confirm the same digest from the recovered copy. The SQL rechecks subject, scope and expiry, and the trusted role is the only issuer. Have the subject sign in again if needed and retry in the original tab. The guarded eraser requires fresh proof and a current permit. It writes the matching receipt and consumes the request in the same transaction as erasure and outbox creation. If scope changes, keep the record, disarm the exact digest and review a fresh intent.

```powershell
# Fill these from separately reviewed private evidence, then keep the case files outside the repository.
$case = @{
    Endpoint = $ApprovedDirectHost
    Port = $ApprovedPort
    Database = $ApprovedDatabase
    Login = $ApprovedOperatorLogin
    Owner = $ApprovedEraserOwner
    ServerVersion = $ApprovedServerVersion
    CaseId = $VerifiedCaseId
}
$operator = '.\scripts\account-deletion-authorization\operate.ps1'
& $operator -Action ReviewScope @case
& $operator -Action RecordIntent @case -IntentFile $NewEncryptedFile -KeyFile $PrimaryKeyFile -TallyReviewFile $ReviewedTallyFile

# The backup custodian runs this against the independently retrieved bytes and key.
node scripts/account-deletion-authorization/case-record.mjs verify $RecoveredCaseFile $RecoveredKeyFile $RecordedDigest

# Run only after independent read-back and approval. Use the digest from that custodian.
$recovered = @{IntentFile=$RecoveredCaseFile; KeyFile=$RecoveredKeyFile; IntentSha256=$IndependentlyVerifiedDigest}
& $operator -Action Arm @case @recovered
& $operator -Action Status @case @recovered
```

Preserve ciphertext and status history through lost arming or erasure acknowledgements. `Status` checks receipts first. It uses the trusted scope routine only for an otherwise current permit and checks the locked request and deadlines again before reporting a match.

| Status | Meaning |
| --- | --- |
| `ERASURE_RECEIPT_PRESENT` | The verified source has a matching unexpired receipt and the account, credentials and sessions are absent. Track Tally, file and retained-copy obligations separately. |
| `RECEIPT_REQUIRES_RECONCILIATION` | A receipt exists but its digest, expiry or account state requires independent reconciliation. |
| `ARM_MATCH` | The retained intent, stored permit and current database scope agreed at inspection. Execution still requires fresh proof and rechecks the permit. |
| `ARM_SCOPE_STALE` | The recorded subject or scope differs. An upload hold change or restored permit epoch rotation can cause this. Preserve the intent, disarm the exact digest and review fresh scope. |
| `ARM_EXPIRED` or `ARM_REVOKED` | The matching permit expired or the exact digest was revoked. |
| `DIFFERENT_INTENT` or `REQUEST_PRESENT_UNARMED` | The request currently has another permit or has no arm. |
| `OUTCOME_UNKNOWN` or a failed command | A matching outcome could not be confirmed. Failed or contended scope inspection exits unsuccessfully. Preserve the intent and retry inspection or obtain independent reconciliation. |

An exact `Disarm` records revocation in the database. Confirm its outcome before replacing the permit. Never clear a hold based on object presence, absence or age. The [disposable PowerShell and PostgreSQL regression](status-local.test.sh) exercises the status flow over verified loopback TLS.

## Restore and release boundary

Restore only to an isolated copy with service and worker access closed, including old aliases and credentials. Before reconnecting any erasure LOGIN, use the trusted owner to run `SELECT public.account_deletion_fence_restored_permits();` on the reviewed 0028 restore target and record its returned epoch in the independent recovery approval. Any restored or previously recorded permit from the old epoch is stale. An intermediate 0027 checkpoint stays isolated and requires 0028 and a fresh fence before reconciliation. A 0026 checkpoint may use the reviewed isolated replay and needs both migrations and a fresh fence before reconnecting services. Preserve all potentially committed requests and independently authorize reconciliation of each exact subject. The [synthetic restore rehearsal](../account-deletion-restore/README.md) exercises the boundary and is limited to disposable Docker targets.

The owner must approve actual independent storage and key recovery, named operators and reviewers, privacy and retention terms, real provider/Tally rehearsals, and a restore procedure with the actual provider access closed until independent verification. None of the synthetic outcomes attests physical backup expiry, unknown upload completion or live custody. Reopen only after the approved reconciliation confirms erased subjects and revived credentials are absent, B and other unaffected accounts are preserved, held and external obligations survive, and any later evidence restrictions or disposal decisions carry forward. Keep any unresolved recovery target isolated.

## Rehearse against the existing private staging store

Use the existing read-write token for `physcratic-authoring-staging` only. Confirm the store is private and Preview-only and has included usage headroom. The runner checks the embedded ID `3XHvtHs2UM4ZFD5d` exactly before starting. Its masked prompt keeps the credential out of command history, fixture files and command arguments. The patched fixture and provider probe use `PHASE5B_BLOB_TOKEN`. Only the filtered loopback app child gets the SDK's `BLOB_READ_WRITE_TOKEN` binding. The Vercel project configuration stays unchanged.

From Windows PowerShell 5.1, run the launcher in the reviewed worktree. Reuse the original native-kit checkout, its existing dependencies and its unchanged native runner. The reviewed worktree needs the same dependencies, which can be reused via a directory junction. Keep the original Windows fixture and checkpoint on 55439.

```powershell
& .\scripts\account-deletion-authorization\rehearse-blob.ps1 `
    -NativeCheckout (Read-Host 'Original clean native-kit checkout') `
    -NativeRunner (Read-Host 'Path to the existing Invoke-Phase5bNative.ps1')
```

The launcher builds the disposable database on `127.0.0.1:55440`, uploads the three exact synthetic fixture objects, and starts the original pinned app on `127.0.0.1:3318`. The synthetic sign-in, private proxy, origin probes and one eligible leased cleanup run automatically. Expect `BLOB_FIXTURES_READY`, `APP_ACCESS_VERIFIED_BEFORE`, the four origin probe results, `HELD_JOB_AND_RECEIPT_UNCHANGED`, `APP_ACCESS_VERIFIED_AFTER`, `TERMINAL_ACKNOWLEDGED_HELD_PENDING` and `BLOB_REHEARSAL_PASSED`. The launcher stops the app and keeps the separate fixture cluster and evidence. Keep `blob-fixtures.json` private.

An unexpected provider response, including a lost acknowledgement, stops the pass. Preserve the fixture and reconcile the exact object and job before any retry. Successful execution leaves the unrelated synthetic control object and the held obligation intact. Qualification covers the author and legacy solution-evidence binding using the store token. Preview OIDC and any other store bindings require their own evidence.

### Exceptional requester without recoverable account proof

This draft adds a separate 0029 route for an independently verified requester who cannot complete ordinary account recovery. Production use requires independent review, a separately approved forward migration and controlled acceptance. The ordinary route continues to require the requester's own fresh proof. Two founders, each with a different current admin account, must independently review the exceptional request. Neither may be the subject. The operator API records approvals only. Execution is an owner-only direct connection action through the common eraser.

1. Record private references for independent verification of identity against the immutable account subject, the requester's explicit erasure instruction, failed ordinary recovery and the independent review. Withhold deletion if ownership, identity, exact subject, intent or independent custody is uncertain. Never accept display name or control of an unverified contact address as sufficient. Use the existing support route and original intake deadline. Store case evidence privately, with the approved retention limits.
2. Maintain the reviewed authority reference record as private JSON. The fields are `kind` set to `account-deletion-exception-authority-v1`, `subject`, `subjectFingerprint`, `emailSha256`, `verifiedAtUtc`, `identityRef`, `intentRef`, `ordinaryRecoveryRef` and `independentReviewRef`. Both founders record independent exact identity and explicit instruction against the stable subject fingerprint and current database email digest from the trusted `account_deletion_scope` function. The recorded verification time starts the 24-hour authority window. Reusing an expired record cannot reset the window. Check the original private evidence and recovered bytes before either approval. Pass this exact file to `operate.ps1 -Action OpenException -ExceptionAuthorityFile <file>` alongside the established approved direct-target arguments. Keep the returned case ID. An uncertain retry with the same case evidence retrieves the existing live request without extending it. Reconcile authority and existing cases first if a commit is uncertain. Expired or ambiguous authority requires fresh independent review.
3. Use `ReviewScope`, the existing evidence and manual Tally review, and `RecordIntent -CaseId <id> -ExceptionAuthorityFile <same file>` with the normal key, intent and Tally arguments. Independently retrieve and verify the encrypted case and separate key against the exact authority file and scope. Use the existing `Arm` command only after that read-back. Choose an expiry within the case's original 24-hour window and the operator's authorization window.
4. From separate signed-in accounts and private devices, each reviewer uses the existing operator API client and a fresh sign-in and current own password. POST to `/api/admin/account-deletion` with the existing password wrapper, action `approve-exception` and payload `{"id":"<case id>","intentSha256":"<recovered case digest>","accessPurpose":"<case-specific review reason>"}`. Keep credentials and session material out of logs. Record the two approval acknowledgements in private custody. Duplicate approval from the same account never advances the count. A new digest requires both reviews again. A staff appointment change invalidates its approval, including revocation followed by reappointment. Disarm and seal a new intent before both reviewers approve again. Independently verify both accounts' roles before execution. If the app's operator route is off, stop.
5. Use `Status` and require `ARM_MATCH`. `ARM_AWAITING_CURRENT_INDEPENDENT_APPROVALS` means the exact live permit still lacks two current approved reviewers. After confirming current authority, separate execution approval and custody, use `operate.ps1 -Action ExecuteException -CaseId <id> -IntentFile <file> -KeyFile <key> -IntentSha256 <digest>` with the established connection arguments. Keep the receipt in the private case and report actual live, file and external status separately.
6. On interruption or an uncertain result, retain the sealed evidence and use receipt-first `Status` with the exact digest. A current receipt with absent authentication records proves the committed database outcome. Pending file cleanup and Tally dispositions remain separately tracked. An expired, missing, stale or inconsistent receipt requires reconciliation. Never use a different subject or create a substitute approval to deal with uncertainty. As with ordinary erasure, a restored database stays closed until exact independent reconciliation and permit fencing have passed. The existing 0028 disposable restore package remains pinned to that contract. It does not qualify reopening a 0029 target.

### Install 0029 with deletion off

Install the approved policy and obtain its `POLICY_VERIFIED_READ_ONLY` output on the accepted 0028 catalogue first. Reuse the accepted ledger and copy its installed policy-row fingerprint into [the private 0029 plan](plan-0029.example.json). Evidence references identify the direct binding, already accepted recovery boundary, empty erasure and legacy state, compatible off-state serving deployment and independent witness. Recheck the flags, unbound credentials and upload fence immediately before execution. Use a quiet author-upload window and preserve all 19 original hold generations. Keep Integration frozen.

Use a clean reviewed checkout exact to the package commit. Hash the raw plan and request approval of the package commit, whole manifest, plan digest, fixed Production target, migration SHA-256 and actual UTC window. Review the full pinned files during the approval. The installer verifies the accepted 0028 ledger row and predecessor hash, exact policy-row digest and intervals, empty erasure state, scoped effective-role contract and 19 hold count. The migration and 0029 ledger INSERT commit in one transaction under the existing advisory lock. The catalogue, routine ACLs, hold inventory digest and exact ledger row are checked. No role grant, deletion or policy change is part of this installation.

~~~powershell
# In the clean exact repository checkout. Use the reviewed CA and protected owner passfile.
$env:PGSSLMODE = 'verify-full'
$Review = @{
    Migration = '0029'
    PackageCommit = '<approved exact git commit>'
    ManifestSha256 = '<approved manifest SHA-256>'
    Plan = 'C:\Physcratic\private\account-deletion\approved-0029.json'
    PlanSha256 = '<approved exact plan SHA-256>'
}
if ((Get-FileHash -LiteralPath $Review.Plan).Hash.ToLowerInvariant() -cne $Review.PlanSha256) { throw 'Wrong plan bytes' }
$Installer = '.\scripts\account-deletion-authorization\install-0028.ps1'
$Private = Split-Path -Parent $Review.Plan
& $Installer @Review -Action Install | Tee-Object -FilePath (Join-Path $Private 'install-0029.txt')
& $Installer @Review -Action Verify | Tee-Object -FilePath (Join-Path $Private 'verify-0029.txt')
~~~

Run each line in sequence only within its approval scope. Verify client TLS from conninfo, `EXCEPTION_0029_COMMITTED` and `EXCEPTION_0029_VERIFIED_READ_ONLY` on a fresh connection. Akhtar compares the exact ledger row, full ledger fingerprint, policy fingerprint and hold fingerprint across both outputs and the private before inventory. If Install is interrupted, run only Verify and reconcile privately. Never retry an uncertain install. After 0029, the earlier policy package's 0028 catalogue pin will fail by design. Verify policy continuity using the 0029 postflight before hosted tests begin. Any later target drift needs separate review. A restored 0029 database stays quarantined pending independently approved reconciliation.
