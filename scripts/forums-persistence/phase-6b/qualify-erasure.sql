-- Synthetic disposable PostgreSQL only. Runs after Install.sql and Verify.sql.
\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'neondb' OR session_user<>'postgres' OR inet_server_addr() IS NOT NULL THEN
  RAISE EXCEPTION 'Use the disposable cluster socket';
 END IF;
END $$;
BEGIN;
CREATE FUNCTION pg_temp.require(ok boolean, message text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION '%',message; END IF;
END $$;
CREATE ROLE neondb_erase LOGIN NOINHERIT;
CREATE ROLE neondb_maint LOGIN NOINHERIT;
GRANT USAGE ON SCHEMA forum_persistence TO neondb_erase,neondb_maint;
GRANT EXECUTE ON FUNCTION forum_persistence.erase_forum_standard(jsonb,text,text,text) TO neondb_erase;
GRANT EXECUTE ON FUNCTION forum_persistence.erase_forum_maintenance(jsonb,text,text,text) TO neondb_maint;
SELECT pg_temp.require(NOT has_schema_privilege('physcratic_runtime_app','forum_persistence','USAGE') AND
 NOT has_function_privilege('neondb_erase','forum_persistence.erase_account(jsonb,text,text,text)','EXECUTE') AND
 NOT has_function_privilege('neondb_erase','forum_canonical_bridge.execute_exception(uuid,text,text)','EXECUTE'),
 'Application or erasure LOGIN has excess authority');

INSERT INTO public.account_deletion_policy VALUES(true,true,'Synthetic erasure','Synthetic basis','Synthetic operator',
 'Synthetic access','Synthetic review','Synthetic disposal',interval '1 day',interval '1 day',
 interval '1 hour',interval '1 day','TEST-ONLY',clock_timestamp());
INSERT INTO public."user"(id,name,email,"emailVerified","createdAt","updatedAt")
 SELECT subject,subject,subject||'@example.invalid',true,now(),now() FROM unnest(
 ARRAY['forum-plain','forum-ordinary','forum-exceptional','forum-survivor','forum-reviewer-a','forum-reviewer-b']) subject;
INSERT INTO public.account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
 SELECT 'account-'||id,id,'credential',id,'test-proof',now(),now() FROM public."user" WHERE id LIKE 'forum-%';
INSERT INTO public.session(id,"userId",token,"createdAt","updatedAt","expiresAt")
 SELECT 'session-'||id,id,'session-'||id,now(),now(),now()+interval '1 hour' FROM public."user" WHERE id LIKE 'forum-%';
INSERT INTO public.community_staff(user_id,role,reason)
 VALUES ('forum-reviewer-a','admin','Synthetic appointment'),('forum-reviewer-b','admin','Synthetic appointment');

INSERT INTO public.community_profile(user_id,handle,display_name,bio,publication_basis,publication_policy_version,publication_recorded_at)
 VALUES('forum-survivor','forum_survivor','Public name','Private profile field','legacy_acknowledgement','b1-v1',now());
INSERT INTO public.community_external_medal(user_id,competition,award,year,country,competition_name,tally_reference)
 VALUES('forum-survivor','IPhO','silver',2025,'','', 'synthetic-private-reference') RETURNING id AS medal \gset
INSERT INTO public.community_badge_selection(user_id,badge_ids) VALUES ('forum-survivor',ARRAY['medal:'||:'medal']);
SET LOCAL ROLE physcratic_forums_owner;
SELECT forum_persistence.attribution('forum-survivor') AS public_closed \gset
UPDATE forum_persistence.medal_publication SET external_enabled=true;
SELECT forum_persistence.attribution('forum-survivor') AS public_medal \gset
RESET ROLE;
SELECT pg_temp.require(:'public_closed'::jsonb->'author'->'medals'='[]'::jsonb
 AND :'public_medal'::jsonb->'author'->>'handle'='forum_survivor'
 AND :'public_medal'::jsonb->'author'->>'displayName'='Public name'
 AND :'public_medal'::jsonb->'author'->'medals'->0->>'award'='silver'
 AND :'public_medal' NOT LIKE '%synthetic-private-reference%' AND :'public_medal' NOT LIKE '%Private profile field%',
 'Profile and selected medal projection differs') AS byline_ok \gset
UPDATE public.community_external_medal SET revoked_at=now() WHERE id=:'medal';
SET LOCAL ROLE physcratic_forums_owner;
SELECT forum_persistence.attribution('forum-survivor')->'author'->'medals'='[]'::jsonb AS revoked_hidden \gset
RESET ROLE;
UPDATE public.community_profile SET deactivated_at=now() WHERE user_id='forum-survivor';
SET LOCAL ROLE physcratic_forums_owner;
SELECT forum_persistence.attribution('forum-survivor')='{"state":"private"}'::jsonb AS private_byline \gset
RESET ROLE;
SELECT pg_temp.require(:'revoked_hidden'::boolean AND :'private_byline'::boolean, 'Withdrawn medal or profile exposed') AS private_ok \gset

CREATE FUNCTION pg_temp.review(title text, body text) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('state','visible','policyVersion','community-text-v3','codes','[]'::jsonb,
  'digest',coalesce(encode(sha256(convert_to(title,'UTF8')),'hex'),'')||encode(sha256(convert_to(body,'UTF8')),'hex'))
$$;
SELECT forum_persistence.create_post('forum-ordinary',gen_random_uuid(),'physics','Retired title','Retired body',
 pg_temp.review('Retired title','Retired body'),'local') AS root \gset
SELECT forum_persistence.create_reply('forum-survivor',gen_random_uuid(),:'root',NULL,'Independent answer',
 pg_temp.review(NULL,'Independent answer'),'local') AS surviving_reply \gset
SELECT forum_persistence.create_post('forum-exceptional',gen_random_uuid(),'physics','Exceptional title','Exceptional body',
 pg_temp.review('Exceptional title','Exceptional body'),'local') AS exceptional_root \gset
INSERT INTO public.account_deletion_pending_upload(provider,pathname) VALUES ('author','phase6b/held');
INSERT INTO public.account_deletion_receipt_store(nonce,actor_tag,expires_at) VALUES (repeat('1',64),'unrelated',now()+interval '1 day')
 RETURNING id AS cleanup_receipt \gset
INSERT INTO public.account_deletion_outbox(deletion_id,provider,pathname) VALUES (:'cleanup_receipt','author','phase6b/pending');

-- No Forum rows. The preexisting canonical authorization and eraser still suffice.
SELECT public.account_deletion_open_request('forum-plain','session-forum-plain','test-proof',repeat('2',64)) AS plain_case \gset
SELECT public.account_deletion_arm(:'plain_case','forum-plain',public.account_deletion_arm_scope(:'plain_case')->>'scopeSha256',
 repeat('3',64),clock_timestamp()+interval '1 minute');
SELECT public.account_deletion_execute('forum-plain','session-forum-plain','test-proof',repeat('2',64));
SELECT pg_temp.require(NOT EXISTS(SELECT FROM public."user" WHERE id='forum-plain'),'Canonical no-Forum deletion failed')
 AS plain_ok \gset

CREATE FUNCTION pg_temp.plan(subject text, case_id uuid, kind text) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('subject',subject,'caseId',case_id,'kind',kind,
  'canonicalScope',public.account_deletion_arm_scope(case_id)->>'scopeSha256',
  'inventory',forum_persistence.erasure_inventory(subject),'reviewedRows','[]'::jsonb,'custodySha256',repeat('a',64))
$$;

SELECT public.account_deletion_open_request('forum-ordinary','session-forum-ordinary','test-proof',repeat('4',64)) AS case_id \gset
SELECT pg_temp.plan('forum-ordinary',:'case_id','ordinary')::text AS ordinary_plan \gset
SELECT public.account_deletion_arm(:'case_id','forum-ordinary',:'ordinary_plan'::jsonb->>'canonicalScope',
 encode(sha256(convert_to(:'ordinary_plan','UTF8')),'hex'),clock_timestamp()+interval '1 minute');
-- The preexisting entry point cannot bypass the installed Forum guard.
DO $$ BEGIN
 PERFORM public.account_deletion_execute('forum-ordinary','session-forum-ordinary','test-proof',repeat('4',64));
 RAISE EXCEPTION 'Direct canonical bypass accepted';
EXCEPTION WHEN SQLSTATE 'P0028' THEN NULL;
END $$;
SELECT set_config('phase6b.ordinary',:'ordinary_plan',true);
SET SESSION AUTHORIZATION neondb_erase;
DO $$ BEGIN
 PERFORM forum_persistence.erase_forum_standard(current_setting('phase6b.ordinary')::jsonb,'session-forum-ordinary','wrong',repeat('4',64));
 RAISE EXCEPTION 'Invalid fresh credential accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET SESSION AUTHORIZATION;
SELECT pg_temp.require(EXISTS(SELECT FROM forum_persistence.post WHERE id=:'root' AND NOT deleted),
 'Refused canonical credential left Forum writes') AS rollback_ok \gset

UPDATE forum_persistence.quota SET used=used+1 WHERE bucket='account:forum-ordinary';
SET SESSION AUTHORIZATION neondb_erase;
DO $$ BEGIN
 PERFORM forum_persistence.erase_forum_standard(current_setting('phase6b.ordinary')::jsonb,'session-forum-ordinary','test-proof',repeat('4',64));
 RAISE EXCEPTION 'Stale Forum disposition accepted';
EXCEPTION WHEN SQLSTATE 'P0028' THEN NULL;
END $$;
RESET SESSION AUTHORIZATION;
UPDATE forum_persistence.quota SET used=used-1 WHERE bucket='account:forum-ordinary';

SET SESSION AUTHORIZATION neondb_erase;
SELECT forum_persistence.erase_forum_standard(:'ordinary_plan','session-forum-ordinary','test-proof',repeat('4',64)) AS receipt \gset
SELECT forum_persistence.erase_forum_standard(:'ordinary_plan','session-forum-ordinary','test-proof',repeat('4',64))=:'receipt'::jsonb AS replay_ok \gset
RESET SESSION AUTHORIZATION;
SELECT pg_temp.require(:'replay_ok'::boolean,'Ordinary receipt replay differs') AS replay_checked \gset

WITH s AS (SELECT public.account_deletion_scope('forum-exceptional') AS scope)
 SELECT public.account_deletion_open_exception('forum-exceptional',scope->>'subjectFingerprint',scope->>'emailSha256',
 repeat('5',64),clock_timestamp()-interval '1 second') AS exception_case FROM s \gset
SELECT pg_temp.plan('forum-exceptional',:'exception_case','exceptional')::text AS exception_plan \gset
SELECT encode(sha256(convert_to(:'exception_plan','UTF8')),'hex') AS exception_intent \gset
SELECT public.account_deletion_arm(:'exception_case','forum-exceptional',:'exception_plan'::jsonb->>'canonicalScope',
 :'exception_intent',clock_timestamp()+interval '1 minute');
SELECT set_config('phase6b.exceptional',:'exception_plan',true);
SET SESSION AUTHORIZATION neondb_erase;
DO $$ BEGIN
 PERFORM forum_persistence.erase_forum_standard(current_setting('phase6b.exceptional')::jsonb,NULL,NULL,NULL);
 RAISE EXCEPTION 'Unapproved exceptional erasure accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET SESSION AUTHORIZATION;
SELECT public.account_deletion_evidence_control(actor,'session-'||actor,'test-proof','approve-exception',
 jsonb_build_object('id',:'exception_case','intentSha256',:'exception_intent','accessPurpose','Synthetic independent review'))
 FROM unnest(ARRAY['forum-reviewer-a','forum-reviewer-b']) actor;
SET SESSION AUTHORIZATION neondb_erase;
SELECT forum_persistence.erase_forum_standard(:'exception_plan',NULL,NULL,NULL) AS exception_receipt \gset
SELECT forum_persistence.erase_forum_standard(:'exception_plan',NULL,NULL,NULL)=:'exception_receipt'::jsonb AS exception_replay \gset
RESET SESSION AUTHORIZATION;

SELECT pg_temp.require(:'exception_replay'::boolean AND
 NOT EXISTS(SELECT FROM public."user" WHERE id IN ('forum-ordinary','forum-exceptional')) AND
 NOT EXISTS(SELECT FROM public.session WHERE "userId" IN ('forum-ordinary','forum-exceptional')) AND
 NOT EXISTS(SELECT FROM public.account WHERE "userId" IN ('forum-ordinary','forum-exceptional')) AND
 EXISTS(SELECT FROM forum_persistence.post WHERE id=:'root' AND deleted AND title IS NULL AND body IS NULL) AND
 EXISTS(SELECT FROM forum_persistence.post WHERE id=:'exceptional_root' AND deleted) AND
 EXISTS(SELECT FROM forum_persistence.reply WHERE id=:'surviving_reply' AND author_id='forum-survivor' AND body='Independent answer') AND
 EXISTS(SELECT FROM public.account_deletion_pending_upload WHERE pathname='phase6b/held') AND
 EXISTS(SELECT FROM public.account_deletion_outbox WHERE pathname='phase6b/pending' AND state='pending') AND
 forum_persistence.verify_forum_visibility(),'Installed erasure continuity, replay, visibility or obligations differ') AS result \gset
ROLLBACK;
\echo FORUMS_0035_INSTALLED_ERASURE_VERIFIED
