\set ON_ERROR_STOP on
\if :install
BEGIN;
\else
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
\endif
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL intervalstyle='postgres';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='45s';
SET LOCAL idle_in_transaction_session_timeout='15s';

SELECT current_database()=:'database' AND session_user=:'login' AND current_user=session_user
  AND current_user=:'owner' AND current_setting('server_version_num')=:'version' AND NOT pg_is_in_recovery()
  AND EXISTS (SELECT FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
     WHERE d.datname=current_database() AND r.rolname=current_user AND NOT r.rolsuper)
 AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected 0029 database or trusted owner'; END $$;
\endif

\if :install
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1',0)) AS migration_lock \gset
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.account_deletion_policy, public.account_deletion_pending_upload IN SHARE MODE;
\endif

SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY id)::text,'UTF8')),'hex') AS ledger_before
FROM public.physcratic_production_migrations m WHERE id<>'0029_account_deletion_exception' \gset
SELECT :'ledger_before'=:'expected_ledger'
 AND :'expected_ledger'='50bb4a002542b6f43932d964f4b18ebd27ace73262a304b2df8f730579cf7807'
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0028_account_deletion_custody'
  AND sha256='82d90f965cdf65ee532c0ec55bee2fd4785e38ec55c4b2c91de24396a0bccea6'
  AND source_commit='f25ec4b0989c2dba32776fe85f35a7965b1fe521'
  AND applied_by='neondb_owner' AND applied_at='2026-11-30T18:30:26.280278+00:00'::timestamptz AND result='verified')
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^00(29|[3-9][0-9])($|_)'
  AND id<>'0029_account_deletion_exception') AS ledger_ok \gset
\if :ledger_ok
\else
DO $$ BEGIN RAISE EXCEPTION '0029 predecessor ledger differs from accepted evidence'; END $$;
\endif

SELECT count(*)=1 AND coalesce(bool_and(approved AND approved_at<=clock_timestamp() AND permit_epoch IS NOT NULL
  AND receipt_lifetime::text='30 days' AND max_evidence_lifetime::text='90 days'
  AND access_lifetime::text='90 days' AND max_review_gap::text='7 days'
  AND encode(sha256(convert_to(to_jsonb(p)::text,'UTF8')),'hex')=:'expected_policy'),false) AS policy_ok
 FROM public.account_deletion_policy p \gset
SELECT count(*)=19 AS holds_ok,
  encode(sha256(convert_to(jsonb_agg(to_jsonb(h) ORDER BY provider,pathname)::text,'UTF8')),'hex') AS holds_sha
 FROM public.account_deletion_pending_upload h \gset
SELECT NOT (EXISTS(SELECT FROM public.account_deletion_receipt_store)
 OR EXISTS(SELECT FROM public.account_deletion_request) OR EXISTS(SELECT FROM public.account_deletion_outbox)
 OR EXISTS(SELECT FROM public.account_deletion_evidence) OR EXISTS(SELECT FROM public.account_deletion_access)
 OR EXISTS(SELECT FROM public.account_deletion_case_link) OR EXISTS(SELECT FROM public.account_deletion_mutation))
 AS empty_ok \gset
SELECT :'policy_ok'::boolean AND :'holds_ok'::boolean AND :'empty_ok'::boolean AS preflight_ok \gset
\if :preflight_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected policy, hold count or erasure state'; END $$;
\endif

-- Check both stages. This also refuses indirect role access and default ACLs
-- before the new routines are exposed.
WITH roles AS (SELECT oid,rolname,rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls
 FROM pg_roles WHERE rolname IN ('physcratic_runtime_app','physcratic_account_eraser','physcratic_account_operator')),
 contracts(sig,allowed) AS (VALUES
 ('account_deletion_open_request(text,text,text,text)','physcratic_account_eraser'),
 ('account_deletion_execute(text,text,text,text)','physcratic_account_eraser'),
 ('account_deletion_receipt(text)','physcratic_account_eraser'),
 ('account_deletion_evidence_control(text,text,text,text,jsonb)','physcratic_account_operator'),
 ('account_deletion_cleanup(text,text,text,text,jsonb)','physcratic_account_operator'))
