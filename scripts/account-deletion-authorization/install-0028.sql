\set ON_ERROR_STOP on
\if :install
BEGIN;
\else
BEGIN READ ONLY;
\endif
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='45s';

SELECT current_database()=:'database' AND session_user=:'login' AND current_user=session_user
  AND NOT pg_is_in_recovery() AND current_setting('server_version_num')=:'version'
  AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname=session_user) AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected custody migration target or LOGIN'; END $$;
\endif
SET LOCAL ROLE :"owner";
SELECT current_user=:'owner' AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
  AND current_user::regrole=(SELECT proowner FROM pg_proc
       WHERE oid=to_regprocedure('public.account_deletion_execute(text,text,text,text)')) AS owner_ok \gset
\if :owner_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected trusted erasure owner'; END $$;
\endif

\if :install
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1',0));
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
\endif

SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id),'[]')::text,'UTF8')),'hex') AS ledger_sha
 FROM public.physcratic_production_migrations m WHERE id<>'0028_account_deletion_custody' \gset
SELECT :'ledger_sha'=:'expected_ledger'
 AND (SELECT count(*) FROM public.physcratic_production_migrations WHERE id ~ '^002[678]($|_)'
      AND id<>'0028_account_deletion_custody')=2
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0026_account_deletion_blockers'
      AND sha256='3b904c1eb01fc75e5446744acc90474cdbe4aba62c6dffc95b9f7c35bfc6c78a' AND result='verified')
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0027_account_deletion_authorization'
      AND sha256='de7fa4287c32f05c5c636be537ff1b09fa9d8f1df50e0d881d63906479c8f0e4' AND result='verified')
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^00(29|[3-9][0-9])($|_)') AS ledger_ok \gset
\if :ledger_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected ledger or missing canonical predecessors'; END $$;
\endif

\if :install
SELECT clock_timestamp()<:'window_ends'::timestamptz
  AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^0028($|_)') AS can_install \gset
\if :can_install
\else
DO $$ BEGIN RAISE EXCEPTION 'Custody migration already recorded or approved window closed'; END $$;
\endif

SET LOCAL search_path=public,pg_catalog,pg_temp;
-- INSERT VERIFIED 0028 TRANSACTION BODY HERE
SET LOCAL search_path=pg_catalog,public,pg_temp;

SELECT clock_timestamp()<:'window_ends'::timestamptz AS window_open \gset
\if :window_open
\else
DO $$ BEGIN RAISE EXCEPTION 'Approved custody window elapsed before ledger recording'; END $$;
\endif
INSERT INTO public.physcratic_production_migrations(id,sha256,source_commit,applied_by,result)
 VALUES('0028_account_deletion_custody',:'migration_sha',:'source_commit',current_user,'verified');
\endif

SELECT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0028_account_deletion_custody'
    AND sha256=:'migration_sha' AND source_commit=:'source_commit' AND applied_by=current_user AND result='verified')
 AND EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.account_deletion_fence_restored_permits()')
    AND p.proowner=current_user::regrole AND NOT p.prosecdef AND p.proacl IS NOT NULL
    AND obj_description(p.oid,'pg_proc')='0028_account_deletion_custody'
    AND p.proconfig=ARRAY['search_path=pg_catalog, public, pg_temp']
    AND NOT EXISTS(SELECT FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner))
 AND (SELECT encode(sha256(convert_to(string_agg(pg_get_functiondef(p.oid), E'\n' ORDER BY p.proname),'UTF8')),'hex')
      FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proowner=current_user::regrole AND p.proname IN (
       'account_deletion_open_request','account_deletion_scope','account_deletion_arm_scope',
       'account_deletion_arm','account_deletion_disarm','account_deletion_fence_restored_permits'))
     ='4c63a4c9302d664edbca504d75f22a4f1f280f19ad30c89c28f414a7aaadae01'
 AND encode(sha256(convert_to(pg_get_functiondef('public.account_deletion_execute(text,text,text,text)'::regprocedure),'UTF8')),'hex')
     ='c4aa4d374391e1667234e7fd9a1624b86f083e41b75ed59bbfbe95ce0cd8f0cf'
 AND EXISTS(SELECT FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
    WHERE c.conrelid='public.account_deletion_receipt_store'::regclass AND c.contype='u' AND c.convalidated
      AND NOT a.attisdropped AND a.attname='arm_intent_sha256') AS installed_ok \gset
\if :installed_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Custody ledger or catalogue verification failed'; END $$;
\endif
COMMIT;
\if :install
\echo CUSTODY_0028_COMMITTED
\else
\echo CUSTODY_0028_VERIFIED
\endif
