# Forums Phase 6A read-only inspection

Run this only after the owner approves the read-only connection to the selected target. The connection may wake an idle compute. Leave the G3 Integration exclusive writer fence and automatic deployment denial in place.

Before connecting, compare the Neon project, branch ID, direct endpoint and hostname, database, inspection LOGIN and PostgreSQL version with the approved target plan. Check the endpoint-to-branch mapping in Neon. PostgreSQL can verify its database, LOGIN and version. The operator verifies the provider project and branch mapping. Record the serving binding and any difference from the inspection binding separately. Use the previously approved CA and protected PostgreSQL password file for that target.

In Windows PowerShell 5.1 or PowerShell 7, open a private directory and verify the ZIP SHA-256 against the architect review handoff **before** extracting or running anything. Substitute only the filename location when it differs from Downloads. Enter the published hash when prompted.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $zip = Join-Path $HOME 'Downloads\physcratic-forums-phase-6a-preflight.zip'
    $expectedZip = (Read-Host 'Published ZIP SHA-256').Trim()
    if ($expectedZip -notmatch '\A[a-f0-9A-F]{64}\z' -or
        (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expectedZip) {
        throw 'ZIP checksum differs.'
    }
    $kit = Join-Path $HOME 'physcratic-forums-phase-6a'
    if (Test-Path -LiteralPath $kit) { throw 'Use a fresh kit directory.' }
    Expand-Archive -LiteralPath $zip -DestinationPath $kit
    Set-Location -LiteralPath $kit
}
```

Run the following from the extracted directory after target approval. Use nonsecret account and endpoint identifiers. The protected password file stays on the machine. The script uses `psql` from PATH and verifies certificates and the direct hostname on the same connection used for SQL. It uses a single read-only repeatable-read transaction and rolls it back. The transaction has three-second lock and 15-second statement limits. The script refuses alternate host addressing, PostgreSQL services, password environment variables and injected options.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    if (!$env:PGSSLROOTCERT) { $env:PGSSLROOTCERT = Read-Host 'Full path to the approved CA file' }
    if (!$env:PGPASSFILE) { $env:PGPASSFILE = Read-Host 'Full path to the protected pgpass file' }
    $plan = @{
        Target = Read-Host 'Approved target (Integration or Production)'
        Endpoint = Read-Host 'Exact approved direct Neon hostname (without protocol or port)'
        Database = Read-Host 'Approved database name'
        Login = Read-Host 'Approved inspection LOGIN'
        ServerVersion = [int](Read-Host 'Approved server_version_num (180007 for PostgreSQL 18.7)')
        ReportPath = Join-Path (Get-Location).Path ('forums-ledger-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.jsonl')
    }
    .\Inspect-ForumsLedger.ps1 @plan
}
```

Port 5432 is the default. For a separately approved nondefault port, add `Port = <approved integer>` inside `$plan`. If PowerShell blocks the downloaded script under RemoteSigned, verify the ZIP hash again and run `Unblock-File -LiteralPath .\Inspect-ForumsLedger.ps1` for this file only. Follow any stricter managed execution policy.

Expected output consists of ledger row count, ledger SHA-256 and report SHA-256, followed by `FORUMS_PHASE_6A_CAPTURED_REVIEW_REQUIRED`. The report contains three JSON records with migration rows and digest, seven canonical routine anchors, and Forums schema and user-delete trigger anchors. Store it privately. Share only with the owner and architect through the approved private channel.

A nonzero psql exit, hash mismatch, target mismatch, unexpected relation shape or incomplete output stops without a published report. `FORUMS_PHASE_6A_REVIEW_HOLD` saves the report and stops on an empty ledger, duplicate ID, duplicate number prefix or an existing Forums schema. The architect reviews every captured ID, SQL hash, result and provenance against independently accepted records, as well as routine ownership, definitions and trigger evidence. Reported routine absence may be expected for an earlier approved predecessor. Unexplained rows, missing required anchors or mismatched receipts block package construction. A captured digest identifies the observed state. Accepting it as the installation predecessor is a separate decision.

No installation, grants, writer-fence change, deployment or activation is part of this procedure.
