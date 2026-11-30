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

SELECT current_database()=:'database' AND session_user=:'login' AND current_user=session_user
  AND NOT pg_is_in_recovery() AND current_setting('server_version_num')=:'version'
  AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname=session_user) AS target_ok \gset
\if :target_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected canonical 0027 target or LOGIN'; END $$;
\endif

-- Client TLS is attested by the wrapper's same-connection conninfo.
SELECT ssl AS backend_ssl, version AS backend_tls_protocol FROM pg_stat_ssl WHERE pid=pg_backend_pid();
SET LOCAL ROLE :"owner";
SELECT current_user=:'owner' AND NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
  AND current_user::regrole=(SELECT proowner FROM pg_proc WHERE oid=to_regprocedure('public.account_deletion_execute(text,text,text,text)'))
  AS owner_ok \gset
\if :owner_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Unexpected trusted erasure owner'; END $$;
\endif

\if :install
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1',0));
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
\endif

SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id),'[]')::text,'UTF8')),'hex') AS ledger_sha
FROM public.physcratic_production_migrations m WHERE id<>'0027_account_deletion_authorization' \gset
SELECT encode(sha256(convert_to(jsonb_agg(
  jsonb_build_array(p.proname,pg_get_userbyid(p.proowner),p.proacl::text,p.prosecdef,p.proconfig) ORDER BY p.proname
)::text,'UTF8')),'hex') AS routine_acl_sha
FROM pg_proc p WHERE p.oid IN (
  to_regprocedure('public.account_deletion_execute(text,text,text,text)'),
  to_regprocedure('public.account_deletion_open_request(text,text,text,text)'),
  to_regprocedure('public.account_deletion_upload_finished(text,text,text)'))
HAVING count(*)=3 \gset

SELECT (SELECT count(*) FROM public.physcratic_production_migrations WHERE id ~ '^0026($|_)')=1
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0024_external_medal_verification'
      AND sha256='d26253767fc8eb9feff4a42a04fc4c3d0f1ff15110e1db002a3742d58e6c87f9' AND result='verified')
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0026_account_deletion_blockers'
      AND sha256='3b904c1eb01fc75e5446744acc90474cdbe4aba62c6dffc95b9f7c35bfc6c78a'
      AND source_commit='ee236380364a0a0f96145ac1ac753cb5cca11c4f' AND applied_by=current_user AND result='verified')
 AND NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^00(2[89]|[3-9][0-9])($|_)')
 AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.account_deletion_policy'::regclass
   AND attname='permit_epoch' AND NOT attisdropped)
 AND to_regprocedure('public.account_deletion_fence_restored_permits()') IS NULL AS predecessor_ok \gset
\if :predecessor_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Missing reviewed 0024 or 0026, or a later schema is already present'; END $$;
\endif

\if :inspect
\set before_0027 true
\else
\set before_0027 :install
SELECT :'ledger_sha'=:'expected_ledger' AND :'routine_acl_sha'=:'expected_acl' AS evidence_matches \gset
\if :evidence_matches
\else
DO $$ BEGIN RAISE EXCEPTION 'Approved predecessor ledger or routine ACL changed'; END $$;
\endif
\endif

\if :before_0027
SELECT NOT EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id ~ '^0027($|_)')
 AND NOT EXISTS(SELECT FROM pg_attribute
   WHERE attrelid IN ('public.account_deletion_request'::regclass,'public.account_deletion_receipt_store'::regclass)
     AND attname IN ('arm_intent_sha256','armed_scope_sha256','armed_until','revoked_arm_intents') AND NOT attisdropped)
 AND NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('account_deletion_scope','account_deletion_arm_scope','account_deletion_arm','account_deletion_disarm'))
 AS ready_for_0027 \gset
\if :ready_for_0027
\else
DO $$ BEGIN RAISE EXCEPTION '0027 already exists or its catalogue is partially changed'; END $$;
\endif
\endif

\if :inspect
SELECT id,sha256,source_commit,applied_by,applied_at,result FROM public.physcratic_production_migrations ORDER BY id;
SELECT :'ledger_sha' AS ledger_sha256, :'routine_acl_sha' AS routine_acl_sha256;
COMMIT;
\echo AUTHORIZATION_0027_INSPECTED
\else
\if :install
SELECT clock_timestamp()<:'window_ends'::timestamptz AS window_open \gset
\if :window_open
\else
DO $$ BEGIN RAISE EXCEPTION 'Approved 0027 installation window ended'; END $$;
\endif

SET LOCAL search_path=public,pg_catalog,pg_temp;
-- INSERT VERIFIED 0027 TRANSACTION BODY HERE
SET LOCAL search_path=pg_catalog,public,pg_temp;
\endif

