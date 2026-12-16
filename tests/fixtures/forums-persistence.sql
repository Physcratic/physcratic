-- Installed only by the disposable Forums harness. No migrations or hosted grants use it.
BEGIN;
DO $$
BEGIN
 IF current_database() !~ '^forum_fixture_[a-f0-9]{32}$' THEN
  RAISE EXCEPTION 'Forums SQL is restricted to a named disposable fixture database';
 END IF;
END $$;

CREATE SCHEMA forum_fixture;
REVOKE ALL ON SCHEMA forum_fixture FROM PUBLIC;
SET LOCAL search_path = forum_fixture, pg_catalog, pg_temp;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE post (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 author_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL,
 original_digest bytea NOT NULL CHECK (octet_length(original_digest)=32),
 category text NOT NULL CHECK (category IN ('physics','olympiad','general')),
 title text,
 body text,
 created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 policy jsonb,
 review_version integer NOT NULL DEFAULT 1 CHECK (review_version>0),
 reviewer_id text REFERENCES public."user"(id) ON DELETE RESTRICT,
 visibility text NOT NULL DEFAULT 'held' CHECK (visibility IN ('visible','hidden','held')),
 locked boolean NOT NULL DEFAULT false,
 lock_version integer NOT NULL DEFAULT 0 CHECK (lock_version>=0),
 deleted boolean NOT NULL DEFAULT false,
 public_children integer NOT NULL DEFAULT 0 CHECK (public_children>=0),
 score integer NOT NULL DEFAULT 0 CHECK (score>=0),
 UNIQUE(author_id,request_id),
 CHECK ((deleted AND title IS NULL AND body IS NULL) OR
        (NOT deleted AND title IS NOT NULL AND char_length(title) BETWEEN 1 AND 160 AND title ~ '[^[:space:]]'
         AND body IS NOT NULL AND char_length(body) BETWEEN 1 AND 4000 AND body ~ '[^[:space:]]'))
);

CREATE TABLE reply (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id uuid NOT NULL REFERENCES post(id) ON DELETE RESTRICT,
 parent_id uuid,
 depth smallint NOT NULL CHECK (depth BETWEEN 1 AND 4),
 parent_depth smallint GENERATED ALWAYS AS ((depth-1)::smallint) STORED,
 author_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL,
 original_digest bytea NOT NULL CHECK (octet_length(original_digest)=32),
 body text,
 created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 policy jsonb,
 review_version integer NOT NULL DEFAULT 1 CHECK (review_version>0),
 reviewer_id text REFERENCES public."user"(id) ON DELETE RESTRICT,
 visibility text NOT NULL DEFAULT 'held' CHECK (visibility IN ('visible','hidden','held')),
 deleted boolean NOT NULL DEFAULT false,
 public_children integer NOT NULL DEFAULT 0 CHECK (public_children>=0),
 score integer NOT NULL DEFAULT 0 CHECK (score>=0),
 UNIQUE(author_id,request_id),
 UNIQUE(post_id,id,depth),
 UNIQUE(post_id,id),
 FOREIGN KEY (post_id,parent_id,parent_depth) REFERENCES reply(post_id,id,depth) ON DELETE RESTRICT,
 CHECK ((parent_id IS NULL)=(depth=1)),
 CHECK ((deleted AND body IS NULL) OR (NOT deleted AND body IS NOT NULL AND char_length(body) BETWEEN 1 AND 2000 AND body ~ '[^[:space:]]'))
);

CREATE TABLE post_vote (
 post_id uuid NOT NULL REFERENCES post(id) ON DELETE RESTRICT,
 voter_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 PRIMARY KEY(post_id,voter_id)
);

CREATE TABLE reply_vote (
 post_id uuid NOT NULL,
 reply_id uuid NOT NULL,
 voter_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 PRIMARY KEY(reply_id,voter_id),
 FOREIGN KEY (post_id,reply_id) REFERENCES reply(post_id,id) ON DELETE RESTRICT
);

