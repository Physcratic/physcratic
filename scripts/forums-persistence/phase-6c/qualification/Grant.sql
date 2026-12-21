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
\ir check-attribution.sql
\ir check-receipt.sql
\ir check-owner.sql
\ir catalogue.sql
SELECT :'actual_schema_sha'=:'schema_sha' AND :'schema_fact_count'=:'schema_facts' AS schema_ok \gset
\if :schema_ok
\else
DO $$ BEGIN RAISE EXCEPTION 'Review the schema-only catalogue before grants'; END $$;
\endif
\ir check-exposure-off.sql

-- LOGINs are separately provisioned with independent protected credentials.
-- The grant transaction cannot create, enable or replace any LOGIN.
GRANT CONNECT ON DATABASE forums_qualification TO forums_qualification_auth,
 forums_qualification_read,forums_qualification_member,forums_qualification_staff,
 forums_qualification_issuer,forums_qualification_admit,forums_qualification_erase,forums_qualification_maint;
GRANT USAGE ON SCHEMA public TO forums_qualification_auth;
GRANT SELECT ON public."user",public.account,public.community_restriction TO forums_qualification_auth;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.session,public."rateLimit" TO forums_qualification_auth;

GRANT physcratic_forums_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE physcratic_forums_owner;
GRANT USAGE ON SCHEMA forum_persistence TO forums_qualification_read,forums_qualification_member,
 forums_qualification_staff,forums_qualification_issuer,forums_qualification_erase,forums_qualification_maint;
GRANT USAGE ON SCHEMA forum_admission TO forums_qualification_admit;
GRANT EXECUTE ON FUNCTION forum_persistence.feed(text,text,integer,integer,timestamptz,uuid),
 forum_persistence.thread(uuid),forum_persistence.replies(uuid,uuid,integer,timestamptz,uuid) TO forums_qualification_read;
GRANT EXECUTE ON FUNCTION forum_persistence.forum_proof_context(text,jsonb),
 forum_persistence.use_forum_proof(bytea,text,jsonb) TO forums_qualification_member,forums_qualification_staff;
GRANT EXECUTE ON FUNCTION forum_persistence.issue_forum_proof(text,bytea,bytea,integer,xid8,text,jsonb) TO forums_qualification_issuer;
GRANT EXECUTE ON FUNCTION forum_admission.reserve_network(text,text),forum_admission.reserve_account(text,text,bytea)
 TO forums_qualification_admit;
GRANT EXECUTE ON FUNCTION forum_persistence.erase_forum_standard(jsonb,text,text,text) TO forums_qualification_erase;
GRANT EXECUTE ON FUNCTION forum_persistence.erase_forum_maintenance(jsonb,text,text,text) TO forums_qualification_maint;
RESET ROLE;
REVOKE physcratic_forums_owner FROM neondb_owner GRANTED BY neondb_owner;

SELECT format('ALTER ROLE %I IN DATABASE forums_qualification SET statement_timeout=%L;',
 'forums_qualification_'||lane, budget)
FROM (VALUES ('auth','5000ms'),('read','5000ms'),('member','5000ms'),('staff','5000ms'),
 ('issuer','350ms'),('admit','200ms'),('erase','5000ms'),('maint','5000ms')) AS lanes(lane,budget) \gexec
SELECT format('ALTER ROLE %I IN DATABASE forums_qualification SET lock_timeout=%L;','forums_qualification_'||lane,'150ms')
FROM (VALUES ('issuer'),('admit')) AS lanes(lane) \gexec
SELECT format('ALTER ROLE %I IN DATABASE forums_qualification SET idle_in_transaction_session_timeout=%L;',
 'forums_qualification_'||lane,'5s')
FROM (VALUES ('auth'),('read'),('member'),('staff'),('issuer'),('admit'),('erase'),('maint')) AS lanes(lane) \gexec

\ir role-contract.sql
\ir check-granted-catalogue.sql
\ir check-window.sql
\ir fence.sql
COMMIT;
\echo FORUMS_SYNTHETIC_GRANTS_COMMITTED
