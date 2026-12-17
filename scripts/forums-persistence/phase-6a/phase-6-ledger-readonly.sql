\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL timezone = 'UTC';
SET LOCAL intervalstyle = 'postgres';
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
SET LOCAL idle_in_transaction_session_timeout = '15s';

SELECT current_database()=:'database'
 AND session_user=:'login' AND current_user=session_user
 AND current_setting('server_version_num')=:'version'
 AND inet_server_addr() IS NOT NULL
 AND :'ledger' IN ('physcratic_integration_migrations','physcratic_production_migrations')
 AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected Forums ledger inspection target'; END $$;
\endif

SELECT EXISTS (
 SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname=:'ledger' AND c.relkind='r'
 AND NOT (c.relrowsecurity OR c.relforcerowsecurity)
 AND (SELECT array_agg(a.attname::text||':'||format_type(a.atttypid,a.atttypmod)
       ORDER BY a.attname::text COLLATE "C")
      FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)
   =ARRAY['applied_at:timestamp with time zone','applied_by:text','id:text','result:text','sha256:text','source_commit:text']
) AS ledger_ok \gset
\if :ledger_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Expected unrestricted ledger table is unavailable'; END $$;
\endif

WITH ledger_rows AS (
 SELECT id, sha256, source_commit, applied_by, applied_at, result
 FROM public.:"ledger"
), encoded AS (
 SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY id COLLATE "C"),'[]'::jsonb) AS ledger
 FROM ledger_rows m
)
SELECT jsonb_build_object(
 'kind','forums-predecessor-ledger',
 'database',current_database(),
 'login',session_user,
 'serverVersion',current_setting('server_version_num'),
 'ledgerRelation',:'ledger',
 'ledgerSha256',encode(sha256(convert_to(ledger::text,'UTF8')),'hex'),
 'rowCount',jsonb_array_length(ledger),
 'duplicateIds',coalesce((SELECT jsonb_agg(id ORDER BY id COLLATE "C") FROM
    (SELECT id FROM ledger_rows GROUP BY id HAVING count(*)>1) AS duplicates),'[]'::jsonb),
 'duplicateNumberPrefixes',coalesce((SELECT jsonb_agg(prefix ORDER BY prefix COLLATE "C") FROM
    (SELECT left(id,4) AS prefix FROM ledger_rows WHERE id ~ '^[0-9]{4}(_|$)' GROUP BY 1 HAVING count(*)>1) AS duplicates),'[]'::jsonb),
 'rows',ledger
) FROM encoded;

WITH signatures(signature) AS (VALUES
 ('public.account_deletion_scope(text)'),
 ('public.account_deletion_arm_scope(uuid)'),
 ('public.account_deletion_arm(uuid,text,text,text,timestamp with time zone)'),
 ('public.account_deletion_fence_restored_permits()'),
 ('public.account_deletion_execute(text,text,text,text)'),
 ('public.account_deletion_execute_exception(uuid,text,text)'),
 ('public.account_deletion_execute_core(text,text,text,text,text)')
)
SELECT jsonb_build_object('kind','forums-canonical-routine-anchors','routines',
 jsonb_agg(jsonb_build_object('signature',s.signature,'exists',p.oid IS NOT NULL,
  'owner',pg_get_userbyid(p.proowner),'securityDefiner',p.prosecdef,
  'definitionSha256',CASE WHEN p.oid IS NOT NULL THEN
   encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') END
 ) ORDER BY s.signature COLLATE "C"))
FROM signatures s LEFT JOIN pg_proc p ON p.oid=to_regprocedure(s.signature);

SELECT jsonb_build_object('kind','forums-catalogue-anchors',
 'existingForumSchemas',coalesce((SELECT jsonb_agg(nspname ORDER BY nspname::text COLLATE "C")
   FROM pg_namespace WHERE nspname IN ('forum_fixture','forum_admission','forum_persistence')),'[]'::jsonb),
 'userDeleteTriggers',coalesce((SELECT jsonb_agg(jsonb_build_object('name',tgname,'enabled',tgenabled,
   'definitionSha256',encode(sha256(convert_to(pg_get_triggerdef(oid),'UTF8')),'hex'))
   ORDER BY tgname::text COLLATE "C")
   FROM pg_trigger WHERE tgrelid=to_regclass('public."user"') AND NOT tgisinternal AND (tgtype & 8)<>0),'[]'::jsonb)
);
ROLLBACK;
