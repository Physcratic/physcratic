-- Check the security-relevant objects added by the two new predecessors.
-- The synthetic ledger separately requires the complete reviewed SQL hashes.
WITH expected_practice(name) AS (VALUES
 ('practice_point_award'), ('practice_point_day'), ('practice_point_assist'),
 ('practice_point_settings'), ('practice_point_rate')
), practice AS (
 SELECT t.oid, t.relowner, t.relacl, t.relrowsecurity, t.relforcerowsecurity,
        a.attnum AS user_column
 FROM expected_practice e
 JOIN pg_class t ON t.oid=to_regclass('public.'||e.name) AND t.relkind='r'
 JOIN pg_attribute a ON a.attrelid=t.oid AND a.attname='user_id'
   AND a.attnum>0 AND NOT a.attisdropped AND a.attnotnull AND a.atttypid='text'::regtype
), authored_functions(oid) AS (VALUES
 (to_regprocedure('public.authored_statement_v1(jsonb,integer)')),
 (to_regprocedure('public.authored_statement_blocks_v1(jsonb)'))
)
SELECT
 (SELECT count(*)=5 AND bool_and(
    t.relowner='neondb_owner'::regrole AND NOT t.relrowsecurity AND NOT t.relforcerowsecurity
    AND EXISTS(
     SELECT FROM pg_constraint c
     WHERE c.conrelid=t.oid AND c.contype='f' AND c.confrelid='public."user"'::regclass
       AND c.conkey=ARRAY[t.user_column] AND c.confdeltype='c' AND c.convalidated AND c.conenforced
       AND c.confkey=ARRAY[(SELECT attnum FROM pg_attribute
                            WHERE attrelid='public."user"'::regclass AND attname='id')]
    )
    AND NOT EXISTS (
      SELECT FROM aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) acl
      WHERE acl.grantee=0
    )
 ) FROM practice t)
 AND (SELECT count(*)=2 AND bool_and(
   p.proowner='neondb_owner'::regrole AND NOT p.prosecdef AND p.provolatile='i' AND p.proisstrict
   AND p.proconfig=ARRAY['search_path=pg_catalog']
 ) FROM authored_functions f JOIN pg_proc p USING(oid))
 AND EXISTS(
   SELECT FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
   WHERE c.oid=to_regclass('public.authored_revision_statement_v1_idx')
     AND c.relowner='neondb_owner'::regrole AND i.indrelid='public.authored_revision'::regclass
     AND i.indisvalid AND i.indisready AND i.indislive AND i.indexprs IS NOT NULL AND i.indpred IS NOT NULL
     AND EXISTS (
       SELECT FROM pg_depend d WHERE d.classid='pg_class'::regclass AND d.objid=c.oid
       AND d.refclassid='pg_proc'::regclass
       AND d.refobjid=to_regprocedure('public.authored_statement_v1(jsonb,integer)')
     )
 ) AS upstream_catalogue_ok \gset
\if :upstream_catalogue_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums 0034 or 0035 predecessor catalogue differs'; END $$;
\endif
