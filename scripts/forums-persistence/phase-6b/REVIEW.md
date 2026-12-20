# Forums Phase 6B schema-only package

0035 is provisional. This package is for independent review. Installation, role provisioning for hosted runtime, hosted access, deployments and activation require separate approval. Use only the disposable qualifier during this review.

## Evidence and numbering

The 18 December 2026 Phase 6A capture has 29 verified rows, PostgreSQL 18.7, ledger digest `ac183239c44f960a761cd90c6394d9f9dd3a41ea65c6bf0d1ece97509e2f8f61`, and no Forums namespaces. The capture file SHA-256 is `d4a79572b30bb41d53a26657c88506ce683db0993748dbf9393972cc8fdb6590`. Replay used the public pre-authoring schema fixture and exactly the accepted 29 canonical migration files. It reproduced the ordered ledger, each routine owner and SECURITY DEFINER bit, all seven full definition digests and the existing enabled user-delete trigger digest. The actual owner-approved policy contents and provider binding were outside this capture.

The historic 0025 source commit exists in the local installation worktree at `e094482d76b472f3caa1207a476a22d3a6ed3590`. The commit's migration blob hashes to `dbbfc49d063affa7fae6373a6bc6ba8d313c211dced6ceaa0cc7aa4748182ac2`, which matches the capture and the canonical file. Its package manifest hashes to `d4246b8df6644cb38f14f7136e52348d11b6247d94cb4d3bcd01975f1a689423`. Every manifest entry at that commit passed. The separate 0025 Git bundle carries the historic commit and requires its existing parent `04583086ef0f9e66f00186b1a2aae5b0d5bbf90f`. Preserve the ledger's original commit, timestamp and operator.

Main `c511bf0d689135414432ee0b3dc7d4e11971e62b` has 0031. #344 proposes 0030, #284 has a separate 0027 proposal, and #495 and #519 carry 0032–0033. Organic discovery owns the archived 0034 fingerprint migration. No competing 0035 was found in main or the open PR search. The accepted capture lacks 0023, 0030, 0032, 0033 and 0034. These are deliberate exclusions from the exact reconstruction. Any later installation or authorized source change requires a new predecessor review. The payload lives under operator scripts while its number is provisional. [Account deletion](https://github.com/Physcratic/physcratic/pull/344) [Contests](https://github.com/Physcratic/physcratic/pull/519) [Organic discovery](https://github.com/Physcratic/operator-downloads/raw/abaea7853c384dee608c212766f443a680892663/organic-discovery-phase-5b-review.zip)

## Schema and authority

The rendered payload depends on the approved Phase 5 inputs and the existing profile publication policy. Rebuild it from the repository with:

```bash
node --conditions=react-server --import tsx scripts/forums-persistence/phase-6b/render-schema.mts > build/forums-0035-rebuilt.sql
cmp build/forums-0035-rebuilt.sql scripts/forums-persistence/phase-6b/0035_forums_persistence.up.sql
```

The canonical LOGIN creates the separate `physcratic_forums_owner` NOLOGIN role and sets it only within the installation transaction. Personal Forum tables, moderation evidence, admission, proofs, and visibility maintenance live under its namespaces. Credential and canonical request tables stay in their existing ownership. Base access is column-scoped. Row locks require UPDATE on a single identifier column of user, session and staff. Application and service LOGINs receive no grants through this install. Temporary operator SET authority is revoked. The canonical operator can execute one boolean audit owned by the Forum NOLOGIN role in the existing bridge. It cannot read the Forum tables or assume the Forum owner through this audit. The audit checks the original session LOGIN and exposes no settings values, epoch bytes, proofs or other rows. The bootstrap admin membership can remain only with ADMIN, INHERIT false and SET false, and only for the canonical migration operator.

The bridge is owned by the trusted canonical owner and callable only by the Forum NOLOGIN owner. It exposes fixed calls for the exact pending case, canonical scope digest, receipt match, existing ordinary and exceptional erasure, and fenced permit rotation. The legacy approved-medal view uses invoker security. An owner-backed function queries only that approved projection. Forum code has no permission on raw medal claims or credential password columns. The installer and verifier pin both approved-medal views and both canonical profile publication routines. Both medal sources start off. Any later exposure must match the reviewed application medal flags.

An additive trigger on the account table refuses a canonical delete when Forum dispositions remain. Ordinary and exceptional erasure reuse the reviewed scope, dependencies, holds, fresh proof and receipt checks. The installed Forum wrapper still requires the exact custody digest and the canonical approval bound to the plan. The database relies on operators to independently retain and recover the encrypted custody record. Keeping the approved deployment off leaves the application on its existing local-only binding.

## Offline package verification

Verify the outer ZIP SHA-256 from the review handoff before extraction. Start PowerShell in the extracted folder and run:

```powershell
& {
    $ErrorActionPreference = 'Stop'
    foreach ($line in Get-Content -LiteralPath .\SHA256SUMS) {
        if ($line -cnotmatch '\A([0-9a-f]{64})  ([A-Za-z0-9_.-]+)\z') {
            throw 'Invalid checksum manifest line.'
        }
        $expected = $Matches[1]
        $name = $Matches[2]
        if ((Get-FileHash -LiteralPath (Join-Path (Get-Location).Path $name) -Algorithm SHA256).Hash -ne $expected) {
            throw "Package checksum differs for $name."
        }
    }
    'FORUMS_6B_FILES_VERIFIED'
}
```

