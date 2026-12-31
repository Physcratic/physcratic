# Forums Phase 6C protected qualification

## Integrated baseline and migration order

Phase 6B integrated into `feature/forums` on 20 December 2026 as `32b91b024c658162eeb63a9244129553cad02338`. Its ordered parents are `f882922de27d01d106d6ba59bfa5f73115ffdc1a` and accepted head `3984467dd0b707e6ebf8ce2dbfc6df66c5ed5106`. The tree is exactly `57d2857157ed2b21a4b68686983adeb851fcf6f5`. All three applicable CI jobs passed. GitHub reported zero deployments for the integrated commit. [PR #532](https://github.com/Physcratic/physcratic/pull/532) [Exact-head CI](https://github.com/Physcratic/physcratic/actions/runs/50590638755)

Main at `e77e0205c097f20af6f82003fb45bbd725834464` owns 0034 for organic discovery and 0035 for Practice Points. Forums previously proposed 0035. **0036 is the provisional Forums successor for offline review.** The active synthetic package uses copies of the two upstream migration pairs with the exact main bytes. Open #344 still claims 0030 and #495 and #519 claim 0032–0033. The Git source inventory makes no claim about installed hosted receipts. [Practice Points #552](https://github.com/Physcratic/physcratic/pull/552) [Account deletion #344](https://github.com/Physcratic/physcratic/pull/344) [Contest #519](https://github.com/Physcratic/physcratic/pull/519)

The accepted Phase 6B ZIP hashes to `502efdc6be4f949b1cfe0765627d987ca6f1be24a8c68cdc17f2f678dd4ec0e7`. Its SQL payload hashes to `06713f3cdabdd400e70eb3a2c4b90b7d3aba2183ea11295ac05edee9f3316bd4`. It is pinned to the owner-accepted 29-row Production predecessor and a Production-named ledger. A synthetic database needs its own genuine installation receipts, catalogue evidence and target-specific verifier pins. Re-review the composition if 0030, 0032, 0033, 0034 or any other additional migration is present. Preserve the accepted artifact and canonical packages. [Accepted Phase 6B ZIP](https://github.com/Physcratic/operator-downloads/raw/0d87d4845963b5dd7e5ebc7f98b70dff90299a22/physcratic-forums-phase-6b-review.zip)

## Select and prepare the protected target

Use an independently isolated synthetic lane on existing nonproduction capacity if the owner confirms the isolation and included usage. Record the exact Neon project, branch and database OID, approved direct TLS operator binding, pooled serving endpoint, Vercel project and Preview ref, deployment protection and every alias. Give the lane its own credentials, auth secret, approved tester roster and synthetic records. Require all Forum flags off or absent through setup. Keep private record and password file references in approved custody.

The historical reuse candidate is the protected `physcratic-integration` Preview and Neon branch `br-solitary-thunder-b7h5q79t` at endpoint `ep-green-waterfall-b7qaw260`. Its last accepted inventory covered 0001–0006, 0017 and 0025, and its firewall was restored to all-path Deny. This evidence predates Phase 6C and establishes only eight migrations. The other 21 files in the replay manifest are a source comparison set. A fresh target inspection must establish actual dependencies before any delta is proposed. Keep the shared G3 fence closed and preserve its fixtures. If the owner cannot identify a separate approved lane, continue with the disposable target until capacity and isolation are approved. [Prior Integration evidence](CONTROLLED_PERSISTENCE_HOSTED.md)

The checked-in persistence gate requires the exact local listener, database name pattern and role bindings, and rejects Vercel. A separate hosted binding review must pin the approved host, proxy source, protected ingress, synthetic endpoints and restricted identities before any hosted persistence test. App flags and firewall controls are independent of the database audit. [Gate source](../../lib/forums-gate.ts)

### Rehearse offline

From the repository root with the existing Node dependencies and local `postgres:18.7-alpine` image:

```sh
sha256sum -c scripts/forums-persistence/phase-6c/PACKAGE_SHA256SUMS
sha256sum -c scripts/forums-persistence/phase-6c/SYNTHETIC_PREDECESSORS_SHA256SUMS
python3 -B scripts/forums-persistence/phase-6c/qualify-fence.py
```

Expect `FORUMS_6C_SYNTHETIC_PREDECESSOR_READY` and `FORUMS_6C_FENCE_QUALIFIED`. The disposable rehearsal reconstructs the schema from the reviewed pre-authoring fixture and 31 exact numbered SQL files. It records new synthetic ledger receipts in the same transactions as the local DDL and creates a sealed local recovery copy. It uses no Production records, credentials or historical ledger rows. It checks wrong identity, PUBLIC and inherited CONNECT, denial before and after opening the operator ingress, a live peer, a prepared transaction and the successful pinned fence. The container is removed at completion.

The extracted synthetic successor uses 32 predecessor rows including the unnumbered auth prerequisite. The original 6B SQL bytes and manifest are unchanged. The synthetic installer and verifier use 0036 for collision detection and receipt identity. Disposable negatives cover 0034 and 0035 checksum or relevant catalogue drift, an occupied 0036 prefix, and a competing receipt after installation. Exact recovery verifies deletion of the subject's five Practice Points records and preservation of the independent account's records. This evidence applies to the isolated synthetic composition. A target with further predecessors still needs a reviewed target-specific plan.

## Fence the writers under a future approved window

1. **Freeze ingress and enumerate writers.** Preserve the G3 hold. For the approved target, record all serving deployments and aliases, direct and pooled callers, app and Better Auth writes, Forum member and staff writes, admission and issuer services, moderation, proof pruning, schedulers, background jobs, cleanup/provider work and manual or maintenance logins. Each owner records the stop and drain evidence for their lane. A WAF denial or application flag alone leaves direct writers unaccounted for.
2. **Establish and prove the database fence.** With approval, acquire one pinned direct operator connection while admission is still restricted to the operator. Use an authorized connection to a different database in the same cluster to establish the database hard fence. The accepted installer and maintenance path require `datallowconn=false`, no other backends and no prepared transactions. Deny new direct and pooled connections, then verify that the pinned backend alone remains. Reconcile any prepared transaction with its owner before deciding its outcome. PostgreSQL refuses disabling connections from inside the target database. If the provider cannot enforce and verify the reviewed fence, stop for review of a supported equivalent.
3. **Preserve the fence through verification.** Use the existing pinned connection for bounded writes and rollback checks. A dropped connection invalidates that proof. Reconcile the ledger or exact receipt through authorized operator-only ingress while the broader hold remains active. Reopening requires an independent decision after outcomes and obligations agree.

### Obtain the read-only PostgreSQL proof

Only after an approved window, copy [the inspection plan](../../scripts/forums-persistence/phase-6c/FENCE_INSPECTION_PLAN.example.json) into the private release record and fill it from verified provider records. Use `control` from a different database in the same cluster before the first restored connection. Use `pinned` from the target's approved operator LOGIN. The inspector is read-only. Establishing the actual fence is a separately authorized operator action.

From the repository root, open an approved direct psql session in Windows PowerShell using the existing CA and protected password file:

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $plan = Get-Content -Raw -LiteralPath (Read-Host 'Full path to the approved fence inspection plan') | ConvertFrom-Json
    foreach ($name in 'PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS','PGPASSWORD','PGSSLNEGOTIATION') {
        if (Test-Path -LiteralPath "Env:$name") { throw "Clear $name in this shell." }
    }
    foreach ($name in 'PGSSLROOTCERT','PGPASSFILE') {
        $path = [Environment]::GetEnvironmentVariable($name,'Process')
        if (!$path -or !(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Use the approved $name file." }
    }
    if ($plan.Mode -cnotin @('control','pinned') -or
        $plan.Host -cnotmatch '^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$' -or
        $plan.Host -match '(?:^|[.-])pooler(?:[.-]|$)' -or
        [string]$plan.Port -notmatch '^\d{1,5}$' -or [int]$plan.Port -lt 1 -or [int]$plan.Port -gt 65535 -or
        [string]$plan.TargetOid -notmatch '^[1-9]\d{0,9}$' -or
        [string]$plan.ServerVersion -notmatch '^18\d{4}$') { throw 'Invalid approved inspection binding.' }
    foreach ($value in $plan.InspectionDatabase,$plan.InspectionLogin,$plan.TargetDatabase,$plan.TargetOwner) {
        if ([string]$value -cnotmatch '^[A-Za-z0-9_-]{1,63}$') { throw 'Invalid approved database or LOGIN.' }
    }
    $conn = "host=$($plan.Host) port=$($plan.Port) dbname=$($plan.InspectionDatabase) user=$($plan.InspectionLogin) sslmode=verify-full gssencmode=disable connect_timeout=5"
    $psqlArgs = @('-Xw','--dbname',$conn,'-v',"mode=$($plan.Mode)",
        '-v',"inspection_db=$($plan.InspectionDatabase)",'-v',"inspection_login=$($plan.InspectionLogin)",
        '-v',"target_db=$($plan.TargetDatabase)",'-v',"target_oid=$($plan.TargetOid)",
        '-v',"target_owner=$($plan.TargetOwner)",'-v',"version=$($plan.ServerVersion)")
    & psql.exe @psqlArgs
    if ($LASTEXITCODE -ne 0) { throw 'Inspection session failed.' }
}
```

Within the session, use `\conninfo` to record the same-connection target and TLS. In pinned mode keep the session open while the separate control operator applies and drains the approved fence. From the idle psql prompt run:

```text
\i scripts/forums-persistence/phase-6c/inspect-fence.readonly.sql
```

Require false `permits_new_connections`, zero `other_backends`, zero `prepared_transactions`, and `FORUMS_6C_DATABASE_FENCE_VERIFIED`. In control mode also require zero `outside_owner_connect_logins`. Record authorized bootstrap and provider administrator reach separately. SQL cannot prove provider access, endpoint isolation or custody. On failure or connection loss stop with the hold in place. If psql remains open with an aborted transaction, roll it back before gathering a new independent result.

## Qualify recovery before reopening anything

1. **Pin the checkpoint and custody record.** Bind checkpoint ID, ledger and catalogue hashes, source and restored identities, committed-write coverage, both epochs, reviewed scopes, exact intents and receipt/cleanup evidence. Independently verify that the backup founder can recover the encrypted archive and keys from existing private storage. Keep the outlined authorizations separate from the files. Persist the external arm-intent record before attempting any database arming.
2. **Keep the restore inaccessible from its creation.** Prove project/branch/endpoint and provider isolation before the first restored connection. Review org administrators, credentials, Auth, direct and pooled bindings, deployments, aliases, workers, held uploads and rollback-surviving obligations. Run the control mode inspection from the separate approved database. Establish only the approved operator ingress for the first restored connection and then verify the exclusive pinned fence.
3. **Qualify exact reconciliation.** Reuse the canonical recovery contracts and accepted Phase 5 isolated evidence. A reviewed installed-schema adapter must bind the recovered checkpoint, exact independently approved successor scope and source intent, and the actual direct connection. Rotate both epochs, reconcile the whole scope atomically, and verify exact receipts, added post-checkpoint obligations and surviving holds. Qualify derived visibility through the fenced owner repair. Require refusal on changed scope, missing independent approval and unaccounted pending work. Treat lost arming or erasure acknowledgements as potentially committed and reconcile before any retry. Preserve post-checkpoint obligations and mixed-subject evidence under independent custody.
4. **Reconcile reopening separately.** Compare retained rights, pending cleanup, receipts, visibility counts, ACLs and the full committed-write coverage. The existing restricted Production policy keeps retained copies quarantined and serves only the verified intact source. Synthetic qualification cannot authorize Production restoration or reopening. [Canonical operating policy](ACCOUNT_DELETION_OPERATIONS.md#restricted-recovery-policy) [Phase 5 recovery evidence](FORUMS_PHASE_5_QUALIFICATION.md#whole-scope-erasure-and-recovery)

## Hosted acceptance order after separate approvals

| Stage | Scope and pass condition |
| --- | --- |
| Schema only, exposure OFF | Require fresh target provenance, real ledger receipts, verified key and a reviewed target-bound package. Use the accepted installer and independent verifier pattern. Record `database_exposure_off=t` and the exact receipt before any runtime grants. Confirm effective build and runtime `FORUMS_ENABLED`, `FORUMS_PERSISTENT_READS` and `FORUMS_PERSISTENT_WRITES` are off or absent. Prove OFF on the exact candidate and old schema. |
| Protected ingress and identities | Verify excluded visitor denial at the immutable Preview hostname, all aliases and direct pages and API route families. Confirm the edge denial and approved tester roster separately from app-level responses. Check actual direct and pooled reader, member, staff, admission, issuer, erasure, maintenance and Better Auth lanes against exact positive and negative ACLs and role reach. The ordinary runtime has no bridge or operator audit access. |
| Capacity and revocation | Reuse the Phase 5 matrix. Verify trusted proxy attribution, shared-network admission for 60 synthetic accounts, multi-instance state and restart, bounded proofs, actual pooled transaction pinning and credential, staff and session revocation. Require p95 at or below 350 ms for admission plus proof, 750 ms public HTTP, 1,000 ms private HTTP and four seconds for standard erasure within the approved envelope. Record the approved maintenance budget separately. |
| Recovery and return to OFF | Run the protected synthetic recovery and independent receipt reconciliation while fenced. Finish under the approved OFF deployment and original deny controls. Check real build and runtime behavior and keep all records and obligations intact. A missing or uncertain result holds the target for independent adjudication. |

Use the existing provider deployment protection and approved tester roster throughout. Review every historical Ready host, branch alias, custom alias and immutable host. Require an edge denial for excluded visitors, independently of the app response. Cover `/forums`, a synthetic thread, `/forums/moderation`, and the feed, session, viewer, write and moderation API families across the allowed methods. The roster needs distinct approved verified accounts for ownership isolation, unverified and guest cases, separate staff reviewers and the 60 synthetic accounts for the bounded shared-network rehearsal. Grant credentials only under the approved window.

The approved role surface, routine signatures and security tests are in the [Phase 6B review package](../../scripts/forums-persistence/phase-6b/REVIEW.md#separate-runtime-and-recovery-review) and [Phase 5 acceptance matrix](FORUMS_PHASE_5_QUALIFICATION.md#hosted-operator-acceptance-proposal).

## Owner decisions

1. **Confirm 0036 and the target composition.** Recheck the cross-workstream installation order and the actual target receipts. Accept the target-derived predecessor and target-specific package before schema work.
2. **Select the protected target and approve read-only access.** Identify an existing independently isolated synthetic lane and authorized capacity. Approve endpoint inspection and assigned operator and backup custodian. A shared G3 lane remains held under its existing authority.
3. **Approve exact fence and recovery controls.** Sign the writer roster, provider and database controls, approved window, independently recoverable checkpoint, custodian proof and stop/reopening rules.
4. **Approve each hosted action separately.** Schema install, restricted roles and grants, protected binding and test window, manual Preview deployment and any activation retain independent approval. Public exposure remains a separate decision.
