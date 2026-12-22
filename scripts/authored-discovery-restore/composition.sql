 -- An explicitly signed v3 composition admits one exact future entry.
 IF fingerprint THEN
  IF approved->>'targetComposition' IS DISTINCT FROM '0028+0034-authored-discovery-v1'
     OR NOT post_0028
     OR (SELECT count(*) FROM public.physcratic_production_migrations)<>5
     OR NOT EXISTS (SELECT FROM public.physcratic_production_migrations
         WHERE id='0034_authored_discovery_fingerprint' AND result='verified'
         AND sha256='b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195')
     OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace
         AND proname IN ('authored_statement_v1','authored_statement_blocks_v1'))<>2
     OR (SELECT count(*) FROM (VALUES
          ('public.authored_statement_blocks_v1(jsonb)', '590111f2465ac3e429188653174d97df43652946ad0d824cb1d4494dff2e0bb7'),
          ('public.authored_statement_v1(jsonb,integer)', 'acd49a9c7257140b7d1a985dfa44946d1f3a13610941854b6f38ec1fd179c4f5')
        ) expected(signature,digest)
        JOIN pg_proc p ON p.oid=to_regprocedure(expected.signature)
        WHERE p.proowner=current_user::regrole AND p.provolatile='i' AND p.proisstrict AND NOT p.prosecdef
          AND encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')=expected.digest
          AND coalesce(p.proacl,acldefault('f',p.proowner)) @> acldefault('f',p.proowner)
          AND coalesce(p.proacl,acldefault('f',p.proowner)) <@ acldefault('f',p.proowner))<>2
     OR NOT EXISTS (SELECT FROM pg_index i JOIN pg_class x ON x.oid=i.indexrelid
         JOIN pg_class t ON t.oid=i.indrelid
         WHERE x.oid=to_regclass('public.authored_revision_statement_v1_idx') AND x.relkind='i'
           AND i.indrelid=to_regclass('public.authored_revision') AND i.indisvalid AND i.indisready AND i.indislive
           AND x.relowner=current_user::regrole AND t.relowner=x.relowner
           AND encode(sha256(convert_to(pg_get_indexdef(x.oid),'UTF8')),'hex')='c9129ca0ddb5b8567876317ec590ba42690a45922ac3b3b280bc17a102eb2047'
           AND NOT t.relrowsecurity AND NOT t.relforcerowsecurity
           AND coalesce(t.relacl,acldefault('r',t.relowner))=acldefault('r',t.relowner)
           AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=t.oid AND a.attacl IS NOT NULL))
     OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('restore_owner','restore_runtime')
         AND NOT (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))<>2
     OR EXISTS (SELECT FROM pg_auth_members
         WHERE roleid=current_user::regrole OR member='restore_runtime'::regrole)
  THEN RAISE EXCEPTION 'Authored fingerprint restore composition is not reviewed'; END IF;
 ELSIF to_regclass('public.authored_revision_statement_v1_idx') IS NOT NULL
    OR to_regprocedure('public.authored_statement_v1(jsonb,integer)') IS NOT NULL
    OR to_regprocedure('public.authored_statement_blocks_v1(jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'Authored fingerprint restore composition is not reviewed'; END IF;
