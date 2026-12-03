[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('ReviewScope','RecordIntent','Arm','Status','Disarm','DisarmLegacy','OpenException','ExecuteException')][string]$Action,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$')][string]$Endpoint,
    [ValidateRange(1,65535)][int]$Port = 5432,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_-]{1,63}$')][string]$Database,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_-]{1,63}$')][string]$Login,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9_-]{1,63}$')][string]$Owner,
    [Parameter(Mandatory)][ValidateRange(150000,999999)][int]$ServerVersion,
    [guid]$CaseId,
    [string]$IntentFile,
    [string]$KeyFile,
    [string]$TallyReviewFile,
    [string]$ExceptionAuthorityFile,
    [ValidatePattern('^[a-f0-9]{64}$')][string]$IntentSha256
)
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false, $true)
foreach ($name in 'PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS','PGPASSWORD','PGSSLNEGOTIATION') {
    if (Test-Path -LiteralPath "Env:$name") { throw "Clear $name." }
}
if ($Endpoint -match '(?:^|[.-])pooler(?:[.-]|$)' -or !$env:PGSSLROOTCERT -or
    !(Test-Path -LiteralPath $env:PGSSLROOTCERT -PathType Leaf)) {
    throw 'Use the approved direct endpoint and existing trusted CA.'
}
if ($Action -ne 'OpenException' -and $CaseId -eq [guid]::Empty) { throw 'An exact case reference is required.' }
$psql = (Get-Command psql -CommandType Application | Select-Object -First 1).Source
$connection = "host=$Endpoint port=$Port dbname=$Database user=$Login sslmode=verify-full gssencmode=disable connect_timeout=5"

