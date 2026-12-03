# Protected account deletion acceptance

Use this checklist for the reviewed 0029 candidate. Arrow executes and Akhtar independently witnesses from a separate account and device. Preserve the public off-state deployment, the Integration Deny fence, all three shared flags off, retry zero, all recovery assets and all 19 original upload hold generations. Every hosted step and public promotion needs its own bounded approval.

## Before staging

1. Match the installed exact policy and 0029 ledger record using the 0029 read-only postflight before any fixture is created. Record the verified policy digest and the 30/90/90/7 intervals. Carry forward the accepted receipt, custody, Tally, dedicated LOGIN and storage evidence. Verify the two historical copies are quarantined and all reopen paths remain restricted. Only independently reconciled databases with all required committed writes and erasures and applicable Auth continuity may reopen.
2. Bind the existing eraser and operator credentials only under separate authorization using the two dedicated Production-sensitive variables. Keep the ordinary database binding unchanged. Check both candidate and fallback source versions against 0029. Maintain a compatible flag-off rollback deployment on the intact database. [Binding and fallback instructions](https://github.com/Physcratic/operator-downloads/blob/fdb074db3a6230724d93500825a9d16c3bdc4221/account-deletion-operator-2026-12-03/README.md#4-bind-only-under-separate-approval)
3. In the existing protected staging mechanism use two synthetic verified subjects and one unaffected verified control. Reuse both founders' qualified accounts and the existing Blob store. Attach one terminal synthetic private object to the ordinary case and one separately approved synthetic held object to the exceptional case. Use existing writer/read paths and independent custody. Record exact private IDs, expected disposition, starting hold generations, approved start/end and follow-up for the synthetic hold before writes. A fixture reference, case record, path, password or token belongs only in the existing private evidence location. If the held state cannot be produced safely using the approved controls, stop.

## One bounded staged acceptance

1. **Check protection and bindings.** From the exact clean reviewed checkout, stage with `vercel deploy --prod --skip-domain --env ACCOUNT_DELETION_ENABLED=true` only under separate deployment and candidate configuration approval. Record the exact generated protected deployment and original public alias IDs and SHAs. Verify unauthenticated outside access fails, protected sign-in and same-origin requests work, and both public deletion routes stay off. Keep the candidate's other flags off and native Better Auth deletion disabled. Witness route-specific use of the two exact direct LOGINs through redacted configuration and private aggregate session metadata with no query text. Confirm the normal synthetic writer, intended Production private store ID and credential mode, private read and both registry namespace mappings. Use one binding exercise only when both namespaces demonstrably share the store and mode. Verify a different or unknown mapping separately before release.
2. **Run the ordinary case.** Use a verified recent session and current password in Settings. Record pending authorization and the intact subject. Arrow prepares the exact scope and encrypted record. Akhtar independently retrieves the exact encrypted version and separate key. Arm the matching permit. Resume from the original browser tab, verify account, credential and session removal, and verify the receipt in the original tab while signed out. A different capability must fail to recover it. Record pending cleanup and confirm the control account still works.
3. **Run the exceptional case.** Casually knowing a display name, alternate address or support claim supplies no identity evidence. For the synthetic case, separately document the verified ownership, explicit erasure instruction and inability to recover ordinary proof, with exact stable subject fingerprint, live email digest and verification timestamp. Arrow and Akhtar independently decide the same exact identity, authority and disposition. Use [OpenException, custody and arming](README.md#exceptional-requester-without-recoverable-account-proof). Before execution, test that the ordinary route cannot use the exceptional permit, a stale or incorrect reviewer credential cannot approve, and one reviewer including a duplicate approval cannot make the permit executable. Arrow and Akhtar then approve via the existing protected operator route using their own fresh sessions and current credentials. Require `ARM_MATCH`. Execute once as the trusted owner with the recovered case. Reconcile receipt-first from the same case and digest. Check that the account, credentials and sessions are removed and that the receipt leaves held cleanup pending. The control account remains usable and its unrelated data remains intact. Any uncertain result leaves the case open with custody intact.
4. **Fence global cleanup.** Before every cleanup call, have Akhtar verify the authorized fixture inventory and fence all other erasure and cleanup writers, including older accessible deployments and previous privileged sessions. The operator action can purge expiry rows across all subjects and claim any eligible job. Require the two exact expected outbox IDs and their exact private paths, correct subject association and hold generation, zero other open jobs, zero leases and zero expiry rows due through the approved window. An empty current eligibility set alone does not establish safety. Use the count-only SQL below while the verified fence stays in force.
5. **Verify both file dispositions.** Use the existing admin cleanup action for the terminal test object, under the approved fresh admin session. Confirm exact origin absence, leased acknowledgement, and terminal ordinary receipt state. Independently check the exceptional held file's origin, app denial, exact path, confirmed presence and dependencies. Use an exact-path operation only with separate approval, then verify origin and app denial while preserving the held marker, pending job and pending receipt. Never count absence alone as terminal upload evidence. Preserve all 19 original holds and their generations. Keep the synthetic held obligation in the private queue if it remains unresolved.
6. **Close and decide.** Withdraw candidate test access using the approved procedure and verify the original public alias and control account. Compare recorded effective policy/custody/role/storage evidence against the exact candidate and signed private checklist. The 0029 installer Verify is an empty-state cutover check and belongs before fixture creation. For post-test review, compare the pinned policy singleton with its pre-test fingerprint using a read-only owner observation. Do not rerun a mutation or attempt recovery by rewinding the database. Any unexpected policy change, real-account effect, marker change, ambiguity or unfenced copy fails qualification. After Akhtar accepts the resolution and the owner approves public activation separately, promote only the verified commit and settings. Verify the serving alias, public routes, unchanged other flags and operational queue. Keep the compatible flag-off return path ready.

## Count-only cleanup evidence

Use the approved direct TLS owner connection and the original terminal and held fixture identifiers. Compare the two associated receipt IDs and pathnames privately first. Run immediately before cleanup while the authorized writer and expiry fence remains active.

~~~sql
BEGIN READ ONLY;
WITH expiry AS (
 SELECT count(*) AS n FROM (
  SELECT expires_at FROM public.account_deletion_evidence
  UNION ALL SELECT expires_at FROM public.account_deletion_access
  UNION ALL SELECT expires_at FROM public.account_deletion_request
  UNION ALL SELECT expires_at FROM public.account_deletion_case_link
  UNION ALL SELECT expires_at FROM public.account_deletion_receipt_store
 ) e WHERE expires_at <= :'window_until'::timestamptz
), jobs AS (
 SELECT o.id,o.deletion_id,o.state,o.available_at,
 EXISTS (SELECT FROM public.account_deletion_pending_upload h
   WHERE h.provider=o.provider AND h.pathname=o.pathname) AS held
 FROM public.account_deletion_outbox o
)
SELECT
 count(*) FILTER (WHERE id=:'terminal_job'::uuid AND deletion_id=:'ordinary_receipt'::uuid
   AND NOT held AND state='pending' AND available_at<=clock_timestamp()) AS terminal_eligible,
 count(*) FILTER (WHERE id=:'terminal_job'::uuid AND deletion_id=:'ordinary_receipt'::uuid
   AND NOT held AND state='complete') AS terminal_complete,
 count(*) FILTER (WHERE id=:'held_job'::uuid AND deletion_id=:'exceptional_receipt'::uuid
   AND held AND state='pending') AS held_pending,
 count(*) FILTER (WHERE state<>'complete' AND NOT (
   (id=:'terminal_job'::uuid AND deletion_id=:'ordinary_receipt'::uuid)
   OR (id=:'held_job'::uuid AND deletion_id=:'exceptional_receipt'::uuid))) AS other_open_jobs,
 count(*) FILTER (WHERE state='leased') AS leases,
 (SELECT n FROM expiry) AS expiry_risks
FROM jobs;
ROLLBACK;
~~~

Before the terminal cleanup require one terminal eligible and one held pending. After acknowledgement require one terminal complete and one held pending. Both checks require zero other open jobs, leases and expiry risks. Keep the exact private evidence through the approved retention window.
