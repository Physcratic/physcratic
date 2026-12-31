# Forums 0036 protected synthetic owner plan

## Decision and scope

0036 is the provisional successor for offline review. Main now owns 0035 for Practice Points. [PR #532](https://github.com/Physcratic/physcratic/pull/532) preserves the accepted schema payload and the package built for the Production-shaped baseline. [PR #539](https://github.com/Physcratic/physcratic/pull/539) integrated the offline preparation into `feature/forums` at `d4900fa0127276a9b20532e2c74fc94f423b90e5`. [Accepted PR #541](https://github.com/Physcratic/physcratic/pull/541) contains the hosted qualification binding and target-specific review package.

The disposable sequence uses the accepted 29 predecessor files plus canonical organic discovery 0034 and Practice Points 0035 from main. It then applies the established Better Auth rate-limit prerequisite and generates a synthetic 0036 Forums receipt. The 32 predecessor receipts are synthetic. Account deletion 0030, contests 0032 and 0033, and the unused Production predecessor 0023 require separate decisions. Any different target composition requires reconciliation before installation. [Numbering and verified integration](FORUMS_PHASE_6C_ACCEPTANCE.md#integrated-baseline-and-migration-order)

## Approve the target and resource budget

| Resource | Proposed boundary |
| --- | --- |
| Neon | One dedicated synthetic project named `physcratic-forums-qualification`, a fresh source branch with database `forums_qualification`, and one quarantined recovery branch with database `forums_qualification_restore`. Bind actual project, branch, direct host, pooler and database OID after authorized creation. Use PostgreSQL 18.7 for the reviewed pins. |
| Vercel | One separate protected project named `physcratic-forums-qualification`. Require project URL `physcratic-forums-qualification.vercel.app` and exact immutable system Preview hostname. Enable existing project protection for every deployment and allow only approved testers. Automatic Git deployments stay off. No Production alias or custom alias is needed. |
| Credentials and capacity | The canonical owner/operator and independent backup custodian use existing protected storage. The eight synthetic LOGINs are independently provisioned for this target. No inherited Integration or Production credentials. The app cap is 19 warm connections per process including auth. Two simultaneous instances need headroom for 38 app connections plus the operator and control lanes. Approve provider pool and role limits, test duration, endpoint wake and cost ceiling before provisioning. |
| Data and providers | Generate 65 synthetic accounts under `example.invalid`. The roster includes A, B, one unverified account, two reviewers and 60 shared-network accounts. Use private synthetic uploads only if separately approved for coverage. Email delivery, real accounts, Production-derived copies, provider credentials and existing Integration bindings stay outside this lane. |

Record the resulting IDs and evidence in a private copy of `OWNER_PLAN.example.json` from the kit. Provider-assigned IDs do not exist yet. Confirm provider capabilities and the approved budget before resource creation. Keep the existing G3 Integration lane fenced. If a dedicated project or isolated recovery compute cannot satisfy the approved limit, stop for the owner to select another isolated option.

## Build and review the offline package

From the exact reviewed checkout with the repository dependencies available:

```sh
node scripts/forums-persistence/phase-6c/qualification/materialize.mjs build/forums-6c-qualification
(cd build/forums-6c-qualification && sha256sum -c SHA256SUMS)
node --test scripts/forums-persistence/phase-6c/qualification/verify-approval.test.mjs
node --require ./tests/server-only-register.cjs --import tsx --test lib/forums.test.ts lib/forums-qualification.test.ts
python3 -B scripts/forums-persistence/phase-6c/qualification/qualify.py
```

Pass the published review ZIP as the argument to `qualify.py` to verify its manifest and exercise the extracted SQL and approval verifier. The disposable rehearsal checks the extracted fence inspector in both control and pinned mode. It signs the exact restored account scope, retains subject-linked held evidence, distinguishes the post-checkpoint external obligation from restored outbox work, and verifies an uncertain commit through a fresh read-only receipt check.

The renderer verifies the accepted 6B manifest and preserves the reviewed 6B payload bytes under the 0036 filename. It adapts the target guard and ledger contract to the fixed synthetic database. Point `baseline_source` at the exact reviewed Git commit containing the applied files. The scripts record new installation receipts in `physcratic_forums_qualification_migrations` on the synthetic database. Historical Production ledger rows, owners and timestamps stay outside the package. The fresh synthetic report pins its own 32-row digest, including the unnumbered auth prerequisite. Hosted receipt verification requires a new digest from the actual target.

On Windows, from the extracted kit directory, verify the independently pinned ZIP SHA-256 first, then verify the extracted bytes before opening `psql`.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $entries = @(Get-Content -LiteralPath '.\SHA256SUMS')
    if ($entries.Count -eq 0) { throw 'Empty checksum manifest' }
    foreach ($line in $entries) {
        if ($line -cnotmatch '^([a-f0-9]{64})  ([A-Za-z0-9_.-]+)$') { throw 'Invalid checksum entry' }
        $want = $Matches[1]
        $item = $Matches[2]
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $item).Hash.ToLowerInvariant() -cne $want) { throw "Checksum mismatch for $item" }
    }
    'FORUMS_SYNTHETIC_KIT_VERIFIED'
}
```

## Authorize the hosted operations in order

1. **Provision and isolate.** Create resources only after budget and exact names are approved. Block ingress and disable inherited provider bindings before the first connection. Verify the direct hostname, TLS, actual owner LOGIN, version, database OID and separate operator/control databases. Freeze writers and keep one pinned direct backend. A WAF hold is separate from the verified database fence. Use the kit's `inspect-fence.readonly.sql` and the [writer roster](FORUMS_PHASE_6C_ACCEPTANCE.md#fence-the-writers-under-a-future-approved-window).
2. **Build the fresh synthetic predecessor.** In the approved idle direct psql session, `\cd` to the verified kit directory. Supply `database_oid`, `baseline_source`, `plan_sha`, `recovery_sha`, `window_starts` and `window_ends` from the private approved plan. For a fresh bootstrap, the recovery pin records the approved empty starting point. An already populated target requires a separately reviewed checkpoint and composition. Run `\i Bootstrap.sql` only inside the authorized fenced window. Expect `FORUMS_SYNTHETIC_BOOTSTRAP_COMMITTED`. In a separately verified read-only session with the first two identity variables, run `\i Capture.sql`. Expect `FORUMS_SYNTHETIC_PREDECESSOR_VERIFIED` and save the resulting digest for independent approval.
3. **Install schema only.** Obtain approval of the actual accepted predecessor digest, checkpoint and package. In the fenced direct session use the same plan fields plus `predecessor_sha`, `migration_sha`, `source_commit` and `number_approval` from the accepted package and target plan. Run `\i Install.sql`. Independent `\i Verify.sql` must report `database_exposure_off=t`, the exact sole synthetic 0036 receipt and `FORUMS_0036_SCHEMA_ONLY_VERIFIED`. Retain the approval, plan and receipt in private custody.
4. **Seed and authorize the exact grant delta.** In the reviewed repo, run `node scripts/forums-persistence/phase-6c/qualification/fixtures.mjs /path/in/private-storage/fixtures.json` only into approved private storage. This creates independent random synthetic passwords and Better Auth hashes. Give testers only their own credentials. Load only the ID, email, password hash, verification and reviewer fields into the protected `fixtures` input. Set `synthetic_terms` to `2026-10-30-draft-1` at this candidate. Under the fence and the same approved variables use `\i Seed.sql` and expect `FORUMS_SYNTHETIC_FIXTURES_COMMITTED`. Separately provision the eight exact target LOGINs in `Grant.sql` with no general role inheritance. Use an authorized credential workflow approved for that provider. Once authorized, `\i Grant.sql` must commit the reviewed routine grants and the narrowly scoped auth lane. `\i VerifyGrants.sql` checks the exact post-grant catalogue, ledger, role reach and privilege contract. Reconnect from each real direct or pooled synthetic LOGIN and check its identity, permissions and server-side budget before serving.
5. **Manually deploy a protected Preview.** Verify the exact Git SHA and deployment protection before any flag change. The owner chooses a reviewed OFF build for the exact source before activating the protected test. All production and shared Integration variable scopes remain untouched. For a separately approved test, configure the variables below on the exact Preview ref, manually deploy, record the immutable URL and actual flags, and verify the exclusion matrix from a separate visitor session. Require edge denial at every excluded hostname and private route before authorized testing. Application-level 404 or a local test result does not prove provider protection. Use the [hosted acceptance matrix](FORUMS_PHASE_6C_ACCEPTANCE.md#hosted-acceptance-order-after-separate-approvals). Exercise actual pooled LOGINs, exact origins, multi-instance capacity, held evidence, private no-store projections, proof and credential revocation, real custody and fail-closed behavior. Require reviewed p95 thresholds and separate approval for any longer maintenance envelope.

When calling psql use the approved CA and protected passfile, `-Xw`, and `sslmode=verify-full` on that same connection. Load private variables from an access-controlled local record without shell history, process arguments, pasted credentials, SQL echo or shared logs. Use the idle pinned session and preserve the fence across any failure. Successful output is evidence for the next approval.

### Preview variables

| Setting | Required value |
| --- | --- |
| Vercel platform | `VERCEL=1`, both environment names `preview`, the dedicated project URL and a system immutable `VERCEL_URL`. Record exact deployed `VERCEL_GIT_COMMIT_REF` and SHA. No operator override of platform evidence. |
| Target pins | `FORUMS_QUALIFICATION_REF` and `FORUMS_QUALIFICATION_SHA` match the exact approved ref and commit. `FORUMS_QUALIFICATION_POOL_HOST` and `FORUMS_QUALIFICATION_DATABASE_OID` match the private target binding. |
| Independent credentials | `DATABASE_URL` is the auth lane. `FORUMS_QUALIFICATION_READ_URL`, `FORUMS_QUALIFICATION_MEMBER_URL`, `FORUMS_QUALIFICATION_STAFF_URL`, `FORUMS_QUALIFICATION_ISSUER_URL` and `FORUMS_QUALIFICATION_ADMISSION_URL` each use their named pooled LOGIN on the same dedicated database with only `?sslmode=verify-full`. Set an independent `BETTER_AUTH_SECRET`. The qualification auth base URL and trusted origin derive from the immutable host. Leave `BETTER_AUTH_URL` unset unless it already equals that exact origin. |
| OFF build | Keep `FORUMS_QUALIFICATION_ENABLED`, `FORUMS_ENABLED`, `FORUMS_PERSISTENT_READS` and `FORUMS_PERSISTENT_WRITES` off or absent. Keep account deletion and unrelated persistence features off. |
| Protected test build | Following approval and verified protection, enable the dedicated qualification, Forums and reads flags. Enable writes only under the separately approved synthetic test window. The application admits auth sign-in, session read and logout at the exact immutable origin. Account creation is limited to the operator seed. |

The startup LOGIN checks use one short-lived read-only connection at a time with a two-second statement budget. Admission and proof execute in separate pools, still limited to 200 ms and 350 ms respectively. Test simultaneous cold instances and recovery after an unexpected privilege is revoked before accepting hosted access.

## Recovery and teardown

1. **Capture and hold.** After writer drain, bind the source and restore identities, archived ledger and catalogue checksums, the exact verified subject, source plan, canonical scope, receipt, held and pending paths, publication rights and external obligations. Use independently recoverable authenticated encryption and existing private storage. Preserve an external arm-intent before database arming. The second founder recovers the archive and verifies the content independently. Reuse the accepted custody model and canonical bytes. [Recovery and writer control](FORUMS_PHASE_6C_ACCEPTANCE.md#qualify-recovery-before-reopening-anything)
2. **Isolate the restore before its first connection.** Qualify an operator-only recovery branch with a separate direct host. The source database on a branch restored to the checkpoint can retain its source OID. From the quarantined control database, prepare `forums_qualification_restore` with a distinct OID and connections disabled, using the reviewed disposable template-copy procedure where supported. Preserve the checkpoint and exact database object ACLs. Revoke PUBLIC and runtime database CONNECT before the first approved operator connection. Use the control and pinned fence inspections. If the provider cannot support the copy and prove isolation from creation through reconciliation, stop for a new recovery-method review.
3. **Verify independent approval before rotation or replay.** Bind the detached Ed25519 approval to the exact checkpoint, both independently verified direct bindings, original or rotated epochs and expiration. Independently pin the reviewer public key digest and approval kind. Run `node verify-approval.mjs approval.json approval.sig reviewer.pem private-pins.json` from the verified kit. Expect `FORUMS_SYNTHETIC_APPROVAL_VERIFIED` and the raw approval SHA. Preserve the original UTF-8 approval bytes for SQL. The verifier checks the signed source and successor digest and scope, source receipt, matching subject and publication rights, and each exact held, restored or externally pending path. Its input approval and custody evidence remain private.
4. **Rotate and reconcile on the pinned backend.** With the independently verified rotation approval, run `\i Recover.sql` using the actual restore OID, source OID, pre-rotation epochs, exact raw approval and approval hash. Record both new epochs and the successful fence/derived-visibility verification. Have the independent reviewer approve the exact post-rotation canonical and Forum successor scope and intent. Re-arm through the canonical process with fresh user proof or the genuine exceptional approvals. With a fresh distinct signed replay approval, run `\i Reconcile.sql` using `replay_approval`, `independent_approval_sha`, the exact `successor_plan` and fresh proof variables. It performs whole-scope erasure and obligation reconciliation in one transaction. It preserves unrelated holds and separately tracked external-pending obligations. Ordinary and exceptional lanes retain canonical guard checks. Treat missing acknowledgements as potentially committed. Run fenced read-only `\i VerifyReplay.sql` with the exact approved input to verify the existing receipt and obligations without executing erasure again. Keep the hold for any mismatch, expiry or unknown outcome.
5. **Return to OFF and close the synthetic lane.** Restore the approved complete ingress deny first. Hold writers, revoke the approved synthetic credentials and terminate their sessions within an authorized control window. Verify excluded routes, the OFF deployment, receipt integrity, and unresolved cleanup against the custody record. Disable or delete the specifically approved synthetic endpoints, deployments and test copies after retention and cleanup review. Preserve required receipts and evidence. Provider resource deletion and release of a shared fence each need owner approval.

The protected synthetic result does not change the existing restricted Production recovery policy. All retained Production copies remain quarantined. [Existing operating policy](ACCOUNT_DELETION_OPERATIONS.md#restricted-recovery-policy)

## Approvals to record

- **Resources and read-only entry** with exact intended project and target names, connected-account capacity, branch and compute budget, operator assignments and independent custody.
- **Checkpoint, fence and installation** with actual binding IDs, writer roster, hard fence mechanics, synthetic predecessor and package digests, approved window and rollback conditions.
- **Grants, protected deployment and test window** with exact LOGINs and binding candidate, tester roster, resource limits and separate read/write permissions.
- **Recovery and teardown** with isolated copy controls, independent decision on each authorized source and successor intent, external obligations and consent to retire specific synthetic resources. Public activation is a separate decision.
