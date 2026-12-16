# Google sign-in Production execution runbook

Release is for individual or staggered personal Gmail onboarding. Keep the existing limits of three Google starts and ten callbacks per IP per 60 seconds. Missing usable IP metadata uses the existing shared per-path fallback. Classroom admission is a separate release. Preserve the Integration writer fence, all 19 upload holds and the no-restore boundary. This document prepares operator actions. Each mutation requires its recorded owner approval.

## 1. Pin the exact source and approvals

1. Keep [PR #357](https://github.com/Physcratic/physcratic/pull/357) draft through exact-head CI and architect review. Confirm the approved PR head still includes current `main`. Inspect the draft account-deletion PR #344 for dependency drift without merging it. The Google branch should add no deletion, staff, profile or persistence activation.
2. Require the applicable GitHub Actions workflows and their jobs to pass on this exact PR head. Use the latest run per workflow if a job was retried. Check the Google PostgreSQL cases in **CI → Database tests** and the auth browser and email verification evidence. A green run on an older head cannot authorize the release.
3. On a trusted checkout, record the pinned head and compare it with the reviewed main base. These are read-only repository operations apart from fetching locally.

```powershell
$Repo = 'Physcratic/physcratic'
$Head = gh pr view 357 --repo $Repo --json headRefOid --jq .headRefOid
if ($LASTEXITCODE -ne 0 -or $Head -cnotmatch '^[0-9a-f]{40}$') { throw 'PR head lookup failed.' }
git fetch origin main
if ($LASTEXITCODE -ne 0) { throw 'Main fetch failed.' }
git merge-base --is-ancestor origin/main $Head
if ($LASTEXITCODE -ne 0) { throw 'The reviewed PR head no longer includes current main.' }
gh pr checks 357 --repo $Repo --watch
if ($LASTEXITCODE -ne 0) { throw 'PR checks did not all pass.' }
gh run list --repo $Repo --commit $Head --event pull_request --limit 100 `
  --json workflowName,status,conclusion,headSha,url
if ($LASTEXITCODE -ne 0) { throw 'Exact-head run lookup failed.' }
if ((gh pr view 357 --repo $Repo --json headRefOid --jq .headRefOid) -cne $Head) { throw 'PR head moved.' }
```

Record separate approvals for the GitHub merge, Production maintenance and reopening, the 0019-only write, independent Production reads, Production Google Cloud and Vercel configuration, privacy copy and publication date, default-off serving deployment, and Google activation with rollback authority. These can be recorded in one owner handoff if each scope is explicit. A rehearsal, provider qualification or green CI record supplies evidence for an approval.

## 2. Prepare the pinned tools before closing traffic

Download the [accepted 0019 v3 ZIP](https://github.com/Physcratic/operator-downloads/raw/2d7969dbc448dcf184a6bf104c24b45e33ae67f4/g52a-production-0019-v3/physcratic-g52a-production-0019-v3.zip) and [final G5.2 v2 ZIP](https://github.com/Physcratic/operator-downloads/raw/edd043d550250ba2235822bf98ce01903fb38770/g52-production-readonly-v2/physcratic-google-g52-production-readonly-v2.zip). Use a clean PowerShell 7.4 or later session. Use the approved, existing Production password files and CA. Use the actual runtime host from the restricted LOGIN evidence. The only allowed hosts are the direct endpoint below and its `-pooler` form. The verified client must use TLS verify-full. Backend SSL reporting is diagnostic on Neon.

```powershell
$ErrorActionPreference = 'Stop'
if (Get-ChildItem Env: | Where-Object Name -Match '^PG') { throw 'Use a clean libpq environment.' }
$Downloads = 'C:\Physcratic\downloads'
$Evidence = (Resolve-Path -LiteralPath (Read-Host 'Existing owner-restricted evidence directory')).ProviderPath
$ExtractRoot = Join-Path $Evidence ('tooling-' + [guid]::NewGuid().ToString('N'))
$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$Ca = (Resolve-Path -LiteralPath (Read-Host 'Approved Production CA absolute path')).ProviderPath
$OwnerPass = (Resolve-Path -LiteralPath (Read-Host 'Production owner passfile absolute path')).ProviderPath
$RuntimePass = (Resolve-Path -LiteralPath (Read-Host 'Production runtime passfile absolute path')).ProviderPath
$Direct = 'ep-snowy-heart-b7c1220y.c-13.us-east-1.aws.neon.tech'
$Pooler = 'ep-snowy-heart-b7c1220y-pooler.c-13.us-east-1.aws.neon.tech'
$Runtime = (Read-Host 'Attested Production runtime host').Trim()
if ($Runtime -cnotin @($Direct,$Pooler)) { throw 'Unexpected runtime host.' }
$Target = 'divine-mode-82940461/br-quiet-dawn-b7m2zrt3/ep-snowy-heart-b7c1220y/neondb'
$Binding = (Read-Host 'Private owner project/branch/serving-binding reference').Trim()
$Baseline = '2d2d343c03e1b7f46a0414f429fc4d253126a4ee8563abded067434ad9fcbf78'

function Open-PinnedPackage($ZipName, $Directory, $ZipSha, $ManifestSha, $RunnerName) {
    $Zip = Join-Path $Downloads $ZipName
    $Root = Join-Path $ExtractRoot $Directory
    if ((Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash -ine $ZipSha) { throw 'Archive checksum mismatch.' }
    if (Test-Path -LiteralPath $Root) { throw 'Use a fresh extraction directory.' }
    Expand-Archive -LiteralPath $Zip -DestinationPath $Root
    $Manifest = Join-Path $Root 'PACKAGE_SHA256SUMS'
    if ((Get-FileHash -LiteralPath $Manifest -Algorithm SHA256).Hash -ine $ManifestSha) { throw 'Manifest checksum mismatch.' }
    $Runner = Join-Path $Root $RunnerName
    $escaped = [regex]::Escape($RunnerName)
    $pins = @(Get-Content -LiteralPath $Manifest | Where-Object { $_ -cmatch "^[0-9a-f]{64}  $escaped$" })
    if ($pins.Count -ne 1 -or (Get-FileHash -LiteralPath $Runner -Algorithm SHA256).Hash -ine ($pins[0] -split ' ')[0]) {
        throw 'Runner checksum mismatch.'
    }
    @{ Runner = $Runner; ManifestSha = $ManifestSha }
}
$Installer = Open-PinnedPackage 'physcratic-g52a-production-0019-v3.zip' 'g52a-production-0019-v3' `
    'e1897ba30a24438297df893768efd29e1390c737a5344d1639db8bb6b722fe95' `
    '5cd9b4a14cb1ca4dc2cce3f0f43dc49be8bd3998767b4d1419a1afcae17edec8' 'Invoke-Production0019.ps1'
$Final = Open-PinnedPackage 'physcratic-google-g52-production-readonly-v2.zip' 'g52-production-readonly-v2' `
    'c3b197b90e2c451fd6ad15297809c7259db467e2389b0e2d24849a5d46c889e5' `
    'aa3ef3ad5e2daa4ff9131ce1fca50f4ae82aa2bfe70eb3546406bc31dcd07434' 'Invoke-ProductionQualification.ps1'
$Common = @{ PsqlPath=$Psql; CaFile=$Ca; ConfirmTarget=$Target; BindingEvidenceRef=$Binding }
function Invoke-Recorded($Name, $Package, [hashtable]$Arguments) {
    $Path = Join-Path $Evidence "$Name.log"
    if (Test-Path -LiteralPath $Path) { throw 'Use a fresh evidence name.' }
    try {
        & $Package.Runner @Common -ExpectedManifestSha256 $Package.ManifestSha @Arguments 2>&1 |
            Tee-Object -FilePath $Path
    } catch {
        $_ | Out-String | Add-Content -LiteralPath $Path
        throw
    }
    Get-FileHash -LiteralPath $Path -Algorithm SHA256
}
```

The accepted supplemental reports and fence catalogue satisfy the read-only predecessor qualification. Carry forward the existing evidence references, the verified migration provenance and ACLs, and the architect's acceptance of Neon support's execution boundary. Fresh broad preflight captures are needed only if the target, ledger, grants, custody or schema materially changed.

## 3. Establish and drain the Production fence

**Owner maintenance approval.** In Vercel team `neuterions-projects` open **financial-dashboard → Firewall → Configure → B6 maintenance hold** (`rule_b6_maintenance_hold_6TpahO`). Verify the currently serving deployment, aliases, rule and absence of a bypass. Change only the rule's action from **Log** to **Deny**. Keep `Request Path starts with /` and the rule enabled, review the diff and publish it. Record UTC and the active firewall version. Leave the separate `physcratic-integration` rule in Deny. [Vercel firewall](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)

Pause every external application writer at its source before declaring the fence held. Cover direct, pooled and passwordless SQL clients, owner consoles and service roles, Vercel job triggers and deferred work, CI, upload/cleanup workers and erasure tools. Freeze administrative DDL, deploys, aliases and promotions. Pause changes to permits, uploads, holds, policy and custody. Let in-flight work drain and require zero queued public writers and zero prepared transactions. Neon Auth can continue under the support attestation approved by the architect. Coordinate privileged provider administration during the window. Existing signed-out support can continue.

Have the owner export the full verified Production-bound hostname roster to `production-bound-hosts.txt`. Include `physcratic.com`, named aliases and every generated or old deployment URL still bound to Production data. Probe one harmless path per host. Confirm `403` came from the maintenance rule in Vercel logs. Where an anonymous request meets Deployment Protection, use existing authorized access to establish firewall coverage too. Resolve any path that can still execute an application function.

```powershell
$Hosts = @(Get-Content -LiteralPath .\production-bound-hosts.txt | Sort-Object -Unique)
if ($Hosts -cnotcontains 'physcratic.com') { throw 'Expected canonical host is missing.' }
foreach ($Name in $Hosts) {
    if ($Name -notmatch '^[a-z0-9.-]+\.[a-z]+$') { throw 'Unexpected hostname.' }
    & curl.exe -q --silent --show-error --proto '=https' --max-time 10 --output NUL `
        --write-out "%{http_code} $Name\n" "https://$Name/robots.txt"
    if ($LASTEXITCODE -ne 0) { throw 'Host verification failed.' }
}
```

**Read-only drain approval.** In separate owner sessions take two samples bracketing the established drain interval. Use existing Vercel and worker telemetry to confirm completion of deferred jobs and callbacks. Match every remaining backend to the attested list. An idle, isolated `neon_auth` session is compatible. Unclassified sessions, ongoing or queued public writers, incomplete callback coverage, a prepared transaction or unexpected activity stop the install. SQL observations supplement the external fence.

```powershell
$Drain = @'
BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
DO $$ BEGIN
 IF current_database()<>'neondb' OR session_user<>'neondb_owner' OR current_user<>session_user
    OR current_setting('server_version_num')<>'180007' OR pg_is_in_recovery()
    OR current_setting('transaction_read_only')<>'on'
    OR to_regclass('public.physcratic_production_migrations') IS NULL
    OR to_regclass('public.physcratic_integration_migrations') IS NOT NULL
 THEN RAISE EXCEPTION 'Production identity mismatch'; END IF;
END $$;
SELECT clock_timestamp() AT TIME ZONE 'UTC' AS utc,pg_current_wal_flush_lsn() AS observed_flush_lsn;
SELECT backend_type,usename,state,wait_event_type,count(*) FROM pg_stat_activity
WHERE datname=current_database() AND pid<>pg_backend_pid() GROUP BY 1,2,3,4 ORDER BY 1,2,3,4;
SELECT count(*) AS prepared_transactions FROM pg_prepared_xacts WHERE database=current_database();
ROLLBACK;
'@
$Sample = Read-Host 'Fresh drain evidence name such as drain-1 or drain-2'
if ($Sample -cnotmatch '^drain-[1-9][0-9]*$') { throw 'Unexpected evidence name.' }
$Path = Join-Path $Evidence "$Sample.log"
if (Test-Path -LiteralPath $Path) { throw 'Use a fresh evidence name.' }
if (Get-ChildItem Env: | Where-Object Name -Match '^PG') { throw 'Use a clean libpq environment.' }
$PreviousLanguage = $env:LANGUAGE
$PreviousLocale = $env:LC_ALL
try {
    $env:LANGUAGE = 'C'
    $env:LC_ALL = 'C'
    $env:PGSSLROOTCERT = $Ca
    $env:PGPASSFILE = $OwnerPass
    $Conn = "host=$Direct port=5432 dbname=neondb user=neondb_owner sslmode=verify-full gssencmode=disable sslcertmode=disable connect_timeout=5"
    $Drain | & $Psql -X --no-password --set=ON_ERROR_STOP=1 --pset=pager=off --pset=format=unaligned "--dbname=$Conn" `
        '--command=\conninfo' --file=- 2>&1 | Tee-Object -FilePath $Path
    if ($LASTEXITCODE -ne 0) { throw 'Drain verification failed.' }
} finally {
    Remove-Item Env:PGSSLROOTCERT,Env:PGPASSFILE -ErrorAction SilentlyContinue
    $env:LANGUAGE = $PreviousLanguage
    $env:LC_ALL = $PreviousLocale
}
$Report = Get-Content -LiteralPath $Path
if ($Report -cnotcontains 'SSL Connection|true' -or $Report -cnotcontains 'Password Used|true' -or
    -not ($Report -cmatch '^SSL Protocol\|TLSv1\.[23]$') -or $Report -cnotcontains 'ROLLBACK') {
    throw 'Drain evidence is missing verified client TLS, password authentication or rollback.'
}
Get-FileHash -LiteralPath $Path -Algorithm SHA256
```

**Read-only recovery reference.** In Neon open project `divine-mode-82940461`, primary branch `main` (`br-quiet-dawn-b7m2zrt3`), and verify compute `ep-snowy-heart-b7c1220y` and database `neondb`. Under **Settings → Postgres → History window**, record the configured window. Under **Backup & Restore → Restore → From history**, select the same branch and inspect its actual selectable range. Record an available UTC timestamp at or after the confirmed public write cutoff and before 0019 DDL, timeline continuity, expiry margin, and the drain observation with its flush LSN. The documented **Next** screen is a confirmation for inspection. Exit without submitting Restore or starting Time Travel Assist. Bind the private reference to the predecessor digest and the 19 hold generations. Managed Auth may have later commits. This reference establishes history availability. The accepted recovery path is atomic rollback and read-only reconciliation on the original branch. If the branch state cannot be established, keep the fence closed. [Neon Instant Restore](https://neon.com/docs/postgres/backup-restore/branch-restore) · [Restricted recovery policy](ACCOUNT_DELETION_OPERATIONS.md#restricted-recovery-policy)

## 4. Install once, verify independently, then reopen

**Separate owner write approval for the exact v3 archive.** Confirm the approved window of at most 15 minutes, current UTC, intact writer and custody fence, no stored arm, and compatible recovery evidence. Use the actual private references in this block. The installer applies only canonical 0019 and grants the restricted runtime table `SELECT`.

```powershell
$InstallArgs = @{
    Mode='Install'; Endpoint=$Direct; PassFile=$OwnerPass; ExpectedBaselineSha256=$Baseline
    ApprovalRef=(Read-Host 'Separate 0019 owner write approval').Trim()
    ArchitectReviewRef=(Read-Host 'Accepted v3 architect review reference').Trim()
    RecoveryRef=(Read-Host 'Private pre-DDL recovery evidence reference').Trim()
    WriterFenceRef=(Read-Host 'Witnessed public writer fence evidence reference').Trim()
    WindowStartsUtc=(Read-Host 'Approved UTC window start yyyy-MM-ddTHH:mm:ssZ').Trim()
    WindowEndsUtc=(Read-Host 'Approved UTC window end yyyy-MM-ddTHH:mm:ssZ').Trim()
    ConfirmInstall=(Read-Host 'Type INSTALL 0019 ONLY').Trim()
}
Invoke-Recorded 'install-owner' $Installer $InstallArgs
```

Require `0019_COMMITTED_READ_ONLY_VERIFICATION_REQUIRED` and `0019_CLIENT_VERIFY_FULL_AND_SQL_MARKER_OBSERVED`. Missing markers, timeout, signal loss or unresolved commit state stop the workflow. Keep the public fence closed, preserve the logs and obtain independent read-only outcome reconciliation. Any retry requires a resolved prior outcome and fresh authorization.

**Independent read-only approval.** Use new Owner and Runtime sessions. The independent reviewer must match the same roster count, roster SHA-256 and row-content SHA-256 between the installer and independent Owner report. Keep the external writer fence through these reads, final review and reopening. The transaction locks release at commit.

```powershell
$ReadRef = (Read-Host 'Independent post-install/final read-only approval reference').Trim()
Invoke-Recorded 'post-owner' $Installer @{
    Mode='PostOwner'; Endpoint=$Direct; PassFile=$OwnerPass; ApprovalRef=$ReadRef; ExpectedBaselineSha256=$Baseline
}
Invoke-Recorded 'post-runtime' $Installer @{
    Mode='PostRuntime'; Endpoint=$Runtime; PassFile=$RuntimePass; ApprovalRef=$ReadRef
}
foreach ($Field in 'public_relation_roster_sha256','public_relation_roster_count','public_row_contents_sha256') {
    $ValuePattern = if ($Field.EndsWith('_count')) { '[1-9][0-9]*' } else { '[0-9a-f]{64}' }
    $Before = @(Select-String -LiteralPath (Join-Path $Evidence 'install-owner.log') -Pattern "^existing_${Field} ($ValuePattern)$" -CaseSensitive)
    $After = @(Select-String -LiteralPath (Join-Path $Evidence 'post-owner.log') -Pattern "^independent_${Field} ($ValuePattern)$" -CaseSensitive)
    if ($Before.Count -ne 1 -or $After.Count -ne 1 -or $Before[0].Matches[0].Groups[1].Value -cne $After[0].Matches[0].Groups[1].Value) {
        throw "Independent evidence mismatch for $Field. Keep the fence closed."
    }
}
Invoke-Recorded 'g52-final-owner' $Final @{ Mode='Owner'; Endpoint=$Direct; PassFile=$OwnerPass; ReadOnlyApprovalRef=$ReadRef }
Invoke-Recorded 'g52-final-runtime' $Final @{ Mode='Runtime'; Endpoint=$Runtime; PassFile=$RuntimePass; ReadOnlyApprovalRef=$ReadRef }
```

Match the verified `0019_staff_actions` ledger row to `8b1c43f5108e5df2cfb2d5133c209c480e2722f247a0764c4ab81bf0b8d038c5`, both enabled guards, empty restrictions, sole new runtime `SELECT`, unchanged owner-only staff ACLs, baseline and hold generations. Final v2 must emit `CLIENT_VERIFY_FULL_AND_SQL_ASSERTIONS_PASS_MANUAL_REVIEW_REQUIRED` for both sessions. Complete the manual review against the accepted evidence and sign the four report hashes. Migration 0031 remains separate. The comments route is gated off in Production in the reviewed main, so that unrelated constraint change is outside this Google release. [Final verifier and manual checks](https://github.com/Physcratic/operator-downloads/blob/edd043d550250ba2235822bf98ce01903fb38770/g52-production-readonly-v2/README.md#3-review-sql-assertions-and-observations-separately)

**Separate reopening approval.** Return `B6 maintenance hold` from Deny to Log, publish only that diff, verify canonical service and intended alternate protections, then resume approved writer sources in order after reviewing their queues. Keep the Integration firewall and custody state as approved. If continuity is uncertain, preserve the fence and use verified signed-out support.

## 5. Configure Google and release the default-off build

**Separate Google Cloud configuration approval.** Use an owner-controlled, dedicated Production Google Cloud project and OAuth **Web application**. Under **Google Auth Platform** set **Audience → External**, app name **Physcratic**, owner-controlled support/developer contacts and authorized domain `physcratic.com`. Set home `https://physcratic.com/`, privacy `https://physcratic.com/privacy`, Terms `https://physcratic.com/terms`. Verify domain ownership and prepare the branding submission. Use only `openid`, `https://www.googleapis.com/auth/userinfo.email` and `https://www.googleapis.com/auth/userinfo.profile`. Leave JavaScript origins empty. Set the one authorized callback URI **`https://physcratic.com/api/auth/callback/google`**. Keep the dedicated test project and its Preview callback separate. The code requests online access and revokes the granted provider token. [Google Auth Platform and scopes](GOOGLE_SIGN_IN.md#google-auth-platform)

**Separate privacy approval.** Review the exact [Google disclosure](../../app/privacy/page.tsx) at the reviewed head. Approve the copy, intended publication date and existing displayed notice date before the serving build. The disclosure covers the Google subject, email and verification, basic scope, discarded profile data and tokens, optional password and the registered-inbox recovery rule. If the owner wants a new displayed date or copy, settle it before merging and rerun exact-head CI for that change. Verify the approved notice and Terms are publicly accessible before Google publication and enablement. Keep the approved existing retention wording and erasure boundaries.

**Separate Vercel configuration approval.** In **financial-dashboard → Settings → Environment Variables → Production**, write only approved changes. Mark secret values sensitive and use the existing secure input path. Keep Preview and Integration configuration isolated.

| Variable | Production binding |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Dedicated Production web client. Store the secret as sensitive. |
| `GOOGLE_SIGN_IN_ENABLED` | Explicit `false` or unset for the off build. Only the later activation window uses literal `true`. |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | Exact `https://physcratic.com` and the existing accepted Production auth secret. Preserve the secret to preserve sessions. |
| `DATABASE_URL` | Existing exact Production restricted runtime binding, accepted TLS target and LOGIN. |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_ALLOWED_HOSTNAMES` | Existing approved Production reCAPTCHA v3 pair and `physcratic.com`. The public site key is a build input. |
| `RESEND_API_KEY`, `RESEND_EMAIL_DOMAIN` | Existing approved Production sender and sensitive send key. |

Keep `GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST`, `STAGING_VERIFICATION_EMAIL_ALLOWLIST` and the memory `AUTH_EMAIL_TRANSPORT` out of Production. Preserve the current states of profile, staff, moderation, deletion and persistence flags and `VERCEL_BLOB_RETRIES=0`.

**Merge and default-off release approvals.** Recent Vercel metadata showed a real `source=git` Production deployment from main despite checked-in `git.deploymentEnabled=false`. Before merging, confirm the saved Production Google flag is off and record the active alias and prior off deployment. Either verify Git-triggered Production promotion has been disabled through an existing approved control, or have the owner explicitly authorize the merge and its possible default-off Production deployment together. If neither applies, stop before merge. Recheck the exact draft head and main, then have the owner merge only the reviewed PR. Verify the merged source tree matches the reviewed candidate tree with `git diff --exit-code $Head $MergedSha` on a trusted checkout. Any different release tree requires exact-head review and checks before proceeding.

If a Git-triggered off deployment serves the approved tree, record it and qualify it. If owner-approved manual staging is needed, use a fresh clean checkout of the verified revision linked to the exact `financial-dashboard` project. With an approved Vercel CLI and existing account, run `vercel deploy --prod --skip-domain --scope neuterions-projects`. Inspect the resulting deployment with `vercel inspect <deployment-id> --scope neuterions-projects`. Confirm project, source tree, Production scope, ready status and the protected generated URL. With owner approval, apply `vercel promote <off-deployment-id> --scope neuterions-projects`. Verify `physcratic.com` serves that deployment. [Vercel staging and promotion](https://vercel.com/docs/cli/deploying-from-cli#staging-and-promoting-to-production)

For authorized off-state smoke, open `/sign-in`, `/sign-up` and `/privacy` on `https://physcratic.com`. Confirm Google buttons are absent and a direct Google initiation cannot redirect to Google. Use designated operator accounts and inboxes for ordinary email sign-in, verification notice and password recovery. Check expected redirects, email delivery and no error spike. Save the exact verified off deployment ID as the rollback target. Once the approved notice is publicly served, complete the approved Google branding verification and publish the Production OAuth app with Google sign-in still off. Preserve the existing protected Google acceptance evidence. Repeat only a check tied to a changed security or runtime boundary.

## 6. Activate, smoke test and return to off if needed

**Separate activation and smoke approval.** Require the approved privacy notice and Google branding, off-state proof, independent final database acceptance and retained limits. For the already identified ingress question, carry accepted evidence or use the bounded [G5.2 ingress checks](https://github.com/Physcratic/operator-downloads/blob/edd043d550250ba2235822bf98ce01903fb38770/g52-production-readonly-v2/INGRESS.md) under their specific authorization. Verify the real canonical ingress's trusted overwrite and deny/canonicalize alternate Google origins. A caller-controlled limiter key could bypass the retained limits, so stop if an unverified proxy or alternate path still reaches Google auth. Missing IP metadata retains the shared fallback. Do not expose a new diagnostic route under this release.

1. Before changing the saved flag, hold merges and other Production deployment sources through promotion and smoke. Clear or account for already queued builds so a Git-triggered or unrelated deployment cannot pick up the enabled flag during staging. In **financial-dashboard → Settings → Environment Variables → Production**, set `GOOGLE_SIGN_IN_ENABLED=true` only after owner approval. Saved Vercel variables apply to future deployments. Use the same verified revision and production-scoped staged command from step 5. Inspect readiness and deployment bindings, then promote the exact staged deployment under the activation approval. Verify the canonical alias moved and the rollback ID remains available. [Vercel environment variable behavior](https://vercel.com/docs/environment-variables)
2. Use one owner-designated, individually onboarded personal Gmail and the canonical host first. Check mobile and desktop button rendering, current Terms and CAPTCHA at signup, the exact redirect URI and `openid email profile`, approved name or profile treatment, one new account, and a returning sign-in to that same account. Check cancellation or retry feedback, existing email sign-in and its verification notice, collision routing without linking, and registered-inbox password setup or recovery on the approved smoke account. Space attempts within 3/10. Review sanitized auth errors and rate-limit indications. No deletion, restriction, hold or account fixtures are to be seeded in this Production smoke.
3. Stop onboarding if callback or revocation failures recur, identity or inbox binding changes, ordinary email auth regresses, an alternate hostname accepts Google, or shared-network failures exceed the agreed individual-user policy. Under the owner's preapproved rollback authority set the saved flag to `false` and run `vercel rollback <verified-off-deployment-id> --scope neuterions-projects`. Check the alias, hidden Google button, and working email sign-in and registered-inbox recovery. If rollback is unavailable, keep traffic contained under the approved incident action until the verified off deployment can serve. Preserve Google subject rows, sessions under existing policy, 0019, the ledger and all holds. [Vercel rollback](https://vercel.com/docs/cli/rollback)
