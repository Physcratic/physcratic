# G5.1 Google sign-in candidate

The draft [PR #357](https://github.com/Physcratic/physcratic/pull/357) reconciles the accepted Google implementation `d773e663f7788c141e1b382523b117fa412d4e5f` with main `885f724754d3b225c5a32a584eb14ed6d9636844`. The integration combines main #379's typed email/CAPTCHA/offline recovery and announcements with the separate Google busy state, Terms/username checks, choice of fallback, and callback feedback. Main's profile deactivation wording, Settings redesign, account proof and ordinary email workflows carry forward. Main's 0031 Arena comment migration remains its own release dependency. Google adds no migration. [G4 review dossier](https://github.com/Physcratic/operator-downloads/tree/91516ae8382b0ac11015b69eefa2625ef19d2f60/g4-google-qualification-2026-12-07)

## G4 closeout evidence supplied for this review

The owner reports the restriction was restored at version 2, both audit histories remained, temporary administrator authority was revoked, and no elevated test account remained. The architect independently confirmed the fixed excluded-recipient rejection in the accepted deployment logs. The owner confirmed no accepted Resend send. Firewall v10 restored all-path Deny and the saved branch-specific Google flag was independently verified false. Vercel Authentication remains on. The existing ON build stays contained. No new build was reported. Real Workspace address change and isolated Google revocation failure were untested on the hosted deployment. Architect acceptance of synthetic evidence for G4 applies within that boundary.

## Initial account policy

New Google enrollment requires a signed, current Google ID token validated by Better Auth against issuer, signing keys and the configured audience. It requires exact verified-email status, a Gmail address and absence of the hosted-domain claim. Verified non-Gmail identities and Google Workspace get the ordinary email/password alternative. The eligibility check happens only for account creation, after proof and token validation. Existing Google subjects retain their local account, email, profile and original recovery inbox. Verified changed addresses never replace the registered address, and a local collision still refuses sign-in. No automatic linking. Token revocation and clearing still precede the resulting session.

The G4 build permitted Workspace enrollment. The reported Integration Google-account count of one establishes no hosted-domain classification, so an existing Workspace subject remains possible there. The previously observed Production deployment did not derive from the unmerged Google PR. No Production Google inventory was inspected. Before opening G5, the owner should reconcile the designated fixture roster with aggregate provider counts through separately authorised read-only access. The stored registered address is only a historical hint because the provider may have changed it. Preserve any pre-existing Workspace subjects. Verify identity through the existing provider subject and keep standard verified recovery controls. Workspace enrollment remains deferred pending a mailbox reassignment and recovery authority design.

The Privacy Notice renders proposed personal-Gmail policy copy and retains the existing published date. The owner must approve the amendment and its prospective effective date before publishing it as the launch policy.

## Shared-egress policy decision

The release candidate retains `3` starts and `10` callbacks per 60 seconds per IP. A larger unauthenticated allowance would admit the same amount of untrusted traffic. Existing SQL debits a hot row atomically across clients, with a retry window based on the last accepted request. Separate path buckets have independent limits. Pre-routing charging means rejected or malformed requests can use capacity. The default Better Auth header is `x-forwarded-for`. A single syntactically valid value is accepted by the library. Without configured trusted proxies, comma-separated or malformed values do not produce a trusted IP. Missing production IP information uses a shared per-path bucket. Parser behavior cannot establish that the deployment ingress strips caller-supplied headers.

| Policy | Legitimate simultaneous capacity at one IP | Abuse boundary |
| --- | --- | --- |
| Existing 3/10 | 3 in the first window. 30 need 10 groups, 100 need 34. | At most 3 initiations and 10 callbacks per window for this usable IP key. |
| 40/60 plus a verified single edge header | 30 fit with 10 spare starts. At 100, 60 wait. | Up to 40 starts and 60 callbacks from an egress, even before Google ownership is known. |
| 120/150 plus a verified single edge header | 100 fit with 20 spare starts and 50 callbacks beyond successful starts. | In isolation, raises each egress limit 40× and 15×. A valid start writes state and proof. Invalid callback traffic can consume the callback allowance. |
| Scoped 120/150 for a qualified cohort, ordinary limits elsewhere | Up to 100 with headroom. Scope must be enforced before raising limits. | Require a bounded cohort admission method that cannot be minted by refreshing a browser, verified edge ingress, a global bounded budget sized against provider and DB headroom, and the low no-IP budget. This combination needs separate implementation and qualification. |

Preferred school design keeps standard limits for ordinary traffic. Qualify a dedicated edge header only where the edge overwrites it and any reachable alternate hosts have the same provenance. Use a bounded admission mechanism for a controlled cohort and a per-browser cap as a secondary control. A clear/reset cookie, new CAPTCHA token or new signed intent cannot prove a unique person. The existing five-minute signed state, one-use proof and PKCE bind individual flows and reject replay. Signup CAPTCHA raises automation cost, with false positives and a provider limit. Returning sign-in currently has no CAPTCHA. Apply a bounded budget ahead of expensive work, including before token exchange and revocation, with a guarded callback capacity plan for eligible flows. An attacker with multiple usable egress IPs can multiply per-IP allowance. A global limiter gives a cross-IP ceiling but adds a hot row and another availability trade-off. Qualify contention and quotas before setting its ceiling. Avoid paid infrastructure unless separately justified. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

### Measured disposable workload

Two real connection pools with six sockets each and two Better Auth instances shared one disposable PostgreSQL 18.7 database. Each cohort issued concurrent valid Gmail signup initiations on one synthetic IP, then concurrently returned distinct valid signed claims from the other instance where possible. Requests exercised real SQL, state, proof, account/session creation and mocked provider calls. Timings include in-process application and DB queuing. Lock waiters were sampled every 8 ms from `pg_stat_activity`. Peaks are samples, not a bound.

| Starts / callbacks per minute | Cohort | Started / throttled / sessions | Start p50 / p95 ms | Callback p50 / p95 ms | Sampled peak lock waiters, start / callback |
| --- | ---: | --- | --- | --- | --- |
| 3 / 10 | 30 | 3 / 27 / 3 | 177 / 271 | 102 / 107 | 0 / 0 |
| 40 / 60 | 100 | 40 / 60 / 40 | 1023 / 1100 | 1013 / 1207 | 3 / 5 |
| 120 / 150 | 100 | 100 / 0 / 100 | 2082 / 2163 | 2238 / 2387 | 11 / 11 |

The high numbers are test overrides. A separate test gave two egress IPs independent budgets and held missing, malformed or multi-valued edge metadata to the low shared fallback in a 3/10 test configuration. Forged generic forwarding metadata did not change that candidate header's key. This does not qualify real Vercel ingress provenance. No production requests, geographic latency, provider quotas, bot resistance, Google consent timing, serverless scale, pooler concurrency or multi-egress saturation were measured. The 100/100 result alone is inadequate proof for activation.

## Engineer and owner gates

- **Engineering blocker for classroom release:** qualify immutable ingress metadata and bound the shared-network increase, callback exposure, provider traffic and DB contention. The wider thresholds remain uncommitted to runtime policy until these trade-offs are reviewed and qualify.
- **Owner decision:** choose a staggered/individual-only first audience under existing limits or require classroom onboarding in the first release. Decide the custody of legacy Workspace subjects after inventory reconciliation and approve the privacy effective date, brand status and enabled release.
- **Release gate:** exact candidate CI and architect review, separately approved Production read-only preflight and rollback qualification. Existing deployment and provider settings retain their current state.

## Proposed Production read-only preflight

Review the known inventory and authorization boundaries in [G4 Production readiness](https://github.com/Physcratic/operator-downloads/blob/91516ae8382b0ac11015b69eefa2625ef19d2f60/g4-google-qualification-2026-12-07/G5-READINESS.md). Use no connections until separate owner authorization. The owner attests Neon project `divine-mode-82940461`, Production branch `br-quiet-dawn-b7m2zrt3`, direct endpoint `ep-snowy-heart-b7c1220y.c-13.us-east-1.aws.neon.tech` and the actual Production runtime binding. Use clean libpq environment, explicit `sslmode=verify-full gssencmode=disable`, approved CA and protected Production password file. Deny ambient overrides. Capture `\conninfo` and the report in the same psql invocation. Backend TLS status is diagnostic. Inspect control-plane bindings without printing values.

Use [production-preflight.readonly.sql](../../scripts/google-sign-in/production-preflight.readonly.sql) through the exact approved owner LOGIN on the direct host, then through the actual restricted serving LOGIN on its approved host. Example for an independently authorised owner operation in a clean PowerShell:

```powershell
if (Get-ChildItem Env: | Where-Object Name -Match '^PG') { throw 'Use a clean libpq environment.' }
$ErrorActionPreference = 'Stop'
$env:PGSSLROOTCERT = (Get-Item -LiteralPath 'C:\Physcratic\private\production-root-ca.pem').FullName
$env:PGPASSFILE = (Get-Item -LiteralPath 'C:\Physcratic\private\production-owner.pgpass').FullName
try {
    $conn = 'host=ep-snowy-heart-b7c1220y.c-13.us-east-1.aws.neon.tech port=5432 dbname=neondb user=neondb_owner sslmode=verify-full gssencmode=disable connect_timeout=5'
    psql.exe -X --no-password "--dbname=$conn" '--command=\conninfo' '--set=expected_login=neondb_owner' '--file=scripts/google-sign-in/production-preflight.readonly.sql'
    if ($LASTEXITCODE -ne 0) { throw 'Read-only preflight did not pass.' }
} finally {
    Remove-Item Env:PGSSLROOTCERT,Env:PGPASSFILE -ErrorAction SilentlyContinue
}
```

For the actual runtime pass substitute the privately attested direct or pooler hostname, `physcratic_runtime_app` for both LOGIN occurrences and its independent password file. Reconcile the reported owner ledger against canonical reviewed checksums for the actual installed history. 0019 presence and ACL evidence remain required where restrictions operate. Verify trigger status and owner, restricted runtime SELECT, core auth relationships, shared-limit key, and 0007/0022 profile claim and unique handle when profiles are enabled. Reuse existing effective/column/PUBLIC ACL evidence to explain the coarse preflight grant rows and stop on owner authority, ordinary user DELETE, auth TRUNCATE, schema CREATE or unexpected definer access. Match approved deletion and restriction state. Do not replay the Integration schema package or 0031 as part of Google sign-in.

Verify Production-only Google client ID/secret, flag state, canonical `BETTER_AUTH_URL=https://physcratic.com`, existing auth secret and actual runtime database binding, Resend sender pair and the exact Vercel build/runtime CAPTCHA keys and hostname. Keep Integration mail guards and test transport out of Production. Use a dedicated branded Google web OAuth client, basic identity scopes, approved privacy date and exact callback `https://physcratic.com/api/auth/callback/google`. Preserve profile, restriction and erasure flag decisions under their existing separate gates.

Record an approved OFF build with ordinary email sign-in, recovery, profile and restriction behavior. The saved Google flag applies to future deployments. A separately approved owner can route to the verified OFF build under the established manual deployment procedure. Verify no new Google sessions, ordinary email recovery and preserved account IDs, provider rows, existing profile and audit data. Google-only users retain an already set password or can use the registered-inbox setup/recovery flow. Existing sessions follow current session policy. Production deployment and activation stay separately authorised.
