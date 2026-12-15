# Temporary Google sign-in ingress diagnostic

The diagnostic is retired from the application source at this revision. The procedure below is the historical record for the authorized diagnostic build at `cf4a322533336866d4b3eb6e3d5142510e18e9de`. Keep the separate G5.2 acceptance record with that build and its serving host bindings.

This draft covers the remaining G5.2 trusted-ingress check. The nine canonical health responses, five hostname observations and accepted database qualification carry forward. Vercel traces and runtime telemetry did not provide the effective headers. The public alternate that must be accounted for is `financial-dashboard-woad-one.vercel.app`. [Accepted G5.2 ingress criteria](https://github.com/Physcratic/operator-downloads/blob/edd043d550250ba2235822bf98ce01903fb38770/g52-production-readonly-v2/INGRESS.md)

## Runtime boundary

`POST /api/operator/google-ingress` runs only on Vercel Production, with Google explicitly off and on the exact canonical or observed public alternate Host. An unset or invalid configuration, failed bearer authentication, query string, or request outside the 15-minute window returns an empty 404. The route sends cache-denial headers and makes no calls to the database, auth handlers, providers or counters. It creates no diagnostic records or application logs.

The response contains one classification for each of `x-forwarded-for` and `x-vercel-forwarded-for`. They are `absent`, `unusable`, or `normalized`. The last also carries a window-specific HMAC-SHA256 of the normalized address. One normalized value produces the same fingerprint across both headers and both hosts during the same window. The bearer token and fingerprint key are independent. The response never includes either secret or a raw address.

Better Auth 1.7.14 exports the same `getIP` used by the limiter, including the default IPv6 /64 normalization and no trusted-proxy list. The diagnostic closes if Better Auth would substitute a localhost fallback. The limiter uses `x-forwarded-for`. The Vercel-specific header is classified for comparison. Missing and unusable effective headers correspond to the existing shared fallback. A normalized value establishes syntax and equality only. The approved ingress architecture and hosted comparisons establish provenance.

## Separately approved operator window

1. Bind both hosts to the approved diagnostic deployment and confirm the existing protection behavior of the three other hostnames already observed. Carry forward the previous hostname results if their deployment binding and protection are unchanged. Keep Google explicitly off. Obtain separate owner approval for the diagnostic release and window.
2. Configure the following values only in the Vercel **Production** scope for the approved diagnostic deployment. Use fresh independent random keys for each window. In PowerShell 7, one call to `[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()` generates one value. Put it directly into the authorized secret workflow without shell output or command-line arguments.

   | Variable | Required value |
   | --- | --- |
   | `GOOGLE_INGRESS_DIAGNOSTIC_TOKEN` | 64 lowercase hex characters from 32 random bytes. Share only with the designated operators. |
   | `GOOGLE_INGRESS_DIAGNOSTIC_HMAC_KEY` | A separate 64-character lowercase hex value from 32 random bytes. Keep server-side. |
   | `GOOGLE_INGRESS_DIAGNOSTIC_START_UTC` | The approved start, in whole UTC seconds as `YYYY-MM-DDTHH:mm:ssZ`. Expires 15 minutes later. |
   | `GOOGLE_SIGN_IN_ENABLED` | Existing value `false`. |
   | `VERCEL_ENV` | Vercel system variable `production`. If the runtime does not expose it, the route stays unavailable. |

3. Authorize at most 12 sequential POSTs from two designated, known distinct egresses. On each host, take a baseline on both networks. From the first network only, send four comparisons: one single-valued and one multi-valued documentation-range canary for each forwarded header, one header at a time. The command enforces the operator request budget. The server-side bounds are the bearer, the host and the expiry. Satisfy the accepted G5.2 rate-cap requirement with a separately approved ingress rule or an explicit owner and architect approval of the bounded operator procedure. Use no retries or redirect following, and stop on any unexpected status, transport error or protection response.

   Run the following from each approved egress with transcription and request tracing off. Paste the token at the secure prompt. Set `$PrimaryEgress` to `$true` on the first egress or `$false` on the second. Only the sanitized JSON and observation labels are displayed.

   ```powershell
   $PrimaryEgress = $true
   $token = Read-Host 'Diagnostic bearer token' -AsSecureString
   $handler = [System.Net.Http.HttpClientHandler]::new()
   $handler.AllowAutoRedirect = $false
   $client = [System.Net.Http.HttpClient]::new($handler)
   $client.Timeout = [TimeSpan]::FromSeconds(8)
   $hostsToProbe = @('physcratic.com', 'financial-dashboard-woad-one.vercel.app')
   $blank = @{ Label = 'baseline'; Header = $null; Value = $null }
   $cases = @($blank)
   if ($PrimaryEgress) {
       $cases += @(
           @{ Label = 'xff-single'; Header = 'x-forwarded-for'; Value = '192.0.2.40' }
           @{ Label = 'xff-multiple'; Header = 'x-forwarded-for'; Value = '192.0.2.40, 198.51.100.12' }
           @{ Label = 'vercel-single'; Header = 'x-vercel-forwarded-for'; Value = '192.0.2.40' }
           @{ Label = 'vercel-multiple'; Header = 'x-vercel-forwarded-for'; Value = '192.0.2.40, 198.51.100.12' }
       )
   }
   try {
       foreach ($hostToProbe in $hostsToProbe) {
           foreach ($case in $cases) {
               $probe = [System.Net.Http.HttpRequestMessage]::new(
                   [System.Net.Http.HttpMethod]::Post, "https://$hostToProbe/api/operator/google-ingress"
               )
               try {
                   $probe.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new(
                       'Bearer', (ConvertFrom-SecureString $token -AsPlainText)
                   )
                   if ($case.Header) { $probe.Headers.Add($case.Header, $case.Value) }
                   $result = $client.Send($probe)
                   try {
                       if ([int]$result.StatusCode -ne 200) {
                           throw "Probe stopped at $hostToProbe ($([int]$result.StatusCode))."
                       }
                       try {
                           $observation = $result.Content.ReadAsStringAsync().GetAwaiter().GetResult() |
                               ConvertFrom-Json -AsHashtable -ErrorAction Stop
                       } catch { throw 'Non-JSON diagnostic response.' }
                       $reportedHeaders = @('x-forwarded-for', 'x-vercel-forwarded-for')
                       if ($observation -isnot [System.Collections.IDictionary] -or $observation.Count -ne 2) {
                           throw 'Unexpected response envelope.'
                       }
                       foreach ($headerName in $reportedHeaders) {
                           $field = $observation[$headerName]
                           if ($field -isnot [System.Collections.IDictionary]) { throw 'Unexpected header record.' }
                           $classification = $field['classification']
                           if ($classification -isnot [string]) { throw 'Unexpected classification.' }
                           switch -CaseSensitive ($classification) {
                               'normalized' {
                                   $fingerprint = $field['fingerprint']
                                   if ($field.Count -ne 2 -or $fingerprint -isnot [string] -or
                                       $fingerprint -cnotmatch '^[0-9a-f]{64}$') {
                                       throw 'Unexpected fingerprint.'
                                   }
                               }
                               { $_ -cin @('absent', 'unusable') } {
                                   if ($field.Count -ne 1) { throw 'Unexpected header record.' }
                               }
                               default { throw 'Unexpected classification.' }
                           }
                       }
                       "$hostToProbe / $($case.Label) $($observation | ConvertTo-Json -Compress)"
                   } finally { $result.Dispose() }
               } finally { $probe.Dispose() }
           }
       }
   } finally {
       $client.Dispose()
       $token.Dispose()
   }
   ```

4. Compare each case with its same-network, same-host baseline. Caller-supplied canaries must leave the effective `x-forwarded-for` classification and fingerprint unchanged. The two egresses must yield the expected distinct normalized keys where client-address visibility is required. Interpret the companion header against the approved proxy behavior. Account for the reachable alternate using trusted overwrite or verified denial/canonicalization, together with the separately accepted Google Host and Origin checks. An unexpected shared fallback, changed effective key, ambiguous ingress binding or undocumented proxy boundary leaves the gate open. The local tests cover absent and unusable input. A window with valid hosted values throughout establishes no hosted missing-metadata result.
5. Retain only the approved sanitized evidence in the operator record. Destroy the window secrets after use. Keep Google off until the existing ingress acceptance is recorded against the serving revision.

## Expiry and removal

The route rejects further probes when the window ends, including on a retained deployment that still has the original environment. Under separate owner authorization, remove the three `GOOGLE_INGRESS_DIAGNOSTIC_*` values and remove the diagnostic-only code and its entry in `scripts/csp/non-document-routes.json` on current main. Preserve later changes. Keep the review and sanitized acceptance evidence in the approved record. Deploy the removal through the normal authorized release path. Confirm an empty-credential POST yields no diagnostic JSON on both approved hostnames, without following redirects. The existing Google flag and rollout procedure remain governed by the Production runbook. [Production release runbook](GOOGLE_SIGN_IN_RELEASE.md)
