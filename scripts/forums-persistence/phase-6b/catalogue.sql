-- Names, definitions and ACLs only. No table contents enter this fingerprint.
-- PostgreSQL can give two constraints the same name. Sort their full facts as the final tie-breaker.
WITH zones AS (
 SELECT oid,nspname,nspowner,nspacl FROM pg_namespace
 WHERE nspname IN ('forum_persistence','forum_admission','forum_canonical_bridge')
), relations AS (
 SELECT c.oid,c.relname,c.relowner,c.relkind,c.relacl,c.relrowsecurity,c.relforcerowsecurity,c.relpersistence,z.nspname
 FROM pg_class c JOIN zones z ON z.oid=c.relnamespace
 WHERE c.relkind IN ('r','S','i')
), facts(kind,identity,value) AS (
 SELECT 'schema',nspname,jsonb_build_array(pg_get_userbyid(nspowner),nspacl) FROM zones
 UNION ALL SELECT 'relation',format('%I.%I',nspname,relname),
  jsonb_build_array(relkind,pg_get_userbyid(relowner),relacl,relrowsecurity,relforcerowsecurity,relpersistence)
 FROM relations
 UNION ALL SELECT 'column',format('%I.%I.%I',r.nspname,r.relname,a.attname),
  jsonb_build_array(a.attnum,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attgenerated,a.attidentity,a.attacl,
    pg_get_expr(d.adbin,d.adrelid),CASE WHEN a.attcollation<>0 THEN a.attcollation::regcollation::text END)
 FROM relations r JOIN pg_attribute a ON a.attrelid=r.oid
 LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum
 WHERE r.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT 'constraint',format('%I.%I.%I',r.nspname,r.relname,c.conname),
  jsonb_build_array(pg_get_constraintdef(c.oid),c.convalidated)
 FROM relations r JOIN pg_constraint c ON c.conrelid=r.oid
 UNION ALL SELECT 'index',format('%I.%I',r.nspname,r.relname),
  jsonb_build_array(pg_get_indexdef(i.indexrelid),i.indisvalid,i.indisready,i.indislive)
 FROM relations r JOIN pg_index i ON i.indexrelid=r.oid
 UNION ALL SELECT 'sequence',format('%I.%I',r.nspname,r.relname),
  jsonb_build_array(s.seqtypid::regtype::text,s.seqstart,s.seqincrement,s.seqmax,s.seqmin,s.seqcache,s.seqcycle)
 FROM relations r JOIN pg_sequence s ON s.seqrelid=r.oid
 UNION ALL SELECT 'routine',format('%I.%I(%s)',z.nspname,p.proname,pg_get_function_identity_arguments(p.oid)),
  jsonb_build_array(pg_get_userbyid(p.proowner),p.proacl,p.prosecdef,pg_get_functiondef(p.oid))
 FROM zones z JOIN pg_proc p ON p.pronamespace=z.oid
 UNION ALL SELECT 'trigger',format('%I.%I.%I',r.nspname,r.relname,t.tgname),
  jsonb_build_array(t.tgenabled,pg_get_triggerdef(t.oid))
 FROM relations r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal
 UNION ALL SELECT 'policy',format('%I.%I.%I',r.nspname,r.relname,p.polname),
  jsonb_build_array(p.polpermissive,p.polcmd,
    ARRAY(SELECT CASE WHEN role=0 THEN 'PUBLIC' ELSE pg_get_userbyid(role)::text END FROM unnest(p.polroles) role),
    pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))
 FROM relations r JOIN pg_policy p ON p.polrelid=r.oid
 UNION ALL SELECT 'trigger','public.user.forums_require_erased',jsonb_build_array(tgenabled,pg_get_triggerdef(oid))
 FROM pg_trigger WHERE tgrelid='public."user"'::regclass AND tgname='forums_require_erased'
 UNION ALL SELECT 'default-acl',format('%s.%s',coalesce(z.nspname::text,'global'),a.defaclobjtype),to_jsonb(a.defaclacl)
 FROM pg_default_acl a LEFT JOIN zones z ON z.oid=a.defaclnamespace
 WHERE a.defaclrole='physcratic_forums_owner'::regrole AND (a.defaclnamespace=0 OR z.oid IS NOT NULL)
 UNION ALL SELECT 'owner-input-column',format('%I.%I.%s',c.relname,a.attname,e.privilege_type),
  jsonb_build_array(pg_get_userbyid(e.grantor),e.is_grantable)
 FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0
 CROSS JOIN LATERAL aclexplode(a.attacl) e
 WHERE c.relnamespace='public'::regnamespace AND e.grantee='physcratic_forums_owner'::regrole
)
SELECT encode(sha256(convert_to(jsonb_agg(jsonb_build_array(kind,identity,value)
  ORDER BY kind COLLATE "C",identity COLLATE "C",value::text COLLATE "C")::text,'UTF8')),'hex') AS actual_schema_sha,
 count(*) AS schema_fact_count
FROM facts \gset
