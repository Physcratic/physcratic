[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Inspect','Install','Verify')][string]$Action,
    [ValidateSet('0027','0028','0029','0030')][string]$Migration = '0028',
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$PackageCommit,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$ManifestSha256,
    [Parameter(Mandatory)][string]$Plan,
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$PlanSha256
)
$ErrorActionPreference = 'Stop'
if ($Action -eq 'Inspect' -and $Migration -ne '0027') { throw 'Inspect is available for canonical 0027 only.' }
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$commit = & git -C $root rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $commit -cne $PackageCommit) { throw 'Wrong package checkout.' }
$changes = & git -C $root status --porcelain
if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Use a clean checkout. Keep the private plan outside it.' }

function Read-PinnedFile([string]$Path, [string]$Expected) {
    $bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $Path).Path)
    $actual = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
    if ($actual -cne $Expected) { throw 'Reviewed file checksum mismatch.' }
    $utf8.GetString($bytes)
}
$canonical = 'migrations/0027_account_deletion_authorization.up.sql'
$custody = 'migrations/0028_account_deletion_custody.up.sql'
$upPath = switch ($Migration) {
    '0027' { $canonical }
    '0028' { $custody }
    '0029' { 'migrations/0029_account_deletion_exception.up.sql' }
    '0030' { 'migrations/0030_account_deletion_automated_custody.up.sql' }
}
$wrapper = "scripts/account-deletion-authorization/install-$Migration.sql"
$required = @($canonical,$upPath,$wrapper)
if ($Migration -in '0029','0030') { $required += $custody }
if ($Migration -eq '0030') { $required += 'migrations/0029_account_deletion_exception.up.sql' }
$pinned = @{}
$manifest = Read-PinnedFile (Join-Path $PSScriptRoot 'PACKAGE_SHA256SUMS') $ManifestSha256
foreach ($line in ($manifest.TrimEnd("`n") -split "`n")) {
    if ($line -cnotmatch '^([a-f0-9]{64})  ([A-Za-z0-9./_-]+)$' -or $Matches[2].Contains('..') -or $Matches[2].StartsWith('/')) {
        throw 'Invalid manifest row.'
    }
    $digest, $path = $Matches[1], $Matches[2]
    if ($pinned.ContainsKey($path)) { throw 'Duplicate manifest row.' }
    $pinned[$path] = $digest
    $content = Read-PinnedFile (Join-Path $root $path) $digest
    if ($path -ceq $upPath) { $up = $content }
    if ($path -ceq $wrapper) { $sql = $content }
}
foreach ($path in $required) {
    if (!$pinned.ContainsKey($path)) { throw 'Incomplete manifest.' }
}
if ($pinned[$canonical] -cne 'de7fa4287c32f05c5c636be537ff1b09fa9d8f1df50e0d881d63906479c8f0e4') {
    throw 'Canonical 0027 checksum mismatch.'
}

