-- Reviewed canonical 0011, 0022 and 0024 dependency definitions.
WITH views(signature,option_value,definition_sha) AS (VALUES
 ('public.community_approved_medal','security_invoker=true','3e49d7fec31e47fdfba337ccc34e919dcc2b3049965d197600237e11487cf86d'),
 ('public.community_external_approved_medal','security_barrier=true','12d395cf1339398c9b91fc8ffea3d9011e5e1905cc41994a2b2c918c7883aed2')
), routines(signature,definition_sha) AS (VALUES
 ('public.community_profile_claim_signup()','dac4d1780a0c810955428cbc985f5b97f1d81d5297f5d0599224daebb2c7259f'),
 ('public.community_profile_guard_publication()','748c94c58eff3879d0b807b198f9c45e1dfa63cc338faf579e302d882384c976')
)
SELECT NOT EXISTS(
 SELECT FROM views a LEFT JOIN pg_class c ON c.oid=to_regclass(a.signature)
 WHERE c.oid IS NULL OR c.relkind<>'v' OR c.relowner<>'neondb_owner'::regrole
 OR c.reloptions IS DISTINCT FROM ARRAY[a.option_value]
 OR encode(sha256(convert_to(pg_get_viewdef(c.oid),'UTF8')),'hex') IS DISTINCT FROM a.definition_sha
) AND NOT EXISTS(
 SELECT FROM routines a LEFT JOIN pg_proc p ON p.oid=to_regprocedure(a.signature)
 WHERE p.oid IS NULL OR p.proowner<>'neondb_owner'::regrole
 OR encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') IS DISTINCT FROM a.definition_sha
) AS attribution_verified \gset
\if :attribution_verified
\else
DO $$ BEGIN RAISE EXCEPTION 'Forums profile or approved-medal dependency differs'; END $$;
\endif
