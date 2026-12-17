# Forums Phase 6 preparation

Phase 5 disposable qualification closed on 17 December 2026. The architect accepted [PR #517](https://github.com/Physcratic/physcratic/pull/517) at `814c71d9ca040a1763d5fb1f59a2eca6a70bcc2a`. All 13 applicable workflows and 17 jobs passed. The ordinary merge into `feature/forums` is `f882922de27d01d106d6ba59bfa5f73115ffdc1a`. Its ordered parents are `46f8c66820caa9a78f78deb7abbc9cb11d689568` and the accepted PR head. The merge tree `f6ce02e920e01ca604fdc51d8e93f87184d6c41d` exactly matches the accepted tree. GitHub and Vercel reported zero deployments. [Phase 5 checks](https://github.com/Physcratic/physcratic/pull/517/checks)

## 6A. Reconcile the target ledger and migration ownership

| Evidence available for preparation | Release decision |
| --- | --- |
| Main at `c0f396853f38e726b99c06cb0bfb88bdf01b6a2f` contains 0029 account deletion and 0031 Arena comments. Phase 5 qualified the canonical predecessor SQL through 0029 with 0031 on disposable PostgreSQL. | This establishes source dependencies. Inspect the installed ledger and catalogue for the selected target. |
| The owner accepted the Production 0025–0028 cutover. The 0029 source and operator package are available. | Current Production 0029 installation and policy receipts remain unverified in this review. Carry forward the recorded 0028 evidence within its original scope. |
| Controlled persistence recorded Integration 0001–0006 and successful 0017 and 0025 installation. | Reuse that evidence for its original target and bindings. Confirm synthetic provenance and reconcile the prerequisites for the selected Phase 6 target. |
| PR #344 proposes 0030. PRs #495 and #519 carry 0032–0033. The organic discovery and SEO workstream reported 0034. The discoverable SEO and discovery refs did not establish a published 0034 candidate. | Leave 0034 to the organic discovery workstream. Confirm exact filenames and intended ordering in the shared migration record before assigning a Forums number. Recheck main, open PRs and the target ledger immediately before assignment. |

Review the actual Better Auth tables, profile and medal projections, staff and restriction state, the canonical 0018 and 0026–0029 erasure graph, custody and permit epochs. Reconcile 0031 and any later rows installed on the target. Assess approved changes from #344 if they land. An ordinal gap alone does not establish a missing dependency. Preserve the ledger and independently approved installation records. [Production cutover evidence](ACCOUNT_DELETION_READINESS.md#production-cutover-complete-1-december-2026) [Integration evidence](CONTROLLED_PERSISTENCE_HOSTED.md) [0030](https://github.com/Physcratic/physcratic/pull/344) [Contest integration](https://github.com/Physcratic/physcratic/pull/519)

### Owner read-only capture when the target is approved

1. Confirm the project, branch, direct endpoint and database against provider metadata and the approved inspection plan. Use the existing protected password file and CA in the pinned PostgreSQL service entry. Verify the hostname and certificate on the same psql connection. Preserve the G3 writer fence and record the serving bindings separately if they differ.
2. Set `$phase6` from the approved private plan with the service name, database, actual inspection LOGIN, integer server version and exact ledger relation name. Choose `physcratic_integration_migrations` or `physcratic_production_migrations` according to the independently identified target.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $capture = 'scripts/forums-persistence/phase-6-ledger-readonly.sql'
    $expected = 'd1d1a4a9d131a4a8989e7c1abc7d0dc662a3816449b8e46382d42545e760595d'
    if ((Get-FileHash -LiteralPath $capture -Algorithm SHA256).Hash -ne $expected) {
        throw 'The Forums ledger inspection checksum differs.'
    }
    if ($phase6.Service -cnotmatch '^[A-Za-z0-9_-]+$') {
        throw 'Select the approved PostgreSQL service entry first.'
    }
    $forumsPsqlArgs = @(
        '-XqAt', '--dbname', "service=$($phase6.Service) sslmode=verify-full",
        '-v', "database=$($phase6.Database)", '-v', "login=$($phase6.Login)",
        '-v', "version=$($phase6.ServerVersion)", '-v', "ledger=$($phase6.Ledger)",
        '-f', $capture
    )
    & psql @forumsPsqlArgs
    if ($LASTEXITCODE -ne 0) { throw 'Forums ledger capture failed.' }
}
```

3. Expect three JSON records covering the ordered ledger and digest, canonical routine anchors, and Forums schema and account-delete trigger collisions. The read-only transaction rolls back. Compare every row's checksum, result, source commit and provenance against accepted installation evidence. Resolve missing or duplicate IDs, duplicate number prefixes, unexpected rows, missing anchors, owner drift and collisions before sealing. The observed digest identifies the captured state. The owner and reviewer must separately accept it as the predecessor state.

The capture passed on a network-isolated disposable PostgreSQL 18.7 fixture. It reproduced the canonical digest, flagged a duplicate number prefix and correctly reported present and absent routine anchors. Wrong database, wrong version, invalid ledger selector, missing ledger and changed ledger columns all refused. Live target identity, TLS, receipts and installed state await separately authorized evidence. [Read-only capture SQL](../../scripts/forums-persistence/phase-6-ledger-readonly.sql)

## 6B. Construct the package against the reconciled target

Use the accepted [unnumbered fixture inputs](../../scripts/forums-persistence/CANDIDATE_SHA256SUMS), with manifest SHA-256 `1597a3301a0ebd98f5a4d86e2c80579e8a1dc1277a62a304805eae20ab53ad6b`. Preserve the fixture loader, reference erasure implementation and canonical packages as qualification inputs.

| Package artifact | Construction and verification |
| --- | --- |
| Private plan and manifest | Pin the source commit, assigned number, exact SQL, independently accepted predecessor ledger and receipts, target identity, catalogue and ACL expectations, writer inventory, recovery point and exposure state. Use protected credential inputs. |
| Schema transaction | Adapt accepted SQL to the reviewed namespace and NOLOGIN ownership. Qualify real auth, profile, medal and staff dependencies and resolve every fixture-only assumption. Compose Forum erasure into the canonical ordinary and exceptional paths through an additive change. Preserve erasure for accounts without Forum state. Use the existing migration advisory lock, bounded DDL, owner-only access and collision guards. Verify the schema before recording one ledger row in the same transaction. Include no new runtime grants in schema installation. |
| Separate grants and independent verifier | Pin exact public, member, staff, issuer, admission, erasure and maintenance entry points. Verify schema objects, ownership, routine integrity, table and column ACLs, PUBLIC, default ACLs and role inheritance. Exercise allowed and denied operations from actual restricted LOGINs. Preserve auth, authoring, practice, completion and canonical erasure authority. Verify OFF behaviour across old and new schemas and builds. |
| Fenced repair and recovery | Version the Forums adapter separately. Verify the pinned recovery connection, independently approved successor scope and intent, both epoch rotations, actual restore fencing and exact receipt replay. Preserve pending obligations and evidence. Prove derived counter repair without altering canonical evidence. Rehearse transaction failure and duplicate apply. Roll back exposure and qualify forward repair for populated data. |

Qualify the package on a disposable reconstruction of the accepted target before independent review. Cover schema-only install, duplicate apply refusal, forced rollback, object drift, feature-OFF compatibility and both erasure paths. The current app requires loopback fixture bindings and denies Production even with the flag enabled. Review proposed hosted routing separately. The numbered artifact awaits a coordinated number and the approved predecessor ledger.

## 6C. Hosted qualification gates

Reuse the [Phase 5 acceptance matrix](FORUMS_PHASE_5_QUALIFICATION.md#hosted-operator-acceptance-proposal) on a separately approved protected synthetic target. Keep the G3 Integration writer fence, ingress restrictions and disabled automatic deployments. Obtain separate owner approval for target access, schema installation, restricted grants, deployment and activation.

Prove trusted proxy attribution, exclusion through aliases and direct APIs, shared admission across instances and restarts, classroom fairness, actual pooled transaction pinning, LOGIN isolation and credential containment. Rehearse a drained database writer fence, independently recoverable encrypted custody and exact receipt reconciliation before reopening. Preserve the reviewed 350 ms admission-plus-proof, 750 ms public and 1,000 ms private p95 targets and the four-second standard erasure p95 within its approved envelope. Measure the maintenance budget under the full fence and qualify evidence governance and pending cleanup.

**GO for Phase 6 preparation. NO-GO for package sealing, installation, hosted grants, deployment or activation.** The next dependency is approval of the exact target and read-only predecessor ledger evidence, alongside migration coordination and independent package review.
