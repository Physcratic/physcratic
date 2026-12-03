\set ON_ERROR_STOP on
\if :install
BEGIN;
\else
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
\endif
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='45s';
SET LOCAL idle_in_transaction_session_timeout='15s';

SELECT current_database()=:'database' AND session_user=:'login' AND current_user=:'owner'
 AND current_user=session_user AND current_setting('server_version_num')=:'version' AND NOT pg_is_in_recovery()
 AND EXISTS (SELECT FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
   WHERE d.datname=current_database() AND r.rolname=current_user AND NOT r.rolsuper) AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected 0030 database or trusted owner'; END $$;
\endif

\if :install
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1',0)) AS locked \gset
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.account_deletion_policy,public.account_deletion_pending_upload IN SHARE MODE;
\endif
SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY id)::text,'UTF8')),'hex') AS ledger_before
 FROM public.physcratic_production_migrations m WHERE m.id<>'0030_account_deletion_automated_custody' \gset
SELECT :'ledger_before'=:'expected_ledger'
 AND EXISTS (SELECT FROM public.physcratic_production_migrations WHERE id='0029_account_deletion_exception'
   AND sha256='13db7e220daa22d172b7c62f17dba11401853108b6f30a632de26b4f81db56dd' AND applied_by=current_user AND result='verified')
 AND NOT EXISTS (SELECT FROM public.physcratic_production_migrations
   WHERE id ~ '^00[3-9][0-9]($|_)' AND id<>'0030_account_deletion_automated_custody')
 AND (SELECT count(*)=1 AND bool_and(approved AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')=:'expected_policy')
   FROM public.account_deletion_policy p)
 AND (SELECT count(*)=19 AND encode(sha256(convert_to(jsonb_agg(to_jsonb(h) ORDER BY provider,pathname)::text,'UTF8')),'hex')=:'expected_holds'
   FROM public.account_deletion_pending_upload h) AS accepted \gset
\if :accepted
\else
DO $$ BEGIN RAISE EXCEPTION '0030 predecessor ledger, retention policy or 19 upload holds differ'; END $$;
\endif

\if :install
SELECT clock_timestamp()>=:'window_starts'::timestamptz AND clock_timestamp()<:'window_ends'::timestamptz
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0030_account_deletion_automated_custody') AS ready \gset
\if :ready
\else
DO $$ BEGIN RAISE EXCEPTION '0030 already recorded or approved window closed'; END $$;
\endif
SET LOCAL search_path=public,pg_catalog,pg_temp;
-- INSERT VERIFIED 0030 TRANSACTION BODY HERE
SET LOCAL search_path=pg_catalog,public,pg_temp;
\endif

WITH routines(signature,definer) AS (VALUES
 ('account_deletion_prepare_automatic(text,text,text,text)',true),
 ('account_deletion_execute_automatic(text,text,text,text)',true),
 ('account_deletion_automatic_custody_scope(uuid,text)',true),
 ('account_deletion_attest_automatic(uuid,text,text,text)',true),
 ('account_deletion_prepare_automatic_exception(text,text,text,jsonb)',true),
 ('account_deletion_execute_automatic_exception(text,text,text,uuid,text)',true),
 ('account_deletion_cleanup_files(text,jsonb)',true),
 ('account_deletion_execute_core(text,text,text,text,text,boolean)',false),
 ('account_deletion_cleanup_core(text,text,jsonb,boolean)',false),
 ('account_deletion_verify_automatic_exception(public.account_deletion_request,text)',false),
 ('account_deletion_standing_evidence(text,text,jsonb,jsonb)',false),
 ('account_deletion_automatic_inventory(text,boolean)',false),
 ('account_deletion_standing_digest(text)',false)
), catalogue AS (
 SELECT r.*,p.* FROM routines r LEFT JOIN pg_proc p ON p.oid=to_regprocedure('public.'||r.signature)
)
SELECT NOT EXISTS(SELECT FROM catalogue p WHERE p.oid IS NULL OR p.proowner<>current_user::regrole
 OR p.prosecdef<>p.definer OR p.proacl IS NULL OR p.proconfig[1]<>'search_path=pg_catalog, public, pg_temp'
 OR EXISTS(SELECT FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner))
 AND (SELECT encode(sha256(convert_to(string_agg(pg_get_functiondef(oid),E'\n' ORDER BY signature),'UTF8')),'hex')
   FROM catalogue)='00dccd97eb26ece02d33d398757d97fe8c5fb9eee7153060515042a2423103d6'
 AND (SELECT encode(sha256(convert_to(jsonb_build_array(
   (SELECT jsonb_agg(jsonb_build_array(attrelid::regclass::text,attname,format_type(atttypid,atttypmod),attnotnull,
     pg_get_expr(d.adbin,d.adrelid)) ORDER BY attrelid::regclass::text,attnum)
    FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE a.attrelid IN ('public.account_deletion_request'::regclass,'public.account_deletion_receipt_store'::regclass)
    AND attnum>0 AND NOT attisdropped),
   (SELECT jsonb_agg(jsonb_build_array(conrelid::regclass::text,conname,pg_get_constraintdef(oid),convalidated,conenforced)
       ORDER BY conrelid::regclass::text,conname) FROM pg_constraint
    WHERE conrelid IN ('public.account_deletion_request'::regclass,'public.account_deletion_receipt_store'::regclass))
 )::text,'UTF8')),'hex'))='ce3c02ce7037af4bf8d4a0354b1d9b12f649a59fee47ec630c5d0e73f9f686d3'
 AND (SELECT count(*)=19 AND encode(sha256(convert_to(jsonb_agg(to_jsonb(h) ORDER BY provider,pathname)::text,'UTF8')),'hex')=:'expected_holds'
   FROM public.account_deletion_pending_upload h) AS catalogue_ok \gset
\if :catalogue_ok
\else
DO $$ BEGIN RAISE EXCEPTION '0030 disabled catalogue, privilege or upload hold verification failed'; END $$;
\endif

\if :install
SELECT clock_timestamp()<:'window_ends'::timestamptz AS still_approved \gset
\if :still_approved
\else
DO $$ BEGIN RAISE EXCEPTION '0030 approved window elapsed'; END $$;
\endif
INSERT INTO public.physcratic_production_migrations(id,sha256,source_commit,applied_by,result)
 VALUES('0030_account_deletion_automated_custody',:'migration_sha',:'source_commit',current_user,'verified');
\endif
SELECT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0030_account_deletion_automated_custody'
 AND sha256=:'migration_sha' AND source_commit=:'source_commit' AND applied_by=current_user AND result='verified') AS row_ok \gset
\if :row_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected 0030 ledger row'; END $$;
\endif
SELECT jsonb_build_object('predecessorSha256',:'ledger_before','policySha256',:'expected_policy',
 'uploadHoldsObserved',19,'uploadHoldsSha256',:'expected_holds','exact0030',to_jsonb(m),
 'fullLedgerSha256',(SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(x) ORDER BY id)::text,'UTF8')),'hex') FROM public.physcratic_production_migrations x))
 FROM public.physcratic_production_migrations m WHERE id='0030_account_deletion_automated_custody';
\if :install
COMMIT;
\echo AUTOMATION_0030_COMMITTED
\else
ROLLBACK;
\echo AUTOMATION_0030_VERIFIED_READ_ONLY
\endif