CREATE INDEX post_new ON post(created_at DESC,id DESC) WHERE visibility='visible' AND NOT deleted;
CREATE INDEX post_top ON post(score DESC,created_at DESC,id DESC) WHERE visibility='visible' AND NOT deleted;
CREATE INDEX post_new_category ON post(category,created_at DESC,id DESC) WHERE visibility='visible' AND NOT deleted;
CREATE INDEX post_top_category ON post(category,score DESC,created_at DESC,id DESC) WHERE visibility='visible' AND NOT deleted;
CREATE INDEX post_restricted_owner ON post(author_id,id) WHERE visibility IN ('held','hidden') AND NOT deleted;
CREATE INDEX reply_restricted_owner ON reply(author_id,post_id,id) WHERE visibility IN ('held','hidden') AND NOT deleted;
CREATE INDEX reply_public_page ON reply(post_id,parent_id,created_at,id)
 WHERE visibility='visible' AND (NOT deleted OR public_children>0);
CREATE INDEX post_restricted ON post(id) WHERE visibility IN ('held','hidden') AND NOT deleted;
CREATE INDEX reply_restricted ON reply(post_id,id) WHERE visibility IN ('held','hidden') AND NOT deleted;
CREATE INDEX reply_siblings ON reply(post_id,parent_id,created_at,id) WHERE visibility='visible';
CREATE INDEX post_vote_voter ON post_vote(voter_id);
CREATE INDEX reply_vote_voter ON reply_vote(voter_id);

CREATE TABLE quota (
 action text NOT NULL,
 bucket text NOT NULL CHECK (char_length(bucket)<=200),
 window_start timestamptz NOT NULL,
 used integer NOT NULL CHECK (used>0),
 PRIMARY KEY(action,bucket)
);

