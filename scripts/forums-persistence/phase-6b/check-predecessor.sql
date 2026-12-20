-- The three public metadata pins are from the private Phase 6A capture.
SELECT EXISTS (
 SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname='physcratic_production_migrations' AND c.relkind='r'
 AND NOT (c.relrowsecurity OR c.relforcerowsecurity)
 AND (SELECT array_agg(a.attname::text||':'||format_type(a.atttypid,a.atttypmod)
       ORDER BY a.attname::text COLLATE "C")
      FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)
     =ARRAY['applied_at:timestamp with time zone','applied_by:text','id:text','result:text','sha256:text','source_commit:text']
) AS relation_ok \gset
\if :relation_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums migration ledger shape differs'; END $$;
\endif

-- Require a validated, immediate primary key backed by a live unique index
-- over id alone. A unique index without a constraint or a composite key is
-- insufficient. Inheritance would allow rows outside the parent's key.
WITH ledger AS (SELECT 'public.physcratic_production_migrations'::regclass AS oid)
SELECT EXISTS (
 SELECT FROM ledger l JOIN pg_attribute a ON a.attrelid=l.oid AND a.attname='id'
 JOIN pg_constraint c ON c.conrelid=l.oid AND c.contype='p' AND c.conkey=ARRAY[a.attnum]
 JOIN pg_index i ON i.indexrelid=c.conindid AND i.indrelid=l.oid
 WHERE a.attnotnull AND c.convalidated AND c.conenforced AND NOT c.condeferrable
   AND i.indisprimary AND i.indisunique AND i.indimmediate
   AND i.indisvalid AND i.indisready AND i.indislive
   AND i.indnkeyatts=1 AND i.indnatts=1 AND i.indkey[0]=a.attnum
   AND i.indpred IS NULL AND i.indexprs IS NULL
) AND NOT EXISTS (
 SELECT FROM ledger l JOIN pg_inherits h ON l.oid IN (h.inhparent,h.inhrelid)
) AS ledger_key_ok \gset
\if :ledger_key_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums migration ledger uniqueness differs'; END $$;
\endif

-- Install requires an empty 0035 prefix. The post-install receipt check
-- accounts for every row under that prefix.
SELECT count(*)=29 AND
 encode(sha256(convert_to(jsonb_agg(to_jsonb(m) ORDER BY id COLLATE "C")::text,'UTF8')),'hex')=
 'ac183239c44f960a761cd90c6394d9f9dd3a41ea65c6bf0d1ece97509e2f8f61'
 AS predecessor_ok
FROM public.physcratic_production_migrations m WHERE id !~ '^0035(_|$)' \gset

WITH anchors(signature,definition_sha,definer) AS (VALUES
 ('public.account_deletion_arm(uuid,text,text,text,timestamp with time zone)','11360cee9bb09e2365ebb123d7c805113d32a126fd40cab468227aa75d2326fc',false),
 ('public.account_deletion_arm_scope(uuid)','84a3f088c1282ed9d13aecf86606ce7f854f5a3319772b0f1bed17b85751d093',false),
 ('public.account_deletion_execute(text,text,text,text)','be3a1360751e4503548c92689c35a3f1bf84d83db135bcc192816af497e95d7a',true),
 ('public.account_deletion_execute_core(text,text,text,text,text)','f355c0f269bcf3661552f335cc166e8308e0fee06d90114603bda30737bcdc3f',false),
 ('public.account_deletion_execute_exception(uuid,text,text)','566da78f0d104fea4721c204f01a86e2058b67058d4fd9ba599ad9f54f1fdd25',false),
 ('public.account_deletion_fence_restored_permits()','a1ef315fafbabd5971748d8e9f62f25524d553ffc49188bd6953f5d6634297e6',false),
 ('public.account_deletion_scope(text)','ab3b98e68edc414f891c36a98be5075585d34540ccd8236ad2f04aee271fa769',false)
)
SELECT NOT EXISTS(
 SELECT FROM anchors a LEFT JOIN pg_proc p ON p.oid=to_regprocedure(a.signature)
 WHERE p.oid IS NULL OR p.proowner<>'neondb_owner'::regrole OR p.prosecdef<>a.definer
 OR encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')<>a.definition_sha
) AS anchors_ok \gset

WITH triggers AS (
 SELECT tgname,tgenabled,encode(sha256(convert_to(pg_get_triggerdef(oid),'UTF8')),'hex') AS definition_sha
 FROM pg_trigger WHERE tgrelid='public."user"'::regclass AND NOT tgisinternal AND (tgtype & 8)<>0
)
SELECT count(*)=CASE WHEN :'applied'::boolean THEN 2 ELSE 1 END
 AND count(*) FILTER (WHERE tgname='account_deletion_principal_user' AND tgenabled='O'
  AND definition_sha='9bda39d0328fed656fd157b0e4766a4af4bec0b4ae15e3ac77f49132d13deccf')=1
 AND count(*) FILTER (WHERE tgname='forums_require_erased' AND tgenabled='O')=
     CASE WHEN :'applied'::boolean THEN 1 ELSE 0 END AS delete_triggers_ok FROM triggers \gset

SELECT :'predecessor_ok'::boolean AND :'anchors_ok'::boolean AND :'delete_triggers_ok'::boolean
 AS predecessor_verified \gset
\if :predecessor_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums predecessor ledger, canonical routine or user-delete trigger differs'; END $$;
\endif
