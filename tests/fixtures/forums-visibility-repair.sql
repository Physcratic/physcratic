CREATE FUNCTION forum_visibility_counts() RETURNS TABLE(post_id uuid, parent_id uuid, count integer)
LANGUAGE sql STABLE SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
 WITH RECURSIVE contributing AS (
  SELECT r.id,r.post_id,r.parent_id FROM reply r WHERE r.visibility='visible' AND NOT r.deleted
  UNION
  SELECT p.id,p.post_id,p.parent_id FROM reply p JOIN contributing c ON c.post_id=p.post_id AND c.parent_id=p.id
   WHERE p.visibility='visible' AND p.deleted
 )
 SELECT c.post_id,c.parent_id,count(*)::integer FROM contributing c GROUP BY c.post_id,c.parent_id
$$;

CREATE FUNCTION verify_forum_visibility() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
 WITH counts AS MATERIALIZED (SELECT * FROM forum_visibility_counts())
 SELECT NOT EXISTS (
  SELECT FROM post p LEFT JOIN counts c ON c.post_id=p.id AND c.parent_id IS NULL
   WHERE coalesce(c.count,0)<>p.public_children
  UNION ALL
  SELECT FROM reply r LEFT JOIN counts c ON c.post_id=r.post_id AND c.parent_id=r.id
   WHERE coalesce(c.count,0)<>r.public_children
 )
$$;

CREATE FUNCTION repair_forum_visibility() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 PERFORM assert_forum_fence();
 LOCK TABLE post,reply IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 -- Only the derivation trigger is suspended. Replacing every derived count
 -- from the graph prevents delta updates on a potentially corrupt baseline.
 ALTER TABLE reply DISABLE TRIGGER sync_public_children_update;
 WITH counts AS MATERIALIZED (SELECT * FROM forum_visibility_counts()), expected AS (
  SELECT r.id,coalesce(c.count,0) AS count FROM reply r LEFT JOIN counts c ON c.post_id=r.post_id AND c.parent_id=r.id
 )
 UPDATE reply r SET public_children=e.count FROM expected e WHERE r.id=e.id AND r.public_children<>e.count;
 WITH counts AS MATERIALIZED (SELECT * FROM forum_visibility_counts()), expected AS (
  SELECT p.id,coalesce(c.count,0) AS count FROM post p LEFT JOIN counts c ON c.post_id=p.id AND c.parent_id IS NULL
 )
 UPDATE post p SET public_children=e.count FROM expected e WHERE p.id=e.id AND p.public_children<>e.count;
 ALTER TABLE reply ENABLE TRIGGER sync_public_children_update;
 IF NOT verify_forum_visibility() THEN RAISE EXCEPTION 'Derived Forum visibility differs'; END IF;
END $$;
