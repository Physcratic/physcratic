WITH expected AS (
 SELECT e.* FROM jsonb_to_recordset(:'replay_approval'::jsonb->'paths') AS e(
  provider text, pathname text, held boolean, hold_sha256 text, disposition text, reference text)
), actual AS (
 SELECT j.provider,j.pathname,h.provider IS NOT NULL AS held,j.state,
  encode(sha256(convert_to(to_jsonb(h)::text,'UTF8')),'hex') AS hold_sha256
 FROM public.account_deletion_outbox j LEFT JOIN public.account_deletion_pending_upload h USING(provider,pathname)
 WHERE j.deletion_id=(:'replay_approval'::jsonb->>'deletionId')::uuid
)
SELECT :'receipt'::jsonb->>'deletionId'=:'replay_approval'::jsonb->>'deletionId'
 AND (:'receipt'::jsonb->>'pendingObjects')::int=(SELECT count(*) FROM actual)
 AND (:'receipt'::jsonb->>'state')=CASE WHEN EXISTS(SELECT FROM actual)
     THEN 'database-erased-cleanup-pending' ELSE 'complete' END
 AND NOT EXISTS(SELECT FROM expected GROUP BY provider,pathname HAVING count(*)<>1)
 AND NOT EXISTS(SELECT FROM expected WHERE nullif(btrim(reference),'') IS NULL OR
   NOT coalesce((disposition,held) IN (('held',true),('restore-outbox',false),('external-pending',false)),false))
 AND NOT EXISTS(
  SELECT FROM actual a FULL JOIN (SELECT * FROM expected WHERE disposition<>'external-pending') e USING(provider,pathname)
  WHERE a.provider IS NULL OR e.provider IS NULL OR a.held IS DISTINCT FROM e.held
   OR a.hold_sha256 IS DISTINCT FROM e.hold_sha256 OR a.state NOT IN ('pending','leased')
 ) AND (:'replay_approval'::jsonb->>'expiresAt')::timestamptz>clock_timestamp() AS reconciliation_ok \gset
\if :reconciliation_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic replay receipt or custody obligation differs'; END $$;
\endif
