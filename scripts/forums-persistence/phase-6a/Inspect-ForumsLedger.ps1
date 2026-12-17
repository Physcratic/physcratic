#Requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Integration', 'Production')][string]$Target,
    [Parameter(Mandatory)][ValidatePattern('\Aep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech\z')][string]$Endpoint,
    [ValidateRange(1, 65535)][int]$Port = 5432,
    [Parameter(Mandatory)][ValidatePattern('\A[a-zA-Z0-9_-]{1,63}\z')][string]$Database,
    [Parameter(Mandatory)][ValidatePattern('\A[a-zA-Z0-9_-]{1,63}\z')][string]$Login,
    [Parameter(Mandatory)][ValidateRange(180000, 189999)][int]$ServerVersion,
    [Parameter(Mandatory)][string]$ReportPath
)

& {
    $ErrorActionPreference = 'Stop'
    $utf8 = [Text.UTF8Encoding]::new($false, $true)
    if ($Endpoint -match '(?:^|[.-])pooler(?:[.-]|$)' -or $Endpoint.Length -gt 253) {
        throw 'Use the approved direct Neon hostname.'
    }
    foreach ($name in 'PGSERVICE', 'PGSERVICEFILE', 'PGHOSTADDR', 'PGOPTIONS', 'PGPASSWORD', 'PGSSLNEGOTIATION') {
        if (Test-Path -LiteralPath "Env:$name") {
            throw "Clear $name in this PowerShell window before inspection."
        }
    }
    if (!$env:PGPASSFILE -or !(Test-Path -LiteralPath $env:PGPASSFILE -PathType Leaf) -or
        !$env:PGSSLROOTCERT -or !(Test-Path -LiteralPath $env:PGSSLROOTCERT -PathType Leaf)) {
        throw 'Set PGPASSFILE and PGSSLROOTCERT to the existing approved files.'
    }

    $manifest = @(Get-Content -LiteralPath (Join-Path $PSScriptRoot 'SHA256SUMS'))
    $expectedFiles = 'Inspect-ForumsLedger.ps1', 'phase-6-ledger-readonly.sql', 'WINDOWS.md'
    if ($manifest.Count -ne $expectedFiles.Count) { throw 'Unexpected manifest length.' }
    for ($index = 0; $index -lt $expectedFiles.Count; $index++) {
        $filename = $expectedFiles[$index]
        if ($manifest[$index] -cnotmatch ('\A([a-f0-9]{64})  ' + [regex]::Escape($filename) + '\z')) {
            throw "Unexpected manifest entry for $filename."
        }
        $expectedHash = $Matches[1]
        if ((Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $filename) -Algorithm SHA256).Hash -ne $expectedHash) {
            throw "Package checksum differs for $filename."
        }
    }

    $destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ReportPath)
    if ((Test-Path -LiteralPath $destination) -or !(Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($destination)) -PathType Container)) {
        throw 'Choose a fresh report filename in an existing private directory.'
    }
    $psql = (Get-Command psql -CommandType Application | Select-Object -First 1).Source
    $ledger = if ($Target -eq 'Integration') { 'physcratic_integration_migrations' } else { 'physcratic_production_migrations' }
    $connection = "host=$Endpoint port=$Port dbname=$Database user=$Login sslmode=verify-full gssencmode=disable connect_timeout=5 client_encoding=UTF8"
    $capture = Join-Path $PSScriptRoot 'phase-6-ledger-readonly.sql'
    $temporary = Join-Path ([IO.Path]::GetDirectoryName($destination)) ([IO.Path]::GetRandomFileName())
    $temporaryFile = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew)
    $temporaryFile.Dispose()
    try {
        $psqlArgs = @(
            '-XqAtw', '--dbname', $connection, '--output', $temporary,
            '-v', "database=$Database", '-v', "login=$Login", '-v', "version=$ServerVersion",
            '-v', "ledger=$ledger", '--file', $capture
        )
        & $psql @psqlArgs
        if ($LASTEXITCODE -ne 0) { throw 'Read-only inspection failed. No report was published.' }
        $lines = [IO.File]::ReadAllLines($temporary, $utf8)
        if ($lines.Count -ne 3) { throw 'Unexpected number of inspection records.' }
        $ledgerRecord = ConvertFrom-Json -InputObject $lines[0]
        $routineRecord = ConvertFrom-Json -InputObject $lines[1]
        $catalogueRecord = ConvertFrom-Json -InputObject $lines[2]
        if ($ledgerRecord.kind -cne 'forums-predecessor-ledger' -or
            $ledgerRecord.database -cne $Database -or $ledgerRecord.login -cne $Login -or
            $ledgerRecord.serverVersion -cne [string]$ServerVersion -or $ledgerRecord.ledgerRelation -cne $ledger -or
            $ledgerRecord.ledgerSha256 -cnotmatch '\A[a-f0-9]{64}\z' -or
            $ledgerRecord.rowCount -ne $ledgerRecord.rows.Count -or
            $routineRecord.kind -cne 'forums-canonical-routine-anchors' -or $routineRecord.routines.Count -ne 7 -or
            $catalogueRecord.kind -cne 'forums-catalogue-anchors') {
            throw 'Unexpected or incomplete inspection records.'
        }
        [IO.File]::Move($temporary, $destination)
        Write-Output ("LedgerRows={0} LedgerSha256={1} ReportSha256={2}" -f
            $ledgerRecord.rowCount, $ledgerRecord.ledgerSha256,
            (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant())
        if ($ledgerRecord.rowCount -eq 0 -or $ledgerRecord.duplicateIds.Count -gt 0 -or
            $ledgerRecord.duplicateNumberPrefixes.Count -gt 0 -or $catalogueRecord.existingForumSchemas.Count -gt 0) {
            throw 'FORUMS_PHASE_6A_REVIEW_HOLD. Inspect the saved report for an empty ledger, duplicate IDs, duplicate number prefixes or existing Forums schemas.'
        }
        Write-Output 'FORUMS_PHASE_6A_CAPTURED_REVIEW_REQUIRED'
    } finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    }
}
