\ir catalogue.sql
SELECT :'actual_schema_sha'='ed39e0176cc17f0fd36afb6d016f0bc6273cba97a01cf36e6a991b4ba4862c80'
 AND :'schema_fact_count'=:'schema_facts' AS granted_catalogue_ok \gset
\if :granted_catalogue_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic post-grant catalogue differs'; END $$;
\endif