if ($Migration -in '0029','0030' -and $pinned[$custody] -cne '82d90f965cdf65ee532c0ec55bee2fd4785e38ec55c4b2c91de24396a0bccea6') {
    throw 'Canonical 0028 checksum mismatch.'
}
$target = ConvertFrom-Json -InputObject (Read-PinnedFile $Plan $PlanSha256)
foreach ($key in 'database','loginRole','migrationOwner') {
    if ($target.$key -cnotmatch '^[A-Za-z0-9_-]{1,63}$') { throw "Invalid $key." }
}
if ($target.endpoint -cnotmatch '^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$' -or $target.endpoint -match '(?:^|[.-])pooler(?:[.-]|$)' -or
    [string]$target.port -notmatch '^[0-9]{1,5}$' -or $target.port -lt 1 -or $target.port -gt 65535 -or
    [string]$target.serverVersion -notmatch '^[0-9]{6}$' -or
    ($Action -ne 'Inspect' -and $target.ledgerSha256 -cnotmatch '^[a-f0-9]{64}$')) {
    throw 'Use the approved direct target, server version and ledger digest.'
}
foreach ($key in 'endpointEvidence','ownerApproval','recoveryEvidence','erasureFenceEvidence','legacyCaseReviewEvidence') {
    if ($target.$key -isnot [string] -or !$target.$key.Trim()) { throw "Missing $key." }
}
if ($target.deletionOff -isnot [bool] -or !$target.deletionOff) { throw 'Attest that deletion is off.' }
if ($Migration -eq '0027') {
    if ($target.completionsOff -isnot [bool] -or !$target.completionsOff -or
        $target.writerFenceEvidence -isnot [string] -or !$target.writerFenceEvidence.Trim()) {
        throw 'Attest that completions are off and the writer fence is active.'
    }
    if ($Action -ne 'Inspect' -and $target.routineAclSha256 -cnotmatch '^[a-f0-9]{64}$') {
        throw 'Supply the independently reviewed predecessor routine ACL digest.'
    }
}
if ($Migration -eq '0029') {
    if ($target.policySha256 -cnotmatch '^[a-f0-9]{64}$' -or $target.offStateEvidence -isnot [string] -or
        !$target.offStateEvidence.Trim() -or $target.practiceAndCompletionsOff -isnot [bool] -or
        !$target.practiceAndCompletionsOff -or $target.credentialsUnbound -isnot [bool] -or !$target.credentialsUnbound -or
        $target.blobRetries -isnot [long] -or $target.blobRetries -ne 0) {
        throw 'Supply the accepted policy fingerprint and exact off-state evidence.'
    }
    if ($target.endpoint -cne 'ep-snowy-heart-b7c1220y.c-13.us-east-1.aws.neon.tech' -or $target.port -ne 5432 -or
        $target.database -cne 'neondb' -or $target.loginRole -cne 'neondb_owner' -or
        $target.migrationOwner -cne 'neondb_owner' -or $target.serverVersion -ne 180007) {
        throw 'Unexpected direct Production target.'
    }
    if (!$env:PGPASSFILE -or !(Test-Path -LiteralPath $env:PGPASSFILE -PathType Leaf)) {
        throw 'Load the reviewed protected owner passfile.'
    }
}
if ($Migration -eq '0030') {
    if ($target.endpoint -cne 'ep-snowy-heart-b7c1220y.c-13.us-east-1.aws.neon.tech' -or $target.port -ne 5432 -or
        $target.database -cne 'neondb' -or $target.loginRole -cne 'neondb_owner' -or
        $target.migrationOwner -cne 'neondb_owner' -or $target.serverVersion -ne 180007 -or
        $target.ledgerSha256 -cne '69e78dc7b325c5b61dfae130bad82ecded76c3df4b13270323b6589e82d2f3c2' -or
        $target.policySha256 -cne '6341db8eb9ba4efea3e7e71bfae76114448e83afd21b5578f7f48f874b3a5bb7' -or
        $target.uploadHoldsSha256 -cne '1c7b2ad0c508ea4e20673babbbfb5ae827f923cba6c4e8d37a874674ffed58fc' -or
        $target.automationOff -isnot [bool] -or !$target.automationOff -or
        $target.fileCronOff -isnot [bool] -or !$target.fileCronOff -or $target.blobRetries -isnot [long] -or $target.blobRetries -ne 0) {
        throw 'Unexpected 0030 Production target or approved off-state evidence.'
    }
    if (!$env:PGPASSFILE -or !(Test-Path -LiteralPath $env:PGPASSFILE -PathType Leaf)) {
        throw 'Load the reviewed protected owner passfile.'
    }
}
$window = [string]$target.windowEndsUtc
if ($target.windowEndsUtc -is [datetime]) { $window = $target.windowEndsUtc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'") }
$end = [DateTimeOffset]::ParseExact($window, "yyyy-MM-dd'T'HH:mm:ss'Z'",
    [Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::AssumeUniversal)
if ($Action -eq 'Install' -and $end -le [DateTimeOffset]::UtcNow) { throw 'Approved installation window has ended.' }
if ($Migration -in '0029','0030') {
    $startUtc = [string]$target.windowStartsUtc
    if ($target.windowStartsUtc -is [datetime]) { $startUtc = $target.windowStartsUtc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'") }
    $start = [DateTimeOffset]::ParseExact($startUtc, "yyyy-MM-dd'T'HH:mm:ss'Z'",
        [Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::AssumeUniversal)
    if ($start -ge $end -or ($Action -eq 'Install' -and $start -gt [DateTimeOffset]::UtcNow)) {
        throw 'Outside the approved installation window.'
    }
}

foreach ($name in 'PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS','PGPASSWORD','PGSSLNEGOTIATION') {
    if (Test-Path -LiteralPath "Env:$name") { throw "Clear $name." }
}
if ($env:PGSSLMODE -cne 'verify-full' -or !$env:PGSSLROOTCERT -or
    !(Test-Path -LiteralPath $env:PGSSLROOTCERT -PathType Leaf)) { throw 'Set verify-full and the reviewed CA file.' }
$body = [regex]::Match($up, '\ABEGIN;\n(?<body>[\s\S]*)\nCOMMIT;\n\z')
$marker = "-- INSERT VERIFIED $Migration TRANSACTION BODY HERE"
if (!$body.Success -or [regex]::Matches($sql,[regex]::Escape($marker)).Count -ne 1) { throw 'Unexpected migration transaction wrapper.' }
$sql = $sql.Replace($marker, $(if ($Action -eq 'Install') { $body.Groups['body'].Value } else { '' }))

$psql = (Get-Command psql -CommandType Application | Select-Object -First 1).Source
$connection = "host=$($target.endpoint) port=$($target.port) dbname=$($target.database) user=$($target.loginRole) sslmode=verify-full gssencmode=disable connect_timeout=5"
$arguments = @('-X','-w','-qAt','-v','ON_ERROR_STOP=1','-d',$connection,"--set=install=$($Action -eq 'Install')",
    "--set=inspect=$($Action -eq 'Inspect')","--set=expected_acl=$($target.routineAclSha256)",
    "--set=database=$($target.database)","--set=login=$($target.loginRole)","--set=owner=$($target.migrationOwner)",
    "--set=version=$($target.serverVersion)","--set=expected_ledger=$($target.ledgerSha256)",
    "--set=window_ends=$window","--set=migration_sha=$($pinned[$upPath])","--set=source_commit=$PackageCommit",
    '--command=\conninfo','--file=-')
if ($Migration -in '0029','0030') { $arguments = @("--set=expected_policy=$($target.policySha256)","--set=window_starts=$startUtc") + $arguments }
if ($Migration -eq '0030') { $arguments = @("--set=expected_holds=$($target.uploadHoldsSha256)") + $arguments }
$sql | & $psql @arguments
if ($LASTEXITCODE -ne 0) { throw 'Outcome unconfirmed. Inspect the approved target and ledger independently before retrying.' }