-- Same canonical routine bodies consumed by the 0028 predecessor check.
SELECT NOT EXISTS(
  SELECT FROM (VALUES
   ('account_deletion_arm(uuid,text,text,text,timestamptz)','224242fa5cec95c816dd86824466862d06bbf71af4e6ed25579c881e841a16fe',false),
   ('account_deletion_arm_scope(uuid)','687404fc22bc23b26724762369d4ca4a252c47f7f8b103505854a4f4b5e4a998',false),
   ('account_deletion_disarm(uuid,text)','ee6abf9d1bf449982d99ad2e79d565da72e1bda4daee21b1caef5861f5761244',false),
   ('account_deletion_execute(text,text,text,text)','14abb9b56a4786c4a6d30dd7e7fe23e37a1f11e08a04123247729b3c7ccbbb5d',true),
   ('account_deletion_open_request(text,text,text,text)','ef084b644a322fc303c47f35be715a0d769162f3e6b0987334b958d8168e813d',true),
   ('account_deletion_scope(text)','50928ad6303972eeea9f41ad0b5c83b21cdcc1782aad39e532c4d5806b3451a4',false),
   ('account_deletion_upload_finished(text,text,text)','f5c748153e8851a8a53fdb1e266d190d58d0e029607da76be7f81261c3542cea',true)
  ) expected(signature,body_sha256,security_definer)
  LEFT JOIN pg_proc p ON p.oid=to_regprocedure(format('public.%s',expected.signature))
  WHERE p.oid IS NULL OR p.proowner<>current_user::regrole OR p.prosecdef<>expected.security_definer
   OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog, public, pg_temp']::text[]
   OR encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')<>expected.body_sha256
   OR (NOT expected.security_definer AND (p.proacl IS NULL OR EXISTS (
     SELECT FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner OR a.grantor<>p.proowner)))
) AND NOT EXISTS(
 SELECT FROM (VALUES
   ('account_deletion_receipt_store','arm_intent_sha256','text',false),
   ('account_deletion_request','arm_intent_sha256','text',false),
   ('account_deletion_request','armed_scope_sha256','text',false),
   ('account_deletion_request','armed_until','timestamptz',false),
   ('account_deletion_request','revoked_arm_intents','text[]',true)
 ) expected(relation,column_name,type_name,required)
 WHERE NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=format('public.%I',expected.relation)::regclass
   AND a.attname=expected.column_name AND a.atttypid=expected.type_name::regtype AND a.attnotnull=expected.required
   AND NOT a.attisdropped)
) AND EXISTS(
 SELECT FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
 WHERE a.attrelid='public.account_deletion_request'::regclass AND a.attname='revoked_arm_intents'
   AND NOT a.attisdropped AND pg_get_expr(d.adbin,d.adrelid)=$expr$'{}'::text[]$expr$
) AND NOT EXISTS(
 SELECT FROM (VALUES
   ('account_deletion_receipt_store','account_deletion_receipt_store_arm_intent_sha256_check',
     $expr$(arm_intent_sha256 ~ '^[a-f0-9]{64}$'::text)$expr$),
   ('account_deletion_request','account_deletion_request_arm_intent_sha256_check',
     $expr$(arm_intent_sha256 ~ '^[a-f0-9]{64}$'::text)$expr$),
   ('account_deletion_request','account_deletion_request_armed_scope_sha256_check',
     $expr$(armed_scope_sha256 ~ '^[a-f0-9]{64}$'::text)$expr$),
   ('account_deletion_request','account_deletion_arm_fields',
     $expr$(num_nonnulls(arm_intent_sha256, armed_scope_sha256, armed_until) = ANY (ARRAY[0, 3]))$expr$)
 ) expected(relation,constraint_name,definition)
 WHERE NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid=format('public.%I',expected.relation)::regclass
   AND c.conname=expected.constraint_name AND c.contype='c' AND c.convalidated AND c.conenforced
   AND pg_get_expr(c.conbin,c.conrelid)=expected.definition)
) AND EXISTS(
 SELECT FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
 JOIN pg_index i ON i.indexrelid=c.conindid
 WHERE c.conrelid='public.account_deletion_request'::regclass AND c.contype='u' AND c.convalidated AND c.conenforced
   AND NOT c.condeferrable AND NOT c.condeferred AND i.indimmediate AND NOT i.indnullsnotdistinct
   AND NOT a.attisdropped AND a.attname='arm_intent_sha256' AND i.indisunique AND i.indisvalid AND i.indisready
) AND :'expected_acl'=(
 SELECT encode(sha256(convert_to(jsonb_agg(
   jsonb_build_array(p.proname,pg_get_userbyid(p.proowner),p.proacl::text,p.prosecdef,p.proconfig) ORDER BY p.proname
 )::text,'UTF8')),'hex') FROM pg_proc p WHERE p.oid IN (
   'public.account_deletion_execute(text,text,text,text)'::regprocedure,
   'public.account_deletion_open_request(text,text,text,text)'::regprocedure,
   'public.account_deletion_upload_finished(text,text,text)'::regprocedure)
) AS installed_ok \gset
\if :installed_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Canonical 0027 catalogue or routine ACL verification failed'; END $$;
\endif

\if :install
SELECT clock_timestamp()<:'window_ends'::timestamptz AS window_open \gset
\if :window_open
\else
DO $$ BEGIN RAISE EXCEPTION 'Approved 0027 window elapsed before ledger recording'; END $$;
\endif
INSERT INTO public.physcratic_production_migrations(id,sha256,source_commit,applied_by,result)
 VALUES('0027_account_deletion_authorization',:'migration_sha',:'source_commit',current_user,'verified');
\endif

SELECT (SELECT count(*) FROM public.physcratic_production_migrations WHERE id ~ '^0027($|_)')=1
 AND EXISTS(SELECT FROM public.physcratic_production_migrations WHERE id='0027_account_deletion_authorization'
    AND sha256=:'migration_sha' AND source_commit=:'source_commit' AND applied_by=current_user AND result='verified')
 AS ledger_ok \gset
\if :ledger_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Canonical 0027 ledger verification failed'; END $$;
\endif

SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id),'[]')::text,'UTF8')),'hex') AS ledger_sha256_0028
FROM public.physcratic_production_migrations m;
COMMIT;
\if :install
\echo AUTHORIZATION_0027_COMMITTED
\else
\echo AUTHORIZATION_0027_VERIFIED
\endif
\endif
