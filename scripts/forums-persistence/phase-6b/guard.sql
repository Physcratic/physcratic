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
