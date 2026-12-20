-- Make the audit callable by the canonical operator without granting table
-- access, SET ROLE, or any new authority to an application or service LOGIN.
RESET ROLE;
GRANT CREATE ON SCHEMA forum_canonical_bridge TO physcratic_forums_owner;
SET LOCAL ROLE physcratic_forums_owner;
CREATE FUNCTION forum_canonical_bridge.schema_only_exposure_off() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT SESSION_USER='neondb_owner'
  AND (SELECT count(*)=1 AND bool_and(singleton IS TRUE AND internal_enabled IS FALSE AND external_enabled IS FALSE)
       FROM forum_persistence.medal_publication)
  AND (SELECT count(*)=1 AND bool_and(singleton IS TRUE AND generation IS NOT NULL)
       FROM forum_persistence.proof_generation)
  AND NOT EXISTS (SELECT FROM forum_persistence.authorization_proof)
$$;
REVOKE ALL ON FUNCTION forum_canonical_bridge.schema_only_exposure_off() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION forum_canonical_bridge.schema_only_exposure_off() TO neondb_owner;
RESET ROLE;
REVOKE CREATE ON SCHEMA forum_canonical_bridge FROM physcratic_forums_owner;

SET LOCAL ROLE physcratic_forums_owner;
-- The trigger function runs as the Forum NOLOGIN owner. The canonical owner
-- needs access for CREATE TRIGGER only.
GRANT USAGE ON SCHEMA forum_persistence TO neondb_owner;
GRANT EXECUTE ON FUNCTION forum_persistence.require_erased_forums() TO neondb_owner;
RESET ROLE;
CREATE TRIGGER forums_require_erased BEFORE DELETE ON public."user"
 FOR EACH ROW EXECUTE FUNCTION forum_persistence.require_erased_forums();
SET LOCAL ROLE physcratic_forums_owner;
REVOKE EXECUTE ON FUNCTION forum_persistence.require_erased_forums() FROM neondb_owner;
REVOKE USAGE ON SCHEMA forum_persistence FROM neondb_owner;
RESET ROLE;
SET LOCAL search_path=pg_catalog,public,pg_temp;
