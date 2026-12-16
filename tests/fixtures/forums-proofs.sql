-- Loaded inside the named disposable Forums installation transaction.
CREATE TABLE proof_generation (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 generation uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO proof_generation DEFAULT VALUES;

CREATE TABLE authorization_proof (
 digest bytea PRIMARY KEY CHECK (octet_length(digest)=32),
 actor_id text NOT NULL REFERENCES public."user"(id) ON DELETE RESTRICT,
 session_id text NOT NULL,
 session_binding bytea NOT NULL CHECK (octet_length(session_binding)=32),
 operation text NOT NULL,
 arguments_digest bytea NOT NULL CHECK (octet_length(arguments_digest)=32),
 audience name NOT NULL,
 database_oid oid NOT NULL,
 backend_pid integer NOT NULL CHECK (backend_pid>0),
 transaction_id xid8 NOT NULL,
 generation uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 UNIQUE (database_oid, generation, transaction_id)
);
CREATE INDEX authorization_proof_actor ON authorization_proof(actor_id,digest);
CREATE INDEX authorization_proof_expiry ON authorization_proof(expires_at);

CREATE FUNCTION proof_audience(operation text, args jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
DECLARE expected integer; staff boolean:=false;
BEGIN
 IF jsonb_typeof(args) IS DISTINCT FROM 'array' OR octet_length(args::text)>60000 THEN
  RAISE EXCEPTION 'Invalid Forum arguments' USING ERRCODE='23514';
 END IF;
 CASE operation
  WHEN 'viewer' THEN expected:=2;
  WHEN 'create_post' THEN expected:=6;
  WHEN 'create_reply' THEN expected:=6;
  WHEN 'change_post' THEN expected:=7;
  WHEN 'change_reply' THEN expected:=7;
  WHEN 'set_vote' THEN expected:=4;
  WHEN 'moderation_read' THEN
   expected:=4;
   IF jsonb_typeof(args->0) IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'Invalid Forum scope' USING ERRCODE='23514';
   END IF;
   staff:=(args->>0)::boolean;
  WHEN 'moderation_write' THEN
   expected:=2;
   CASE args->1->>'op'
    WHEN 'report','appeal' THEN staff:=false;
    WHEN 'review','resolve-report','resolve-appeal','close-stale','lock' THEN staff:=true;
    ELSE RAISE EXCEPTION 'Invalid Forum moderation operation' USING ERRCODE='23514';
   END CASE;
  ELSE RAISE EXCEPTION 'Invalid Forum operation' USING ERRCODE='23514';
 END CASE;
 IF jsonb_array_length(args)<>expected THEN
  RAISE EXCEPTION 'Invalid Forum arguments' USING ERRCODE='23514';
 END IF;
 RETURN CASE WHEN staff THEN '_staff' ELSE '_member' END;
END $$;

-- PostgreSQL canonicalizes the arguments for both ends of the exchange.
-- The application sees only the context digest and its own transaction identity.
CREATE FUNCTION proof_context_digest(database_oid oid, generation uuid, audience name, executor_pid integer,
 executor_xid xid8, operation text, arguments_digest bytea) RETURNS bytea
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
 SELECT sha256(convert_to(jsonb_build_array('forum-proof-v2', database_oid::text,generation,audience,
  executor_pid,executor_xid::text,operation,encode(arguments_digest,'hex'))::text,'UTF8'))
$$;

CREATE FUNCTION forum_proof_context(operation text, args jsonb) RETURNS TABLE(pid integer, xid text, binding_context bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
DECLARE executor_xid xid8; audience name:=current_database()||proof_audience(operation,args);
BEGIN
 IF session_user<>audience OR current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Forum executor required' USING ERRCODE='42501';
 END IF;
 executor_xid:=pg_current_xact_id();
 RETURN QUERY SELECT pg_backend_pid(),executor_xid::text,
  proof_context_digest(d.oid,g.generation,audience,pg_backend_pid(),executor_xid,operation,sha256(convert_to(args::text,'UTF8')))
 FROM pg_database d CROSS JOIN proof_generation g WHERE d.datname=current_database();
END $$;

CREATE FUNCTION issue_forum_proof(session_key text, binding bytea, proof_digest bytea, executor_pid integer,
 executor_xid xid8, operation text, args jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, forum_fixture, pg_temp
 SET lock_timeout='150ms' AS $$
DECLARE
 suffix text:=proof_audience(operation,args); actor text; valid_until timestamptz;
 current_generation uuid; target_database oid; audience name:=current_database()||suffix;
 arguments_digest bytea:=sha256(convert_to(args::text,'UTF8')); context_digest bytea;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR
    octet_length(binding) IS DISTINCT FROM 32 OR octet_length(proof_digest) IS DISTINCT FROM 32 OR
    executor_pid IS NULL OR executor_pid<=0 OR executor_xid IS NULL OR
    session_key IS NULL OR octet_length(session_key)>200 THEN
  RAISE EXCEPTION 'Invalid Forum proof request' USING ERRCODE='42501';
 END IF;
 SELECT generation INTO STRICT current_generation FROM proof_generation;
 SELECT oid INTO STRICT target_database FROM pg_database WHERE datname=current_database();
 context_digest:=proof_context_digest(target_database,current_generation,audience,executor_pid,executor_xid,operation,arguments_digest);
 -- Read the indexed session first, then take the same subject lock order as erasure.
 -- Never wait on an executor's account lock. The executor has only reserved its xid.
 SELECT s."userId" INTO actor FROM public."session" s
  WHERE s.id=session_key AND s."expiresAt">clock_timestamp() AT TIME ZONE 'UTC'
   AND sha256(proof_digest||context_digest||convert_to(s.token,'UTF8'))=binding;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current session required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public."user" WHERE id=actor AND "emailVerified" AND id<>'__physcratic_deleted_principal_v1__'
  FOR KEY SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501'; END IF;
 SELECT s."expiresAt" AT TIME ZONE 'UTC' INTO valid_until FROM public."session" s
 WHERE s.id=session_key AND s."userId"=actor AND s."expiresAt">clock_timestamp() AT TIME ZONE 'UTC'
  AND sha256(proof_digest||context_digest||convert_to(s.token,'UTF8'))=binding;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current session required' USING ERRCODE='42501'; END IF;
 IF suffix='_staff' AND (NOT EXISTS(SELECT FROM public.community_staff WHERE user_id=actor AND role IN ('moderator','admin'))
  OR EXISTS(SELECT FROM public.community_restriction WHERE kind='user' AND user_id=actor AND restricted)) THEN
  RAISE EXCEPTION 'Current staff authority required' USING ERRCODE='42501';
 END IF;

 PERFORM 1 FROM proof_generation WHERE generation=current_generation FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Forum proof generation changed' USING ERRCODE='42501'; END IF;
 -- Bound the proof store independently of request admission.
 PERFORM pg_advisory_xact_lock(75322141,8);
 DELETE FROM authorization_proof
  WHERE digest IN (SELECT digest FROM authorization_proof WHERE expires_at<=clock_timestamp()
   ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED);
 IF (SELECT count(*) FROM authorization_proof)>=6000 THEN RETURN 1; END IF;
 IF valid_until<=clock_timestamp() THEN
  RAISE EXCEPTION 'Current session required' USING ERRCODE='42501';
 END IF;
 INSERT INTO authorization_proof VALUES (proof_digest,actor,session_key,binding,operation,
  arguments_digest,audience,target_database,executor_pid,executor_xid,
  current_generation,least(valid_until,clock_timestamp()+interval '15 seconds'));
 RETURN 0;
END $$;

CREATE FUNCTION use_forum_proof(secret bytea, operation text, args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, forum_fixture, pg_temp AS $$
DECLARE
 suffix text:=proof_audience(operation,args);
 proof authorization_proof; actor text; owner_id text; root_id uuid; reply_id uuid;
 proof_digest bytea; reading boolean:=operation IN ('viewer','moderation_read');
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR
    octet_length(secret) IS DISTINCT FROM 32 OR session_user<>current_database()||suffix THEN
  RAISE EXCEPTION 'Forum proof required' USING ERRCODE='42501';
 END IF;
 proof_digest:=sha256(secret);
 SELECT p.* INTO proof FROM authorization_proof p
 JOIN proof_generation g ON g.generation=p.generation
 WHERE p.digest=proof_digest AND p.audience=session_user AND p.operation=use_forum_proof.operation
   AND p.arguments_digest=sha256(convert_to(args::text,'UTF8'))
   AND p.database_oid=(SELECT oid FROM pg_database WHERE datname=current_database())
   AND p.backend_pid=pg_backend_pid() AND p.transaction_id=pg_current_xact_id_if_assigned()
   AND p.expires_at>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Forum proof required' USING ERRCODE='42501'; END IF;
 -- Apply the concurrency budget even when the restricted SQL LOGIN is used
 -- directly. Transaction rollback releases both the slot and proof consumption.
 PERFORM 1 FROM generate_series(CASE WHEN reading THEN 4 ELSE 6 END,CASE WHEN reading THEN 5 ELSE 7 END) slot
  WHERE pg_try_advisory_xact_lock(75322141,slot) LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Forum work limit' USING ERRCODE='P0429'; END IF;
 actor:=proof.actor_id;
 IF suffix='_staff' AND operation='moderation_write' THEN
  root_id:=(args->1->>'postId')::uuid;
  reply_id:=(args->1->>'replyId')::uuid;
  IF reply_id IS NULL THEN SELECT author_id INTO owner_id FROM post WHERE id=root_id;
  ELSE SELECT author_id INTO owner_id FROM reply WHERE post_id=root_id AND id=reply_id; END IF;
  PERFORM 1 FROM public."user" WHERE id IN (actor,owner_id) ORDER BY id FOR UPDATE;
 END IF;
 PERFORM lock_account(actor);
 PERFORM 1 FROM public."session" s
  WHERE s.id=proof.session_id AND s."userId"=actor AND s."expiresAt">clock_timestamp() AT TIME ZONE 'UTC'
   AND sha256(proof_digest||proof_context_digest(proof.database_oid,proof.generation,proof.audience,
     proof.backend_pid,proof.transaction_id,operation,proof.arguments_digest)||convert_to(s.token,'UTF8'))=proof.session_binding FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Current session required' USING ERRCODE='42501'; END IF;
 IF suffix='_staff' THEN PERFORM staff_role(actor); END IF;
 -- The owner-removal and own-queue routines retain their existing narrower
 -- restriction policy. Their other actions check restrictions under this lock.
 PERFORM 1 FROM proof_generation WHERE generation=proof.generation FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Forum proof generation changed' USING ERRCODE='42501'; END IF;
 DELETE FROM authorization_proof p WHERE p.digest=proof_digest AND p.expires_at>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Forum proof expired' USING ERRCODE='42501'; END IF;
 CASE operation
  WHEN 'viewer' THEN RETURN viewer(actor,(args->>0)::uuid,(args->>1)::uuid);
  WHEN 'create_post' THEN RETURN to_jsonb(create_post(actor,(args->>0)::uuid,args->>1,args->>2,args->>3,args->4,args->>5));
  WHEN 'create_reply' THEN RETURN to_jsonb(create_reply(actor,(args->>0)::uuid,(args->>1)::uuid,(args->>2)::uuid,args->>3,args->4,args->>5));
  WHEN 'change_post' THEN RETURN to_jsonb(change_post(actor,(args->>0)::uuid,(args->>1)::integer,args->>2,args->>3,NULLIF(args->4,'null'),args->>5,(args->>6)::integer));
  WHEN 'change_reply' THEN RETURN to_jsonb(change_reply(actor,(args->>0)::uuid,(args->>1)::uuid,(args->>2)::integer,args->>3,NULLIF(args->4,'null'),args->>5,(args->>6)::integer));
  WHEN 'set_vote' THEN RETURN to_jsonb(set_vote(actor,(args->>0)::uuid,(args->>1)::uuid,(args->>2)::boolean,args->>3));
  WHEN 'moderation_read' THEN RETURN moderation_read(actor,(args->>0)::boolean,(args->>1)::uuid,(args->>2)::uuid,(args->>3)::uuid);
  WHEN 'moderation_write' THEN RETURN moderation_write(actor,args->>0,args->1);
  ELSE RAISE EXCEPTION 'Invalid Forum operation' USING ERRCODE='23514';
 END CASE;
END $$;