function Invoke-CaseSql([string]$Sql) {
    # All values are either validated identifiers or a hex/UUID/timestamp.
    # Pass the restricted subject through stdin, avoiding process arguments.
    $dbSql = @'
BEGIN;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';
SELECT current_database() = :'expected_database' AND session_user = :'expected_login'
   AND current_user = session_user AND NOT pg_is_in_recovery()
   AND current_setting('server_version_num') = :'expected_version' AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected target'; END $$;
\endif
SET LOCAL ROLE :"expected_owner";
SELECT current_user = :'expected_owner' AND NOT rolsuper
   AND current_user::regrole = (SELECT proowner FROM pg_proc
      WHERE oid=to_regprocedure('public.account_deletion_arm(uuid,text,text,text,timestamptz)'))
   AND EXISTS (SELECT FROM pg_proc WHERE oid=to_regprocedure('public.account_deletion_fence_restored_permits()')
     AND proowner=current_user::regrole AND obj_description(oid,'pg_proc')='0028_account_deletion_custody') AS owner_ok
FROM pg_roles WHERE rolname=current_user \gset
\if :owner_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected erasure owner or missing custody migration'; END $$;
\endif
'@
    $expires = if ($record) { ([DateTimeOffset]$record.expiresUtc).UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ssZ') } else { '' }
    $isExceptional = [bool]($record -and $record.exceptionReview)
    $scope = if ($record) { [string]$record.scopeSha256 } else { '' }
    $subject = if ($record) { [string]$record.subject } elseif ($exception) { [string]$exception.subject } else { '' }
    $arguments = @('-X','-w','-qAt','-v','ON_ERROR_STOP=1','-d',$connection,
        '-v',"expected_database=$Database",'-v',"expected_login=$Login",'-v',"expected_owner=$Owner",
        '-v',"expected_version=$ServerVersion",'-v',"case_id=$CaseId",'-v',"intent_sha=$IntentSha256",
        '-v',"scope_sha=$scope",'-v',"valid_until=$expires",'-v',"expect_exception=$isExceptional",
        '-v',"authority_sha=$authoritySha",'-v',"subject_fingerprint=$($exception.subjectFingerprint)",
        '-v',"email_sha=$($exception.emailSha256)",'-v',"authority_verified_at=$authorityVerifiedAt",'-f','-')
    $result = "\set subject '$subject'`n$dbSql`n$Sql`nCOMMIT;`n" | & $psql @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Database outcome unconfirmed. Preserve the intent and reconcile before retrying.' }
    $result
}

$record = $null
$exception = $null
$authoritySha = ''
$authorityVerifiedAt = ''
if ($ExceptionAuthorityFile) {
    if ($Action -notin 'OpenException','RecordIntent') { throw 'Use the independently recovered case for this action.' }
    $authorityBytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $ExceptionAuthorityFile).Path)
    if ($authorityBytes.Length -gt 8192) { throw 'Use the restricted exception reference record.' }
    $authoritySha = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($authorityBytes)).ToLowerInvariant()
    $exception = ConvertFrom-Json -InputObject ($utf8.GetString($authorityBytes))
    if ($exception.kind -cne 'account-deletion-exception-authority-v1' -or
        $exception.subject -cnotmatch '^[A-Za-z0-9_-]{1,128}$' -or
        $exception.subjectFingerprint -cnotmatch '^[a-f0-9]{64}$' -or
        $exception.emailSha256 -cnotmatch '^[a-f0-9]{64}$') {
        throw 'Exact verified exception authority required.'
    }
    $verified = [DateTimeOffset]$exception.verifiedAtUtc
    if ($verified -le [DateTimeOffset]::UtcNow.AddHours(-24) -or $verified -gt [DateTimeOffset]::UtcNow) {
        throw 'Independent identity verification must be current.'
    }
    $authorityVerifiedAt = $verified.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fffffff'Z'")
    foreach ($reference in $exception.identityRef,$exception.intentRef,$exception.ordinaryRecoveryRef,$exception.independentReviewRef) {
        if ($reference -isnot [string] -or !$reference.Trim() -or $reference.Length -gt 256) {
            throw 'Four private evidence references are required.'
        }
    }
}
if ($Action -eq 'OpenException') {
    if (!$exception -or (Read-Host 'Type VERIFIED EXCEPTION AUTHORITY after independent subject and request review') -cne 'VERIFIED EXCEPTION AUTHORITY') {
        throw 'No exception opening attempted.'
    }
    Invoke-CaseSql "SELECT public.account_deletion_open_exception(:'subject', :'subject_fingerprint', :'email_sha', :'authority_sha', :'authority_verified_at'::timestamptz);"
    return
}
$scopeQuery = "SELECT public.account_deletion_arm_scope(:'case_id'::uuid);"
if ($Action -eq 'DisarmLegacy') {
    if (!$IntentSha256 -or (Read-Host 'Type REVOKE LEGACY PERMIT after verifying the stale case and digest') -cne 'REVOKE LEGACY PERMIT') {
        throw 'No legacy revocation attempted.'
    }
    $result = Invoke-CaseSql "SELECT public.account_deletion_disarm(:'case_id'::uuid, :'intent_sha');"
    if ($result -cne 't') { throw 'Legacy revocation not confirmed. Preserve the original evidence and reconcile.' }
    'DISARMED'
    return
}
if ($Action -eq 'ReviewScope') {
    # Restricted output for the operator's current subject and external matching.
    $scope = ConvertFrom-Json -InputObject (Invoke-CaseSql $scopeQuery)
    [ordered]@{
        subject=$scope.subject; subjectFingerprint=$scope.scope.subjectFingerprint
        emailSha256=$scope.scope.emailSha256; awardedTallyIds=$scope.scope.tallyReferences
    } | ConvertTo-Json -Depth 4
    return
}
if (!$IntentFile -or !$KeyFile) { throw 'Supply the encrypted intent path and separately stored case key.' }
$folder = (Resolve-Path -LiteralPath ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($IntentFile)))).Path
$path = Join-Path $folder ([IO.Path]::GetFileName($IntentFile))
$keyPath = (Resolve-Path -LiteralPath $KeyFile).Path
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$caseTool = Join-Path $PSScriptRoot 'case-record.mjs'
if ($Action -eq 'RecordIntent') {
    if (Test-Path -LiteralPath $path) { throw 'Use a fresh intent filename in the approved encrypted location.' }
    if (!$TallyReviewFile) { throw 'Supply the verified Tally review, including an explicit result if no submissions match.' }
    $tally = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Resolve-Path -LiteralPath $TallyReviewFile).Path, $utf8))
    $snapshot = Invoke-CaseSql $scopeQuery
    $scope = ConvertFrom-Json -InputObject $snapshot
    $verifiedSubject = Read-Host 'Stable subject ID from independently verified authorization'
    if ($verifiedSubject -cne $scope.subject -or $verifiedSubject -cnotmatch '^[A-Za-z0-9_-]{1,128}$') {
        throw 'Verified subject and current request differ.'
    }
    $approval = Read-Host 'Verified authorization evidence reference'
    $disposition = Read-Host 'Reviewed publication, Blob and Tally disposition reference'
    $custody = Read-Host 'Approved independent encrypted custody reference'
    foreach ($value in $approval,$disposition,$custody) {
        if (!$value.Trim() -or $value.Length -gt 256) { throw 'Evidence references are required.' }
    }
    $validUntil = [DateTimeOffset]::ParseExact(
        (Read-Host 'Approval expiry UTC (yyyy-MM-ddTHH:mm:ssZ)'),"yyyy-MM-dd'T'HH:mm:ss'Z'",
        [Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::AssumeUniversal)
    if ($validUntil -le [DateTimeOffset]::UtcNow -or $validUntil -gt [DateTimeOffset]::UtcNow.AddHours(24)) { throw 'Choose an expiry within 24 hours.' }
    $record = [ordered]@{
        kind='account-deletion-arm-intent-v2'; caseId=$CaseId.ToString(); subject=$scope.subject
        endpoint=$Endpoint; port=$Port; database=$Database; owner=$Owner; serverVersion=$ServerVersion
        recordedUtc=[DateTimeOffset]::UtcNow.ToString('o'); expiresUtc=$validUntil.UtcDateTime.ToString('o')
        authorizationRef=$approval; dispositionRef=$disposition; custodyRef=$custody
        scopeSha256=$scope.scopeSha256; scope=$scope.scope; tallyReview=$tally
    }
    if ($scope.scope.exceptionAuthoritySha256) {
        if (!$exception -or $scope.scope.exceptionAuthoritySha256 -cne $authoritySha -or
            $scope.subject -cne $exception.subject -or $scope.scope.subjectFingerprint -cne $exception.subjectFingerprint -or
            $scope.scope.emailSha256 -cne $exception.emailSha256 -or $validUntil -gt $verified.AddHours(24)) {
            throw 'The reviewed exception authority and current scope differ.'
        }
        $record.exceptionReview = [ordered]@{
            authoritySha256=$authoritySha; subjectFingerprint=$exception.subjectFingerprint
            emailSha256=$exception.emailSha256; verifiedAtUtc=$authorityVerifiedAt
            identityRef=$exception.identityRef; intentRef=$exception.intentRef
            ordinaryRecoveryRef=$exception.ordinaryRecoveryRef; independentReviewRef=$exception.independentReviewRef
        }
    } elseif ($exception) {
        throw 'This is an ordinary request. Exception authority cannot be attached.'
    }
    $digest = ConvertTo-Json -InputObject $record -Depth 16 -Compress | & $node $caseTool seal $path $keyPath
    if ($LASTEXITCODE -ne 0 -or $digest -cnotmatch '^[a-f0-9]{64}$') { throw 'No arm attempted. Encrypted persistence was not confirmed.' }
    Write-Output "ARM_INTENT_RECORDED $digest"
    return
}