Run the reproducible disposable replay from the repository with Node dependencies installed:

```bash
python3 -B scripts/forums-persistence/phase-6b/qualify-local.py /path/to/private/forums-ledger-20261218-222515.jsonl
```

The script creates a network-none PostgreSQL 18.7 container, reproduces the capture, tests the install and inspection, then removes that container. It exercises nested transactions, missing or incomplete fences, late rollback, duplicate installation, conflicting receipts, missing and altered ledger keys, enabled or missing singleton state, unexpected proofs and ACLs, a real restricted runtime LOGIN and installed erasure. The isolated-copy test denies that runtime LOGIN before its first possible connection and qualifies permit/proof epoch rotation and preservation of held and pending obligations. This is disposable PostgreSQL evidence.

## Installation protocol for later approval

The approved private plan must pin the final migration number, source commit, payload and complete package hashes, exact direct TLS binding, database OID, writer roster and drain evidence, current encrypted recovery point and approval window. Keep all Forums flags off. The ledger source commit covers the installed payload. The external installation record also identifies the approved plan and checkpoint. A changed migration number requires a separately rebuilt and requalified package.

After dedicated owner authorization, under independently verified certificate and hostname validation, connect one idle operator psql backend on the exact database. Use a separate authorized control connection to stop new connections and drain other backends and prepared transactions. Keep the pinned operator backend alive. PostgreSQL refuses setting `ALLOW_CONNECTIONS false` from the database being fenced. The installer checks the database fence itself before DDL and before the ledger write. Application and provider fences stay in effect separately.

In that existing psql session, set `database_oid`, `migration_sha`, `source_commit`, `plan_sha`, `recovery_sha`, `number_approval`, `window_starts` and `window_ends` to the exact approved plan values. Use `\i Install.sql` only inside the authorized window from the verified directory. It checks the exact predecessor, the ledger's immediate primary key on id, canonical catalogue anchors, provisional ID, ownership, schema digest and access before atomically recording one row with a database-generated receipt timestamp. Expect `FORUMS_0035_SCHEMA_ONLY_COMMITTED`.

Use `\i Verify.sql` from an independently verified idle psql backend with `database_oid` and `source_commit` from the same plan. It requires exactly one receipt across the entire 0035 prefix and checks all receipt fields. It independently checks both medal switches are false on the sole policy row, the sole proof generation is valid and no authorization proofs exist. It rolls back its read-only snapshot after returning `database_exposure_off=t`, the receipt and `FORUMS_0035_SCHEMA_ONLY_VERIFIED`. Deployment flags and route behavior require separate evidence. If verification needs a fresh backend while the database fence remains active, use an operator-only ingress path under a separately reviewed control procedure. Keep the broader writer fence in place until acceptance.

On any ambiguous output, hold the fence and reconcile with `Verify.sql`. A failed or interrupted transaction must roll back before reopening. Check for the original predecessor and absence of 0035 objects after a confirmed rollback. After a successful commit, leave exposure off and use reviewed forward repair for drift. Preserve the migration receipt, proof epochs, held objects and pending cleanup. A destructive DOWN or a blind restore can destroy authorized evidence.

## Separate runtime and recovery review

| Proposed LOGIN | Future executable scope |
| --- | --- |
| Reader | `forum_persistence.feed(text,text,integer,integer,timestamptz,uuid)`, `thread(uuid)`, `replies(uuid,uuid,integer,timestamptz,uuid)` |
| Member and staff, with distinct credentials | `forum_persistence.forum_proof_context(text,jsonb)` and `use_forum_proof(bytea,text,jsonb)`. Audience and live authority bind each operation. |
| Proof issuer | `forum_persistence.issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb)` |
| Admission | `forum_admission.reserve_network(text,text)` and `reserve_account(text,text,bytea)` |
| Erasure | `forum_persistence.erase_forum_standard(jsonb,text,text,text)` |
| Maintenance | `forum_persistence.erase_forum_maintenance(jsonb,text,text,text)` under the verified exclusive database fence |

Review actual LOGIN identity, reachability, schema USAGE, exact routine EXECUTE, negative table/column/sequence/default ACLs, role inheritance and the existing practice, completion and canonical erasure grants before any grant. Keep the standard five-second statement budget and the accepted receipt replay behavior. Runtime roles have no Forum bridge, owner or evidence-table grant. The hosted binding and proxy design remain Phase 6C work. The existing app adapter continues denying hosted persistence.

The SQL hooks for actual fencing, permit/proof epoch rotation and visibility verification/repair are installed together. The Phase 5 dedicated pinned recovery connection and its independent predecessor/successor approval rules remain the qualification reference. A hosted adapter must use the accepted installed names, independently bind the restored target and reconcile exact independently approved intents and receipts before reopening. Reuse the accepted restore policy for uncertain arming, unknown execution outcomes and surviving obligations. The isolated clone check here covers installed hooks and scope isolation. It does not qualify a hosted restore or authorize use of any retained copy.
