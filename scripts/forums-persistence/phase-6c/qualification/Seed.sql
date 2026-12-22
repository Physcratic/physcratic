-- The operator passes only password hashes from the private fixture file.
\set ON_ERROR_STOP on
\set applied true
\ir pins.sql
\ir idle.sql
BEGIN;
SET LOCAL search_path=pg_catalog,public,pg_temp;
SET LOCAL timezone='UTC';
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
SET LOCAL transaction_timeout='45s';
\ir target.sql
\ir fence.sql
\ir check-window.sql
\ir check-predecessor.sql
\ir check-receipt.sql
\ir check-owner.sql
\ir check-exposure-off.sql

WITH fixtures AS (
 SELECT * FROM jsonb_to_recordset(:'fixtures'::jsonb) AS f(
   id text,email text,"passwordHash" text,verified boolean,reviewer boolean)
)
SELECT count(*)=65 AND count(DISTINCT id)=65 AND bool_and((
 id ~ '^forum-qa-(a|b|unverified|reviewer-[ab]|load-(0[1-9]|[1-5][0-9]|60))$' AND email=id||'@example.invalid'
 AND "passwordHash" ~ '^[a-f0-9]{32}:[a-f0-9]{128}$'
 AND verified=(id<>'forum-qa-unverified') AND reviewer=(id IN ('forum-qa-reviewer-a','forum-qa-reviewer-b'))
) IS TRUE) AND NOT EXISTS(SELECT FROM public."user" WHERE id<>'__physcratic_deleted_principal_v1__')
 AND NOT EXISTS (SELECT FROM public.account) AND NOT EXISTS (SELECT FROM public.session)
 AS fixture_inputs_ok FROM fixtures \gset
\if :fixture_inputs_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Synthetic fixture roster or empty-account prerequisite differs'; END $$;
\endif

INSERT INTO public."user"(id,name,email,"emailVerified","createdAt","updatedAt","termsAcceptedVersion","termsAcceptedAt")
 SELECT id,id,email,verified,now(),now(),:'synthetic_terms',now()
 FROM jsonb_to_recordset(:'fixtures'::jsonb) AS f(id text,email text,verified boolean);
INSERT INTO public.account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
 SELECT id,id,'credential',id,"passwordHash",now(),now()
 FROM jsonb_to_recordset(:'fixtures'::jsonb) AS f(id text,"passwordHash" text);
INSERT INTO public.community_staff(user_id,role,reason)
 SELECT id,'admin','Protected synthetic rehearsal'
 FROM jsonb_to_recordset(:'fixtures'::jsonb) AS f(id text,reviewer boolean) WHERE reviewer;
\ir fence.sql
\ir check-window.sql
COMMIT;
\echo FORUMS_SYNTHETIC_FIXTURES_COMMITTED