CREATE FUNCTION charge(actor text, ip text, action_value text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE budget integer; k text; used_count integer; cutoff timestamptz:=date_trunc('minute',clock_timestamp());
BEGIN
 budget:=CASE action_value WHEN 'post' THEN 20 WHEN 'reply' THEN 36 WHEN 'edit' THEN 40
  WHEN 'vote' THEN 80 WHEN 'report' THEN 5 WHEN 'appeal' THEN 3 WHEN 'staff' THEN 40 END;
 IF budget IS NULL OR ip IS NULL OR ip !~ '^(local|unknown|[a-f0-9]{64})$' THEN
  RAISE EXCEPTION 'Invalid rate bucket' USING ERRCODE='23514';
 END IF;
 FOREACH k IN ARRAY ARRAY['account:'||actor,'ip:'||ip] LOOP
  INSERT INTO quota VALUES(action_value,k,cutoff,1)
  ON CONFLICT(action,bucket) DO UPDATE SET
   used=CASE WHEN quota.window_start<cutoff THEN 1 ELSE quota.used+1 END,
   window_start=greatest(quota.window_start,cutoff)
  RETURNING used INTO used_count;
  IF used_count>(CASE WHEN k LIKE 'ip:%' THEN budget*4 ELSE budget END) THEN
   RAISE EXCEPTION 'Forum rate limit' USING ERRCODE='P0429';
  END IF;
 END LOOP;
END $$;

CREATE FUNCTION policy_state(review jsonb, title_value text, body_value text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE digest text;
BEGIN
 digest:=coalesce(encode(sha256(convert_to(title_value,'UTF8')),'hex'),'')||encode(sha256(convert_to(body_value,'UTF8')),'hex');
 IF jsonb_typeof(review) IS DISTINCT FROM 'object' OR review->>'digest' IS DISTINCT FROM digest
 OR review->>'policyVersion' IS DISTINCT FROM 'community-text-v3'
 OR coalesce(review->>'state','') NOT IN ('visible','held','blocked')
 OR jsonb_typeof(review->'codes') IS DISTINCT FROM 'array'
 OR octet_length(review::text)>1500 THEN
  RAISE EXCEPTION 'A matching content review is required' USING ERRCODE='23514';
 END IF;
 IF jsonb_array_length(review->'codes')>10 THEN RAISE EXCEPTION 'Policy detail limit' USING ERRCODE='23514'; END IF;
 IF review->>'state'='blocked' THEN RAISE EXCEPTION 'This text cannot be posted' USING ERRCODE='P0422'; END IF;
 RETURN review->>'state';
END $$;

-- A visible revision needs a matching review, including when written by the fixture owner.
ALTER TABLE post ADD CHECK (deleted OR visibility<>'visible' OR policy_state(policy,title,body) IN ('visible','held'));
ALTER TABLE reply ADD CHECK (deleted OR visibility<>'visible' OR policy_state(policy,NULL,body) IN ('visible','held'));

CREATE FUNCTION immutable_content() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 IF (NEW.id,NEW.author_id,NEW.request_id,NEW.original_digest,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.author_id,OLD.request_id,OLD.original_digest,OLD.created_at)
    AND NOT (NEW.id=OLD.id AND NEW.author_id='__physcratic_deleted_principal_v1__' AND NEW.deleted
      AND NEW.policy IS NULL AND NEW.request_id<>OLD.request_id AND NEW.created_at='epoch'
      AND NEW.original_digest=decode(repeat('00',32),'hex') AND NEW.visibility=OLD.visibility
      AND NEW.version=OLD.version+1 AND NEW.review_version=OLD.review_version+1
      AND current_user=pg_get_userbyid((SELECT nspowner FROM pg_namespace WHERE nspname='forum_fixture'))) THEN
  RAISE EXCEPTION 'Forum content identity is immutable' USING ERRCODE='23514';
 END IF;
 IF TG_TABLE_NAME='reply' AND
    (to_jsonb(NEW)->'post_id',to_jsonb(NEW)->'parent_id',to_jsonb(NEW)->'depth')
    IS DISTINCT FROM (to_jsonb(OLD)->'post_id',to_jsonb(OLD)->'parent_id',to_jsonb(OLD)->'depth') THEN
  RAISE EXCEPTION 'Forum reply ancestry is immutable' USING ERRCODE='23514';
 END IF;
 IF OLD.deleted AND NOT NEW.deleted THEN
  RAISE EXCEPTION 'Forum deletion cannot be reversed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER post_identity BEFORE UPDATE ON post FOR EACH ROW EXECUTE FUNCTION immutable_content();
CREATE TRIGGER reply_identity BEFORE UPDATE ON reply FOR EACH ROW EXECUTE FUNCTION immutable_content();

-- Count direct children whose local contribution survives. Ancestor authorization
-- is still evaluated separately. Routines lock the thread before reply writes,
-- and erasure locks the complete graph before its bulk tombstone updates.
CREATE FUNCTION sync_public_children() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE change record; contributions text;
BEGIN
 -- Aggregate a bulk statement before touching any parent. Most ordinary row
 -- updates change no contribution. Only fixed transition relations are used.
 contributions:=CASE TG_OP
  WHEN 'INSERT' THEN 'SELECT post_id,parent_id,1 AS delta FROM added WHERE visibility=''visible'' AND (NOT deleted OR public_children>0)'
  WHEN 'DELETE' THEN 'SELECT post_id,parent_id,-1 AS delta FROM removed WHERE visibility=''visible'' AND (NOT deleted OR public_children>0)'
  ELSE 'SELECT post_id,parent_id,1 AS delta FROM added WHERE visibility=''visible'' AND (NOT deleted OR public_children>0)
        UNION ALL SELECT post_id,parent_id,-1 FROM removed WHERE visibility=''visible'' AND (NOT deleted OR public_children>0)'
 END;
 FOR change IN EXECUTE format(
  'SELECT post_id,parent_id,sum(delta)::int AS delta FROM (%s) affected
   GROUP BY post_id,parent_id HAVING sum(delta)<>0 ORDER BY post_id,parent_id NULLS FIRST',contributions)
 LOOP
  IF change.parent_id IS NULL THEN
   UPDATE post SET public_children=public_children+change.delta WHERE id=change.post_id;
  ELSE
   UPDATE reply SET public_children=public_children+change.delta WHERE post_id=change.post_id AND id=change.parent_id;
  END IF;
 END LOOP;
 RETURN NULL;
END $$;
CREATE TRIGGER sync_public_children_insert AFTER INSERT ON reply REFERENCING NEW TABLE AS added
 FOR EACH STATEMENT EXECUTE FUNCTION sync_public_children();
CREATE TRIGGER sync_public_children_update AFTER UPDATE ON reply REFERENCING NEW TABLE AS added OLD TABLE AS removed
 FOR EACH STATEMENT EXECUTE FUNCTION sync_public_children();
CREATE TRIGGER sync_public_children_delete AFTER DELETE ON reply REFERENCING OLD TABLE AS removed
 FOR EACH STATEMENT EXECUTE FUNCTION sync_public_children();

-- Same live-account row lock as the canonical eraser and user restriction routine.
-- Every mutation takes this lock before any forum row lock.
CREATE FUNCTION lock_account(actor text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Forum mutations require a current snapshot' USING ERRCODE='25000';
 END IF;
 PERFORM 1 FROM public."user"
 WHERE id=actor AND "emailVerified" AND id<>'__physcratic_deleted_principal_v1__' FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501';
 END IF;
END $$;

CREATE FUNCTION lock_actor(actor text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
BEGIN
 PERFORM lock_account(actor);
 IF EXISTS (SELECT FROM public.community_restriction WHERE kind='user' AND user_id=actor AND restricted) THEN
  RAISE EXCEPTION 'Verified unrestricted account required' USING ERRCODE='42501';
 END IF;
END $$;

CREATE FUNCTION lock_post(root_id uuid, for_delete boolean DEFAULT false) RETURNS post
LANGUAGE plpgsql SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE item post;
BEGIN
 SELECT * INTO item FROM post WHERE id=root_id FOR UPDATE;
 IF NOT FOUND OR (NOT for_delete AND item.visibility<>'visible') THEN
  RAISE EXCEPTION 'Thread unavailable' USING ERRCODE='P0002';
 END IF;
 IF NOT for_delete AND (item.locked OR item.deleted) THEN
  RAISE EXCEPTION 'Thread closed' USING ERRCODE='P0409';
 END IF;
 RETURN item;
END $$;

-- All ancestors are in the same thread and depth decreases at every step.
CREATE FUNCTION reply_path_visible(root_id uuid, item_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE path_id uuid:=item_id; parent_key uuid; state_value text;
BEGIN
 FOR ancestor IN 1..4 LOOP
  SELECT parent_id,visibility INTO parent_key,state_value FROM reply WHERE post_id=root_id AND id=path_id;
  IF NOT FOUND OR state_value<>'visible' THEN RETURN false; END IF;
  IF parent_key IS NULL THEN RETURN true; END IF;
  path_id:=parent_key;
 END LOOP;
 RETURN false;
END
$$;

CREATE FUNCTION create_post(actor text, request_key uuid, category_value text, title_value text, body_value text, review jsonb, ip text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE original bytea:=sha256(convert_to(jsonb_build_array(category_value,title_value,body_value)::text,'UTF8')); existing post;
BEGIN
 PERFORM lock_actor(actor);
 SELECT * INTO existing FROM post WHERE author_id=actor AND request_id=request_key;
 IF FOUND THEN
  IF original<>existing.original_digest THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='P0409'; END IF;
  RETURN existing.id;
 END IF;
 PERFORM charge(actor,ip,'post');
 INSERT INTO post(author_id,request_id,original_digest,category,title,body,policy,visibility)
 VALUES(actor,request_key,original,category_value,title_value,body_value,review,policy_state(review,title_value,body_value)) RETURNING id INTO existing.id;
 RETURN existing.id;
END $$;

CREATE FUNCTION create_reply(actor text, request_key uuid, root_id uuid, parent_key uuid, body_value text, review jsonb, ip text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE original bytea:=sha256(convert_to(jsonb_build_array(root_id,parent_key,body_value)::text,'UTF8')); existing reply; level smallint:=1;
BEGIN
 PERFORM lock_actor(actor);
 SELECT * INTO existing FROM reply WHERE author_id=actor AND request_id=request_key;
 IF FOUND THEN
  IF original<>existing.original_digest THEN RAISE EXCEPTION 'Request conflict' USING ERRCODE='P0409'; END IF;
  RETURN existing.id;
 END IF;
 PERFORM charge(actor,ip,'reply');
 PERFORM lock_post(root_id);
 IF parent_key IS NOT NULL THEN
  SELECT depth+1 INTO level FROM reply WHERE post_id=root_id AND id=parent_key AND NOT deleted;
  IF NOT FOUND OR NOT reply_path_visible(root_id,parent_key) THEN
   RAISE EXCEPTION 'Reply unavailable' USING ERRCODE='P0002';
  END IF;
 END IF;
 INSERT INTO reply(post_id,parent_id,depth,author_id,request_id,original_digest,body,policy,visibility)
 VALUES(root_id,parent_key,level,actor,request_key,original,body_value,review,policy_state(review,NULL,body_value)) RETURNING id INTO existing.id;
 RETURN existing.id;
END $$;

CREATE FUNCTION change_post(actor text, root_id uuid, expected integer, title_value text, body_value text, review jsonb, ip text, expected_review integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE item post; removing boolean:=title_value IS NULL AND body_value IS NULL; next_state text;
BEGIN
 IF removing THEN
  PERFORM lock_account(actor);
 ELSE
  PERFORM lock_actor(actor);
  PERFORM charge(actor,ip,'edit');
 END IF;
 item:=lock_post(root_id,true);
 IF NOT removing AND item.locked THEN RAISE EXCEPTION 'Thread closed' USING ERRCODE='P0409'; END IF;
 IF item.author_id<>actor THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF item.deleted OR expected IS DISTINCT FROM item.version THEN RAISE EXCEPTION 'Post changed' USING ERRCODE='P0409'; END IF;
 IF removing AND (item.visibility<>'visible' OR expected_review IS NOT NULL) THEN
  IF expected_review IS DISTINCT FROM item.review_version THEN
   RAISE EXCEPTION 'Review changed' USING ERRCODE='P0409';
  END IF;
  IF item.visibility<>'visible' THEN
   PERFORM preserve_owner_removal(root_id,NULL,actor,item.version,item.review_version,item.title,item.body);
  END IF;
 END IF;
 IF NOT removing THEN next_state:=policy_state(review,title_value,body_value); END IF;
 UPDATE post SET title=title_value,body=body_value,deleted=removing,version=version+1,
  policy=review,review_version=review_version+1,
  visibility=CASE WHEN removing OR visibility<>'visible' THEN visibility ELSE next_state END WHERE id=root_id RETURNING version INTO expected;
 RETURN expected;
END $$;

CREATE FUNCTION change_reply(actor text, root_id uuid, item_id uuid, expected integer, body_value text, review jsonb, ip text, expected_review integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE item reply; removing boolean:=body_value IS NULL; next_state text; root post;
BEGIN
 IF removing THEN
  PERFORM lock_account(actor);
 ELSE
  PERFORM lock_actor(actor);
  PERFORM charge(actor,ip,'edit');
 END IF;
 root:=lock_post(root_id,true);
 IF NOT removing AND (root.locked OR root.deleted) THEN RAISE EXCEPTION 'Thread closed' USING ERRCODE='P0409'; END IF;
 SELECT * INTO item FROM reply WHERE post_id=root_id AND id=item_id FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Reply unavailable' USING ERRCODE='P0002';
 END IF;
 IF item.author_id<>actor THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF item.deleted OR expected IS DISTINCT FROM item.version THEN RAISE EXCEPTION 'Reply changed' USING ERRCODE='P0409'; END IF;
 IF removing AND (item.visibility<>'visible' OR expected_review IS NOT NULL) THEN
  IF expected_review IS DISTINCT FROM item.review_version THEN
   RAISE EXCEPTION 'Review changed' USING ERRCODE='P0409';
  END IF;
  IF item.visibility<>'visible' THEN
   PERFORM preserve_owner_removal(root_id,item_id,actor,item.version,item.review_version,NULL,item.body);
  END IF;
 END IF;
 IF NOT removing THEN next_state:=policy_state(review,NULL,body_value); END IF;
 UPDATE reply SET body=body_value,deleted=removing,version=version+1,
  policy=review,review_version=review_version+1,
  visibility=CASE WHEN removing OR visibility<>'visible' THEN visibility ELSE next_state END WHERE id=item_id RETURNING version INTO expected;
 RETURN expected;
END $$;

CREATE FUNCTION set_vote(actor text, root_id uuid, item_id uuid, desired boolean, ip text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE root post; item reply; affected integer; new_score integer; step integer;
BEGIN
 PERFORM lock_actor(actor);
 PERFORM charge(actor,ip,'vote');
 root:=lock_post(root_id);
 IF desired IS NULL THEN RAISE EXCEPTION 'Vote state required' USING ERRCODE='23514'; END IF;
 step:=CASE WHEN desired THEN 1 ELSE -1 END;
 IF item_id IS NULL THEN
  IF root.author_id=actor THEN RAISE EXCEPTION 'Self voting is unavailable' USING ERRCODE='23514'; END IF;
  IF desired THEN
   INSERT INTO post_vote VALUES(root_id,actor) ON CONFLICT DO NOTHING;
  ELSE
   DELETE FROM post_vote WHERE post_id=root_id AND voter_id=actor;
  END IF;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected=0 THEN RETURN root.score; END IF;
  UPDATE post SET score=score+step WHERE id=root_id RETURNING score INTO new_score;
 ELSE
  SELECT * INTO item FROM reply WHERE post_id=root_id AND id=item_id FOR UPDATE;
  IF NOT FOUND OR item.deleted OR NOT reply_path_visible(root_id,item_id) THEN
   RAISE EXCEPTION 'Reply unavailable' USING ERRCODE='P0002';
  END IF;
  IF item.author_id=actor THEN RAISE EXCEPTION 'Self voting is unavailable' USING ERRCODE='23514'; END IF;
  IF desired THEN
   INSERT INTO reply_vote VALUES(root_id,item_id,actor) ON CONFLICT DO NOTHING;
  ELSE
   DELETE FROM reply_vote WHERE reply_id=item_id AND voter_id=actor;
  END IF;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected=0 THEN RETURN item.score; END IF;
  UPDATE reply SET score=score+step WHERE id=item_id RETURNING score INTO new_score;
 END IF;
 RETURN new_score;
END $$;

-- The disposable installer supplies the existing public profile predicates.
CREATE FUNCTION attribution(subject text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 BEGIN
 RETURN (SELECT CASE
  WHEN subject='__physcratic_deleted_principal_v1__' THEN jsonb_build_object('state','deleted')
  WHEN cp.user_id IS NULL THEN jsonb_build_object('state','unavailable')
  WHEN NOT coalesce((/* PROFILE_ELIGIBLE */ false),false)
    OR EXISTS(SELECT FROM public.community_restriction WHERE kind='user' AND user_id=subject AND restricted)
   THEN jsonb_build_object('state','private')
  ELSE jsonb_build_object('state','eligible','author',jsonb_build_object('handle',cp.handle,
    'displayName',/* PROFILE_NAME */ cp.handle,'medals',/* PUBLIC_MEDALS */ '[]'::jsonb))
 END
 FROM (VALUES (subject)) account(user_id) LEFT JOIN public.community_profile cp ON cp.user_id=account.user_id);
 EXCEPTION WHEN undefined_table OR insufficient_privilege THEN
  RETURN jsonb_build_object('state','unavailable');
 END
$$;

CREATE FUNCTION byline(subject text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 SELECT attribution(subject)->'author'
$$;

-- SQL projections enumerate every public field. No ownership data goes to the read role.
CREATE FUNCTION feed(category_value text, sorting text, page_size integer, after_score integer, after_created timestamptz, after_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE selected jsonb;
BEGIN
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 50
 OR category_value IS NULL OR category_value NOT IN ('all','physics','olympiad','general')
 OR sorting IS NULL OR sorting NOT IN ('new','top')
 OR (after_created IS NULL)<>(after_id IS NULL)
 OR (after_score IS NOT NULL)<>(after_id IS NOT NULL AND sorting='top')
 OR after_score<0 THEN
  RAISE EXCEPTION 'Invalid feed position' USING ERRCODE='23514';
 END IF;
 -- SQL fragments are fixed strings. Bind all cursor and filter values.
 EXECUTE format($query$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'category',p.category,'title',p.title,
   'revision',p.version,'preview',left(p.body,220),'createdAt',p.created_at,'score',p.score,'author',byline(p.author_id))
   ORDER BY %1$s),'[]') FROM (
   SELECT * FROM post WHERE visibility='visible' AND NOT deleted %2$s %3$s ORDER BY %1$s LIMIT $2
  ) p
 $query$,
  CASE WHEN sorting='top' THEN 'score DESC,created_at DESC,id DESC' ELSE 'created_at DESC,id DESC' END,
  CASE WHEN category_value='all' THEN '' ELSE 'AND category=$1' END,
  CASE WHEN after_id IS NULL THEN '' WHEN sorting='top' THEN 'AND (score,created_at,id)<($3,$4,$5)'
   ELSE 'AND (created_at,id)<($4,$5)' END)
 INTO selected USING category_value,page_size,after_score,after_created,after_id;
 RETURN selected;
END $$;

-- A tombstone is a path to surviving visible text. Hidden and held branches stay pruned.
CREATE FUNCTION has_visible_contributions(root_id uuid, parent_key uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 WITH RECURSIVE direct AS (
  SELECT id,deleted FROM reply
  WHERE post_id=root_id AND parent_key IS NULL AND parent_id IS NULL AND visibility='visible'
  UNION ALL
  SELECT id,deleted FROM reply WHERE post_id=root_id AND parent_id=parent_key AND visibility='visible'
 ), children AS (
  SELECT id,deleted FROM direct
  UNION ALL
  SELECT r.id,r.deleted FROM reply r JOIN children c ON r.parent_id=c.id
  WHERE r.post_id=root_id AND r.visibility='visible' AND c.deleted
 )
 SELECT EXISTS(SELECT FROM children WHERE NOT deleted)
$$;

CREATE FUNCTION reply_is_public(root_id uuid, item_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 SELECT reply_path_visible(root_id,item_id) AND EXISTS(
  SELECT FROM reply WHERE post_id=root_id AND id=item_id
  AND (NOT deleted OR public_children>0)
 )
$$;

CREATE FUNCTION thread(root_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
 SELECT jsonb_build_object('id',id,'category',category,'title',title,'body',body,
  'createdAt',CASE WHEN deleted THEN NULL ELSE created_at END,'score',CASE WHEN deleted THEN NULL ELSE score END,
  'deleted',deleted,'revision',CASE WHEN NOT deleted THEN version END,'locked',locked OR deleted,'author',CASE WHEN NOT deleted THEN byline(author_id) END)
 FROM post WHERE id=root_id AND visibility='visible' AND
 (NOT deleted OR public_children>0)
$$;

CREATE FUNCTION replies(root_id uuid, parent_key uuid, page_size integer, after_created timestamptz, after_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE selected jsonb;
BEGIN
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 50 OR (after_created IS NULL)<>(after_id IS NULL) THEN
  RAISE EXCEPTION 'Invalid reply position' USING ERRCODE='23514';
 END IF;
 IF thread(root_id) IS NULL OR (parent_key IS NOT NULL AND NOT reply_is_public(root_id,parent_key)) THEN RETURN NULL; END IF;
 EXECUTE format($query$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'depth',r.depth,'body',r.body,'deleted',r.deleted,
   'createdAt',CASE WHEN r.deleted THEN NULL ELSE r.created_at END,'score',CASE WHEN r.deleted THEN NULL ELSE r.score END,
   'revision',CASE WHEN NOT r.deleted THEN r.version END,'hasChildren',r.public_children>0,
   'positionCreatedAt',r.created_at,'author',CASE WHEN NOT r.deleted THEN byline(r.author_id) END) ORDER BY r.created_at,r.id),'[]')
  FROM (SELECT id,depth,body,deleted,created_at,score,author_id,version,public_children FROM reply
   WHERE post_id=$1 AND %s AND visibility='visible' AND (NOT deleted OR public_children>0) %s
   ORDER BY parent_id,created_at,id LIMIT $3) r
 $query$,CASE WHEN parent_key IS NULL THEN 'parent_id IS NULL' ELSE 'parent_id=$2' END,
  CASE WHEN after_id IS NULL THEN '' ELSE 'AND (created_at,id)>($4,$5)' END)
 INTO selected USING root_id,parent_key,page_size,after_created,after_id;
 RETURN selected;
END $$;

CREATE FUNCTION viewer(actor text, root_id uuid, item_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, forum_fixture, pg_temp AS $$
DECLARE root post; item reply; mine boolean; allowed boolean; version_value integer; gone boolean; upvoted boolean;
BEGIN
 IF thread(root_id) IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO STRICT root FROM post WHERE id=root_id;
 IF item_id IS NULL THEN
  mine:=root.author_id=actor;
  version_value:=root.version;
  gone:=root.deleted;
  upvoted:=EXISTS(SELECT FROM post_vote WHERE post_id=root_id AND voter_id=actor);
 ELSE
  IF NOT reply_is_public(root_id,item_id) THEN RETURN NULL; END IF;
  SELECT * INTO STRICT item FROM reply WHERE post_id=root_id AND id=item_id;
  mine:=item.author_id=actor;
  version_value:=item.version;
  gone:=item.deleted;
  upvoted:=EXISTS(SELECT FROM reply_vote WHERE reply_id=item_id AND voter_id=actor);
 END IF;
 allowed:=EXISTS(SELECT FROM public."user" WHERE id=actor AND "emailVerified" AND id<>'__physcratic_deleted_principal_v1__')
  AND NOT EXISTS(SELECT FROM public.community_restriction WHERE kind='user' AND user_id=actor AND restricted);
 RETURN jsonb_build_object('canEdit',allowed AND mine AND NOT gone AND NOT root.locked AND NOT root.deleted,
  'canDelete',allowed AND mine AND NOT gone,'canVote',allowed AND NOT mine AND NOT gone AND NOT root.locked AND NOT root.deleted,
  'version',CASE WHEN allowed AND mine AND NOT gone THEN version_value END,'voted',allowed AND NOT gone AND upvoted,
  'edit',CASE WHEN allowed AND mine AND NOT gone AND NOT root.locked AND NOT root.deleted THEN
   jsonb_build_object('version',version_value,'title',CASE WHEN item_id IS NULL THEN root.title END,
    'body',CASE WHEN item_id IS NULL THEN root.body ELSE item.body END) END);
END $$;

/* FORUM_MODERATION */

/* FORUM_PROOFS */

/* FORUM_ERASURE */

REVOKE ALL ON ALL TABLES IN SCHEMA forum_fixture FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA forum_fixture FROM PUBLIC;
COMMIT;