if (!$IntentSha256) { throw 'Supply the independently verified intent SHA-256.' }
$plaintext = & $node $caseTool read $path $keyPath $IntentSha256
if ($LASTEXITCODE -ne 0) { throw 'No database action attempted. Encrypted read-back was not confirmed.' }
$record = ConvertFrom-Json -InputObject $plaintext
$plaintext = $null
if ($record.kind -cne 'account-deletion-arm-intent-v2' -or $record.caseId -cne $CaseId.ToString() -or
    $record.endpoint -cne $Endpoint -or $record.port -ne $Port -or $record.database -cne $Database -or
    $record.owner -cne $Owner -or $record.serverVersion -ne $ServerVersion -or
    $record.subject -cnotmatch '^[A-Za-z0-9_-]{1,128}$' -or $record.scopeSha256 -cnotmatch '^[a-f0-9]{64}$' -or
    !$record.authorizationRef -or !$record.dispositionRef -or !$record.custodyRef) {
    throw 'Intent and approved target differ.'
}

switch ($Action) {
    'ExecuteException' {
        if (!$record.exceptionReview -or
            (Read-Host 'Type EXECUTE VERIFIED EXCEPTION after checking both approvals and independent custody') -cne 'EXECUTE VERIFIED EXCEPTION') {
            throw 'No exceptional erasure attempted.'
        }
        $result = Invoke-CaseSql "SELECT public.account_deletion_execute_exception(:'case_id'::uuid, :'subject', :'intent_sha');"
        if (!$result) { throw 'No current receipt. Preserve the case and independently reconcile.' }
        $result
    }
    'Arm' {
        $confirmation = Read-Host 'Type VERIFIED ARM INTENT after the backup custodian verifies the recovered case and key'
        if ($confirmation -cne 'VERIFIED ARM INTENT') { throw 'No database arm attempted.' }
        $snapshot = ConvertFrom-Json -InputObject (Invoke-CaseSql $scopeQuery)
        if ($snapshot.subject -cne $record.subject -or $snapshot.scopeSha256 -cne $record.scopeSha256 -or
            (ConvertTo-Json -InputObject $snapshot.scope -Compress -Depth 16) -cne
            (ConvertTo-Json -InputObject $record.scope -Compress -Depth 16)) {
            throw 'Current scope and retained intent differ. No database arm attempted.'
        }
        $id = Invoke-CaseSql "SELECT public.account_deletion_arm(:'case_id'::uuid, :'subject', :'scope_sha', :'intent_sha', :'valid_until'::timestamptz);"
        if ($id -cne $CaseId.ToString()) { throw 'Database arming outcome unconfirmed.' }
        'ARMED'
    }
    'Disarm' {
        $result = Invoke-CaseSql "SELECT public.account_deletion_disarm(:'case_id'::uuid, :'intent_sha');"
        if ($result -cne 't') { throw 'Disarm not confirmed. Check the receipt and preserve the external intent.' }
        'DISARMED'
    }
    'Status' {
        Invoke-CaseSql @'
-- Check a live scope only for an otherwise matching permit. Receipt recovery
-- must work even after the user and pending request have been erased.
SELECT NOT EXISTS (SELECT FROM public.account_deletion_receipt_store WHERE id=:'case_id'::uuid)
   AND EXISTS (SELECT FROM public.account_deletion_request WHERE id=:'case_id'::uuid
     AND user_id=:'subject' AND arm_intent_sha256=:'intent_sha' AND armed_scope_sha256=:'scope_sha'
     AND NOT (:'intent_sha'=ANY(revoked_arm_intents))
     AND least(armed_until,expires_at,:'valid_until'::timestamptz)>clock_timestamp()) AS inspect_scope \gset
\set scope_matches false
\set exception_approvals_match false
\if :inspect_scope
WITH live AS MATERIALIZED (SELECT public.account_deletion_arm_scope(:'case_id'::uuid) AS snapshot)
SELECT coalesce(snapshot->>'subject'=:'subject' AND snapshot->>'scopeSha256'=:'scope_sha',false) AS scope_matches
FROM live \gset
SELECT to_jsonb(r)->>'exception_authority_sha256' IS NOT NULL AS has_exception
FROM public.account_deletion_request r WHERE r.id=:'case_id'::uuid \gset
\if :has_exception
SELECT public.account_deletion_verify_exception(r, :'intent_sha') AS exception_approvals_match
FROM public.account_deletion_request r WHERE r.id=:'case_id'::uuid \gset
\endif
\endif

-- The trusted scope routine holds the subject, request and scope locks until
-- commit. Re-read the row and time after inspection before reporting a match.
SELECT CASE
 WHEN EXISTS (SELECT FROM public.account_deletion_receipt_store rcp WHERE id=:'case_id'::uuid
   AND arm_intent_sha256=:'intent_sha' AND expires_at>clock_timestamp()
   AND actor_tag=encode(sha256(convert_to(:'subject'||':'||nonce,'UTF8')),'hex')
   AND coalesce((to_jsonb(rcp)->>'exceptional')::boolean,false)=:'expect_exception'::boolean)
   AND NOT EXISTS (SELECT FROM public."user" WHERE id=:'subject')
   AND NOT EXISTS (SELECT FROM public.session WHERE "userId"=:'subject')
   AND NOT EXISTS (SELECT FROM public.account WHERE "userId"=:'subject')
   THEN 'ERASURE_RECEIPT_PRESENT'
 WHEN EXISTS (SELECT FROM public.account_deletion_receipt_store WHERE id=:'case_id'::uuid)
   THEN 'RECEIPT_REQUIRES_RECONCILIATION'
 WHEN :'intent_sha'=ANY(r.revoked_arm_intents) THEN 'ARM_REVOKED'
 WHEN r.arm_intent_sha256=:'intent_sha' THEN CASE
   WHEN least(r.armed_until,r.expires_at,:'valid_until'::timestamptz)<=clock_timestamp() THEN 'ARM_EXPIRED'
   WHEN r.user_id IS DISTINCT FROM :'subject' OR r.armed_scope_sha256 IS DISTINCT FROM :'scope_sha' THEN 'ARM_SCOPE_STALE'
   WHEN NOT :'inspect_scope'::boolean THEN 'OUTCOME_UNKNOWN'
   WHEN NOT :'scope_matches'::boolean THEN 'ARM_SCOPE_STALE'
   WHEN to_jsonb(r)->>'exception_authority_sha256' IS NOT NULL
      AND NOT :'exception_approvals_match'::boolean THEN 'ARM_AWAITING_CURRENT_INDEPENDENT_APPROVALS'
   ELSE 'ARM_MATCH' END
 WHEN r.arm_intent_sha256 IS NOT NULL THEN 'DIFFERENT_INTENT'
 WHEN r.id IS NOT NULL THEN 'REQUEST_PRESENT_UNARMED'
 ELSE 'OUTCOME_UNKNOWN'
END
FROM (VALUES (:'case_id'::uuid)) AS requested(id)
LEFT JOIN public.account_deletion_request r ON r.id=requested.id;
'@
    }
}