SELECT (SELECT count(*)=3 FROM roles) AND NOT EXISTS (
 SELECT FROM roles r WHERE NOT rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls
 OR pg_has_role(r.oid,current_user::regrole,'MEMBER') OR has_schema_privilege(r.oid,'public','CREATE')
 OR EXISTS(SELECT FROM roles other WHERE other.oid<>r.oid AND pg_has_role(r.oid,other.oid,'MEMBER'))
 OR EXISTS(SELECT FROM contracts c WHERE has_function_privilege(r.oid,'public.'||c.sig,'EXECUTE') IS DISTINCT FROM (r.rolname=c.allowed)
   OR has_function_privilege(r.oid,'public.'||c.sig,'EXECUTE WITH GRANT OPTION'))
 OR EXISTS(SELECT FROM unnest(ARRAY['public.account_deletion_request','public.account_deletion_receipt_store',
       'public.account_deletion_policy']) rel WHERE
   has_table_privilege(r.oid,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_any_column_privilege(r.oid,rel,'SELECT,INSERT,UPDATE,REFERENCES'))
 ) AS roles_ok \gset
\if :roles_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected runtime or service privilege'; END $$;
\endif

\if :install
SELECT clock_timestamp()>=:'window_starts'::timestamptz AND clock_timestamp()<:'window_ends'::timestamptz
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^0029($|_)') AS can_install \gset
\if :can_install
\else
DO $$ BEGIN RAISE EXCEPTION '0029 already recorded or approved window closed'; END $$;
\endif
SET LOCAL search_path=public,pg_catalog,pg_temp;
-- INSERT VERIFIED 0029 TRANSACTION BODY HERE
SET LOCAL search_path=pg_catalog,public,pg_temp;
\endif

WITH expected(signature,definer,is_private) AS (VALUES
 ('account_deletion_open_exception(text,text,text,text,timestamptz)',false,true),
 ('account_deletion_review_exception(text,jsonb)',false,true),
 ('account_deletion_verify_exception(account_deletion_request,text)',false,true),
 ('account_deletion_execute_core(text,text,text,text,text)',false,true),
 ('account_deletion_execute_exception(uuid,text,text)',false,true),
 ('account_deletion_execute(text,text,text,text)',true,false),
 ('account_deletion_open_request(text,text,text,text)',true,false),
 ('account_deletion_evidence_control(text,text,text,text,jsonb)',true,false),
 ('account_deletion_arm_scope(uuid)',false,true)
), procs AS (
 SELECT e.*,p.* FROM expected e LEFT JOIN pg_proc p ON p.oid=to_regprocedure('public.'||e.signature)
)
SELECT NOT EXISTS(SELECT FROM procs p WHERE p.oid IS NULL OR p.proowner<>current_user::regrole OR p.prosecdef<>p.definer
 OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, public, pg_temp']
 OR p.proacl IS NULL OR EXISTS(SELECT FROM aclexplode(p.proacl) a WHERE a.grantee=0 OR (p.is_private AND a.grantee<>p.proowner))
 OR (p.is_private AND EXISTS(SELECT FROM pg_roles r WHERE r.rolname IN
  ('physcratic_runtime_app','physcratic_account_eraser','physcratic_account_operator')
  AND has_function_privilege(r.oid,p.oid,'EXECUTE'))))
 AND (SELECT encode(sha256(convert_to(string_agg(pg_get_functiondef(oid),E'\n' ORDER BY signature),'UTF8')),'hex')
   FROM procs)='7f97429c55fcabc0440c9231bec9e5ab0ac4bfa18dac5328c6891d2a9b13c9da'
 AND EXISTS(SELECT FROM pg_index WHERE indexrelid=to_regclass('public.account_deletion_exception_authority')
  AND indisunique AND indisvalid AND indisready
  AND pg_get_indexdef(indexrelid)='CREATE UNIQUE INDEX account_deletion_exception_authority ON public.account_deletion_request USING btree (exception_authority_sha256) WHERE (exception_authority_sha256 IS NOT NULL)')
 AND (SELECT encode(sha256(convert_to(jsonb_build_array(
  (SELECT jsonb_agg(jsonb_build_array(attrelid::regclass::text,attname,format_type(atttypid,atttypmod),attnotnull,
    pg_get_expr(d.adbin,d.adrelid)) ORDER BY attrelid::regclass::text,attnum)
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
   WHERE a.attrelid IN ('public.account_deletion_request'::regclass,'public.account_deletion_receipt_store'::regclass)
      AND attnum>0 AND NOT attisdropped),
  (SELECT jsonb_agg(jsonb_build_array(conrelid::regclass::text,conname,pg_get_constraintdef(oid),convalidated)
    ORDER BY conrelid::regclass::text,conname) FROM pg_constraint
    WHERE conrelid IN ('public.account_deletion_request'::regclass,'public.account_deletion_receipt_store'::regclass))
 )::text,'UTF8')),'hex'))='c56d847fc12161740e24968630ad8603c63e6908eab7b2a56a7708d81bc0cceb'
 AND (SELECT count(*)=19 AND encode(sha256(convert_to(jsonb_agg(to_jsonb(h) ORDER BY provider,pathname)::text,'UTF8')),'hex')=:'holds_sha'
  FROM public.account_deletion_pending_upload h) AS catalogue_ok \gset
\if :catalogue_ok
\else
DO $$ BEGIN RAISE EXCEPTION '0029 catalogue, private execution boundary or upload hold verification failed'; END $$;
\endif

\if :install
SELECT clock_timestamp()<:'window_ends'::timestamptz AS window_open \gset
\if :window_open
\else
DO $$ BEGIN RAISE EXCEPTION '0029 approved window elapsed'; END $$;
\endif
INSERT INTO public.physcratic_production_migrations(id,sha256,source_commit,applied_by,result)
 VALUES('0029_account_deletion_exception',:'migration_sha',:'source_commit',current_user,'verified');
\endif
SELECT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0029_account_deletion_exception'
 AND sha256=:'migration_sha' AND source_commit=:'source_commit' AND applied_by=current_user AND result='verified') AS row_ok \gset
\if :row_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected 0029 ledger row'; END $$;
\endif
SELECT jsonb_build_object('predecessorSha256',:'ledger_before','policySha256',:'expected_policy',
 'uploadHoldsObserved',19,'uploadHoldsSha256',:'holds_sha','exact0029',to_jsonb(m),
 'fullLedgerSha256',(SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(x) ORDER BY id)::text,'UTF8')),'hex') FROM public.physcratic_production_migrations x))
 FROM public.physcratic_production_migrations m WHERE id='0029_account_deletion_exception';
\if :install
COMMIT;
\echo EXCEPTION_0029_COMMITTED
\else
ROLLBACK;
\echo EXCEPTION_0029_VERIFIED_READ_ONLY
\endif
