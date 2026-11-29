# Physcratic 0025 Windows preflight

Use Windows PowerShell 5.1 from an existing Physcratic Git checkout. The package commit is `e094482d76b472f3caa1207a476a22d3a6ed3590`. The review verified its unchanged SQL and prerequisites against main `613f5d513a7a253485187fbfa48bb51176ce2e9e`. Phase 5C keeps `PERSONAL_COMPLETIONS_ENABLED` off at build and runtime and defers completion grants. It has no dependency on the 0026 or 0027 cutover.

## 1. Verify the bundle and prepare a clean checkout

This block fetches GitHub main and creates a separate local worktree. It makes no database connection.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $bundle = (Resolve-Path -LiteralPath (Read-Host 'Path to physcratic-0025-schema-only.bundle')).Path
    $bundlePin = '2edf7a877b66397b6e2efaa441d7d0c04c5deb5576aa21845ab86420dd919ef3'
    $packageCommit = 'e094482d76b472f3caa1207a476a22d3a6ed3590'
    $manifestPin = 'd4246b8df6644cb38f14f7136e52348d11b6247d94cb4d3bcd01975f1a689423'
    $reviewedMain = '613f5d513a7a253485187fbfa48bb51176ce2e9e'
    $repoRoot = git rev-parse --show-toplevel
    if ($LASTEXITCODE -ne 0 -or -not $repoRoot) { throw 'Open the existing Physcratic checkout first.' }
    Set-Location -LiteralPath $repoRoot
    if ((Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash.ToLowerInvariant() -cne $bundlePin) {
        throw 'Bundle SHA-256 mismatch.'
    }
    git fetch --no-tags origin main
    if ($LASTEXITCODE -ne 0) { throw 'Main fetch failed.' }
    $main = git rev-parse FETCH_HEAD
    if ($LASTEXITCODE -ne 0 -or $main -cne $reviewedMain) {
        throw 'Main has changed. Recheck 0025 compatibility before using this approval.'
    }
    git bundle verify $bundle
    if ($LASTEXITCODE -ne 0) { throw 'Bundle verification failed.' }
    git fetch --no-tags $bundle refs/heads/codex/personal-completions-0025-install
    if ($LASTEXITCODE -ne 0) { throw 'Bundle fetch failed.' }
    $fetched = git rev-parse FETCH_HEAD
    if ($LASTEXITCODE -ne 0 -or $fetched -cne $packageCommit) { throw 'Package commit mismatch.' }
    $worktree = Join-Path (Split-Path -Parent $repoRoot) 'physcratic-0025-owner-review'
    git -c core.autocrlf=false worktree add --detach $worktree $packageCommit
    if ($LASTEXITCODE -ne 0) { throw 'Worktree creation failed. Use a fresh directory.' }
    Set-Location -LiteralPath $worktree
    $changes = git status --porcelain
    if ($LASTEXITCODE -ne 0 -or $changes) { throw 'The package checkout is not clean.' }
    $manifest = '.\scripts\personal-completions\PACKAGE_SHA256SUMS'
    if ((Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash.ToLowerInvariant() -cne $manifestPin) {
        throw 'Package manifest SHA-256 mismatch.'
    }
    $expectedPaths = @(
        'migrations/0025_personal_completions.up.sql'
        'migrations/0025_personal_completions.down.sql'
        'scripts/personal-completions/runtime-grants.review.sql'
        'scripts/personal-completions/runtime-delta.readonly.sql'
        'scripts/personal-completions/RELEASE.md'
        'scripts/personal-completions/schema-only.ps1'
        'scripts/personal-completions/schema-only.sql'
    )
    $verifiedPaths = @()
    foreach ($line in (Get-Content -LiteralPath $manifest)) {
        if ($line -cnotmatch '^([a-f0-9]{64})  (.+)$') { throw 'Invalid manifest row.' }
        $digest = $Matches[1]
        $path = $Matches[2]
        if ($expectedPaths -cnotcontains $path -or $verifiedPaths -ccontains $path) {
            throw "Unexpected or duplicate manifest path $path."
        }
        if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $digest) {
            throw "Package SHA-256 mismatch for $path."
        }
        $verifiedPaths += $path
    }
    if ($verifiedPaths.Count -ne $expectedPaths.Count) { throw 'Incomplete package manifest.' }
    Write-Host "OFFLINE_PACKAGE_VERIFIED $packageCommit"
}
```

Expect `OFFLINE_PACKAGE_VERIFIED e094482d76b472f3caa1207a476a22d3a6ed3590`. Stop on any mismatch. Keep this worktree open for the rest of the procedure.

## 2. Read-only target inspection

Run only after authorization to connect to the approved direct endpoint. Reuse the protected password file, approved CA and nonsecret identities from the accepted Phase 5A record. Compare the actual build and serving flag scopes with that evidence before proceeding. This command runs a read-only transaction and uses the existing migration operator's authorized role.

```powershell
$phase5c = $null
$phase5c = & {
    $ErrorActionPreference = 'Stop'
    foreach ($name in 'PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS','PGPASSWORD','PGSSLNEGOTIATION') {
        if (Test-Path -LiteralPath "Env:$name") { throw "Clear $name in this PowerShell session." }
    }
    foreach ($name in 'PGSSLROOTCERT','PGPASSFILE') {
        $path = [Environment]::GetEnvironmentVariable($name, 'Process')
        if (-not $path -or -not (Test-Path -LiteralPath $path -PathType Leaf)) {
            throw "Set $name to the existing approved file path."
        }
    }
    $env:PGSSLMODE = 'verify-full'
    $approved = @{
        PackageCommit = 'e094482d76b472f3caa1207a476a22d3a6ed3590'
        ManifestSha256 = 'd4246b8df6644cb38f14f7136e52348d11b6247d94cb4d3bcd01975f1a689423'
        DirectHost = (Read-Host 'Approved direct database hostname').Trim()
        Port = [int](Read-Host 'Approved database port')
        Database = (Read-Host 'Approved database name').Trim()
        OperatorLogin = (Read-Host 'Approved migration LOGIN').Trim()
        MigrationOwner = (Read-Host 'Trusted migration and erasure owner').Trim()
        RuntimeLogin = (Read-Host 'Actual serving LOGIN from approved evidence').Trim()
        ServerVersion = [int](Read-Host 'Approved PostgreSQL server_version_num')
    }
    & .\scripts\personal-completions\schema-only.ps1 -Action Inspect @approved | Out-Host
    $approved
}
```

Expect `SCHEMA_ONLY_0025_READY_FOR_REVIEW`, `migration_0025_entries = 0` and `completion_named_relations = 0`. The same psql connection verifies the CA and hostname with `sslmode=verify-full` and reports its transport. An approved proxy can return backend SSL false. Stop for a certificate, host, database, owner, LOGIN, version or ledger discrepancy. Compare the complete printed ledger to the accepted records and record the new `prior_ledger_sha256` privately. This package's digest uses a different format from the earlier JSON audit. Stop here pending separate installation approval.

## 3. Separately authorized schema installation

Use only after the owner approves the exact target, prior-ledger digest, change window and existing recovery point. Confirm both flag scopes are OFF and completion grants are deferred. This block changes the database. Type the installer confirmation only in the approved window.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    if (-not $phase5c) { throw 'The read-only inspection did not complete in this session.' }
    $phase5c.ApprovedLedgerSha256 = (Read-Host 'Independently approved prior-ledger SHA-256').Trim()
    $windowEnd = (Read-Host 'Approved end time UTC in yyyy-MM-ddTHH:mm:ssZ').Trim()
    & .\scripts\personal-completions\schema-only.ps1 -Action Install @phase5c -WindowEndsUtc $windowEnd
}
```

Expect `SCHEMA_ONLY_0025_COMMITTED`. Then verify separately. If the install acknowledgement is lost, use only this read-only check before considering a retry.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    if (-not $phase5c.ApprovedLedgerSha256) { throw 'The approved prior-ledger SHA-256 is required.' }
    & .\scripts\personal-completions\schema-only.ps1 -Action Verify @phase5c
}
```

Expect `SCHEMA_ONLY_0025_VERIFIED`, one exact ledger row, and five named relations covering two empty owner-only tables and their three indexes. If verification fails, stop and reconcile the target before any retry. In an ordinary app rollback, retain both tables and the ledger. Completion grants and activation require separate authorization.
