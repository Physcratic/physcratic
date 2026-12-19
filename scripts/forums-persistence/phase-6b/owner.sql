-- In the caller's guarded transaction, as the canonical operator.
CREATE ROLE physcratic_forums_owner NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT physcratic_forums_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE;
CREATE SCHEMA forum_persistence AUTHORIZATION physcratic_forums_owner;
CREATE SCHEMA forum_admission AUTHORIZATION physcratic_forums_owner;
CREATE SCHEMA forum_canonical_bridge AUTHORIZATION neondb_owner;
REVOKE ALL ON SCHEMA forum_canonical_bridge FROM PUBLIC;
GRANT USAGE ON SCHEMA forum_canonical_bridge TO physcratic_forums_owner;

-- The NOLOGIN owner can implement the accepted account and session locks.
-- None of these column grants goes to a service or application LOGIN.
GRANT USAGE ON SCHEMA public TO physcratic_forums_owner;
GRANT SELECT (id,"emailVerified","profileSignupHandle","profileSignupPolicyVersion"), REFERENCES (id), UPDATE (id)
 ON public."user" TO physcratic_forums_owner;
GRANT SELECT (id,"userId",token,"expiresAt"), UPDATE (id) ON public.session TO physcratic_forums_owner;
GRANT SELECT (user_id,role), UPDATE (user_id) ON public.community_staff TO physcratic_forums_owner;
GRANT SELECT (kind,user_id,restricted) ON public.community_restriction TO physcratic_forums_owner;
GRANT SELECT (user_id,handle,display_name,deactivated_at,publication_recorded_at,publication_policy_version,publication_basis)
 ON public.community_profile TO physcratic_forums_owner;
GRANT SELECT (user_id,badge_ids) ON public.community_badge_selection TO physcratic_forums_owner;
GRANT SELECT (user_id,id,competition,award,year,country,"competitionName")
 ON public.community_external_approved_medal TO physcratic_forums_owner;

-- Keep all existing canonical routine ACLs byte-for-byte. These fixed calls
-- are reachable only from installed NOLOGIN-owned code.
-- The installed legacy view is security-invoker. Use its existing public
-- projection as its owner so Forum code cannot read private claim columns.
CREATE FUNCTION forum_canonical_bridge.approved_internal_medals(subject text)
RETURNS TABLE(id text,user_id text,competition text,award text,year integer,country text,"competitionName" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT m.id,m.user_id,m.competition,m.award,m.year,m.country,m."competitionName"
 FROM public.community_approved_medal m WHERE m.user_id=subject
$$;
CREATE FUNCTION forum_canonical_bridge.lock_case(case_id uuid, subject text)
RETURNS TABLE(arm_intent_sha256 text,exception_authority_sha256 text,nonce text,armed_scope_sha256 text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT r.arm_intent_sha256,r.exception_authority_sha256,r.nonce,r.armed_scope_sha256
 FROM public.account_deletion_request r WHERE r.id=case_id AND r.user_id=subject FOR UPDATE
$$;
CREATE FUNCTION forum_canonical_bridge.receipt_matches(case_id uuid, intent text, exceptional boolean, capability text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS (SELECT FROM public.account_deletion_receipt_store r WHERE r.id=case_id
  AND r.arm_intent_sha256=intent AND r.exceptional=receipt_matches.exceptional AND r.expires_at>clock_timestamp()
  AND (receipt_matches.exceptional OR r.nonce=capability))
$$;
CREATE FUNCTION forum_canonical_bridge.case_scope(case_id uuid) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.account_deletion_arm_scope(case_id)->>'scopeSha256'
$$;
CREATE FUNCTION forum_canonical_bridge.execute_ordinary(subject text, session_proof text, credential_proof text, capability text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.account_deletion_execute(subject,session_proof,credential_proof,capability)
$$;
CREATE FUNCTION forum_canonical_bridge.execute_exception(case_id uuid, subject text, intent text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT public.account_deletion_execute_exception(case_id,subject,intent)
$$;
CREATE FUNCTION forum_canonical_bridge.rotate_permit_epoch() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_database WHERE datname=current_database() AND NOT datallowconn)
    OR EXISTS(SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid())
    OR EXISTS(SELECT FROM pg_prepared_xacts WHERE database=current_database()) THEN
  RAISE EXCEPTION 'Exclusive Forum database fence required' USING ERRCODE='42501';
 END IF;
 RETURN public.account_deletion_fence_restored_permits();
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA forum_canonical_bridge FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA forum_canonical_bridge TO physcratic_forums_owner;

SET LOCAL ROLE physcratic_forums_owner;
