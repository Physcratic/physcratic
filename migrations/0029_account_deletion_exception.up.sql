BEGIN;

-- Ordinary requests and receipts keep their original shape and semantics at
-- the public interfaces. Only the trusted owner can open or run an exception.
ALTER TABLE account_deletion_request
 ADD COLUMN exception_authority_sha256 text CHECK (exception_authority_sha256 ~ '^[a-f0-9]{64}$'),
 ADD COLUMN exception_email_sha256 text CHECK (exception_email_sha256 ~ '^[a-f0-9]{64}$'),
 ADD COLUMN exception_reviewed_intent text CHECK (exception_reviewed_intent ~ '^[a-f0-9]{64}$'),
 ADD COLUMN exception_reviewers text[] NOT NULL DEFAULT '{}',
 ADD COLUMN exception_reviewer_generations timestamptz[] NOT NULL DEFAULT '{}',
 ADD CHECK ((exception_authority_sha256 IS NULL) = (exception_email_sha256 IS NULL)),
 ADD CHECK (cardinality(exception_reviewers)<=2 AND array_position(exception_reviewers,NULL) IS NULL
   AND cardinality(exception_reviewers)=cardinality(exception_reviewer_generations)
   AND array_position(exception_reviewer_generations,NULL) IS NULL
   AND ((cardinality(exception_reviewers)=0) = (exception_reviewed_intent IS NULL))
   AND (exception_authority_sha256 IS NOT NULL OR cardinality(exception_reviewers)=0));
ALTER TABLE account_deletion_receipt_store ADD COLUMN exceptional boolean NOT NULL DEFAULT false;

CREATE FUNCTION account_deletion_open_exception(subject text, fingerprint text, email_sha256 text,
 authority_sha256 text, verified_at timestamptz) RETURNS uuid
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE request_id uuid; existing_subject text; snapshot jsonb;
BEGIN
 PERFORM account_deletion_policy_ready();
 IF subject IS NULL OR subject='__physcratic_deleted_principal_v1__'
   OR (fingerprint ~ '^[a-f0-9]{64}$') IS NOT TRUE
   OR (email_sha256 ~ '^[a-f0-9]{64}$') IS NOT TRUE
   OR (authority_sha256 ~ '^[a-f0-9]{64}$') IS NOT TRUE
   OR (verified_at<=clock_timestamp() AND verified_at+interval '24 hours'>clock_timestamp()) IS NOT TRUE THEN
   RAISE EXCEPTION 'Exact verified exception authority required' USING ERRCODE='42501';
 END IF;
 PERFORM 1 FROM "user" WHERE id=subject FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exact subject could not be verified' USING ERRCODE='42501'; END IF;
 snapshot:=account_deletion_scope(subject);
 IF snapshot->>'subjectFingerprint' IS DISTINCT FROM fingerprint
   OR snapshot->>'emailSha256' IS DISTINCT FROM email_sha256 THEN
   RAISE EXCEPTION 'Exact subject could not be verified' USING ERRCODE='42501';
 END IF;
 -- The same external authority record can only open one live case. Repeating
 -- an uncertain call never refreshes the original window or changes subjects.
 PERFORM pg_advisory_xact_lock(hashtextextended('erasure-exception:'||authority_sha256,0));
 SELECT id,user_id INTO request_id,existing_subject FROM account_deletion_request
   WHERE exception_authority_sha256=authority_sha256;
 IF FOUND THEN
   IF existing_subject IS DISTINCT FROM subject THEN
     RAISE EXCEPTION 'Exception authority belongs to another subject' USING ERRCODE='42501';
   END IF;
   RETURN request_id;
 END IF;
 INSERT INTO account_deletion_request(user_id,nonce,expires_at,exception_authority_sha256,exception_email_sha256)
 VALUES(subject, encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex'),
   verified_at+interval '24 hours', authority_sha256,email_sha256) RETURNING id INTO request_id;
 RETURN request_id;
END $$;

CREATE UNIQUE INDEX account_deletion_exception_authority
 ON account_deletion_request(exception_authority_sha256) WHERE exception_authority_sha256 IS NOT NULL;

-- Called only by the existing operator SECURITY DEFINER after fresh staff
-- authentication. It can record approval, but has no erasure capability.
CREATE FUNCTION account_deletion_review_exception(actor text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE case_id uuid; intent text; snapshot jsonb; pending account_deletion_request%ROWTYPE;
 reviewers text[]; generations timestamptz[]; generation timestamptz;
BEGIN
 IF jsonb_typeof(payload) IS DISTINCT FROM 'object'
   OR NOT (payload ?& ARRAY['id','intentSha256','accessPurpose'])
   OR payload - ARRAY['id','intentSha256','accessPurpose'] <> '{}' THEN
   RAISE EXCEPTION 'Exact exception review required' USING ERRCODE='42501';
 END IF;
 case_id:=(payload->>'id')::uuid;
 intent:=payload->>'intentSha256';
 IF case_id IS NULL OR (intent ~ '^[a-f0-9]{64}$') IS NOT TRUE THEN
   RAISE EXCEPTION 'Exact exception review required' USING ERRCODE='42501';
 END IF;
 snapshot:=account_deletion_arm_scope(case_id);
 SELECT * INTO STRICT pending FROM account_deletion_request WHERE id=case_id;
 IF pending.user_id=actor OR pending.exception_authority_sha256 IS NULL
   OR pending.arm_intent_sha256 IS DISTINCT FROM intent
   OR pending.armed_scope_sha256 IS DISTINCT FROM snapshot->>'scopeSha256'
   OR pending.armed_until<=clock_timestamp() OR intent=ANY(pending.revoked_arm_intents) THEN
   RAISE EXCEPTION 'Independent current exception approval required' USING ERRCODE='42501';
 END IF;
 reviewers:=CASE WHEN pending.exception_reviewed_intent=intent THEN pending.exception_reviewers ELSE '{}'::text[] END;
 generations:=CASE WHEN pending.exception_reviewed_intent=intent THEN pending.exception_reviewer_generations ELSE '{}'::timestamptz[] END;
 -- All previously recorded reviewers must retain their exact appointment.
 -- Authorization of this actor already locked their current staff row.
 IF (SELECT count(*) FROM (
   SELECT s.user_id FROM community_staff s JOIN unnest(reviewers,generations) review(id,appointed)
      ON s.user_id=review.id AND s.updated_at=review.appointed WHERE s.role='admin'
   ORDER BY s.user_id FOR SHARE OF s NOWAIT
 ) current_reviewers)<>cardinality(reviewers) THEN
   RAISE EXCEPTION 'Reviewer appointment changed. Disarm and review a new intent' USING ERRCODE='42501';
 END IF;
 -- Idempotent retry for the same authenticated reviewer. It never counts twice.
 IF actor=ANY(reviewers) THEN RETURN jsonb_build_object('approvals',cardinality(reviewers)); END IF;
 IF cardinality(reviewers)>=2 THEN RAISE EXCEPTION 'Exception review already recorded' USING ERRCODE='42501'; END IF;
 reviewers:=array_append(reviewers,actor);
 SELECT updated_at INTO STRICT generation FROM community_staff WHERE user_id=actor AND role='admin';
 UPDATE account_deletion_request SET exception_reviewed_intent=intent,exception_reviewers=reviewers,
   exception_reviewer_generations=array_append(generations,generation) WHERE id=case_id;
 INSERT INTO account_deletion_access(operator_tag,purpose,action,expires_at)
 SELECT actor,payload->>'accessPurpose','approve-exception',clock_timestamp()+access_lifetime FROM account_deletion_policy;
 RETURN jsonb_build_object('approvals',cardinality(reviewers));
END $$;

-- The eraser checks current admins again under locks. Role changes, revocation,
-- re-arm, scope drift and permit epoch changes all fail closed.
CREATE FUNCTION account_deletion_verify_exception(pending account_deletion_request, intent text) RETURNS boolean
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE reviewers integer;
BEGIN
 IF intent IS NULL OR pending.arm_intent_sha256 IS DISTINCT FROM intent
   OR pending.exception_reviewed_intent IS DISTINCT FROM intent
   OR pending.exception_authority_sha256 IS NULL
   OR pending.armed_until IS NULL
   OR least(pending.armed_until,pending.expires_at)<=clock_timestamp()
   OR pending.user_id=ANY(pending.exception_reviewers)
   OR intent=ANY(pending.revoked_arm_intents) THEN RETURN false; END IF;
 SELECT count(DISTINCT user_id) INTO reviewers FROM (
   SELECT s.user_id FROM community_staff s
   JOIN unnest(pending.exception_reviewers,pending.exception_reviewer_generations) review(id,appointed)
     ON s.user_id=review.id AND s.updated_at=review.appointed WHERE s.role='admin'
   ORDER BY s.user_id FOR SHARE OF s NOWAIT
 ) active;
 RETURN reviewers=2;
END $$;

DO $migration$
DECLARE schema_name text := current_schema(); body text; definition text; edit text[];
 signature text; expected record;
BEGIN
 FOR expected IN SELECT * FROM (VALUES
   ('account_deletion_execute(text,text,text,text)','14abb9b56a4786c4a6d30dd7e7fe23e37a1f11e08a04123247729b3c7ccbbb5d',true),
   ('account_deletion_open_request(text,text,text,text)','ef084b644a322fc303c47f35be715a0d769162f3e6b0987334b958d8168e813d',true),
   ('account_deletion_arm_scope(uuid)','692b4f137b4bfd060464d4e3186a2b44a5bbcf5643519c9aa7d4fea71f505303',false),
   ('account_deletion_evidence_control(text,text,text,text,jsonb)','7bc6b4116077a3fb6472d78e78583145d60052f9b5b49b92bbc9a5d2dc6461ca',true)
 ) p(signature,sha,definer) LOOP
   IF NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(format('%I.%s',schema_name,expected.signature))
     AND p.proowner=current_user::regrole AND p.prosecdef=expected.definer
     AND p.proconfig=ARRAY['search_path=pg_catalog, '||quote_ident(schema_name)||', pg_temp']
     AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=expected.sha) THEN
     RAISE EXCEPTION 'Unexpected 0028 routine %',expected.signature;
   END IF;
 END LOOP;

 SELECT prosrc INTO STRICT body FROM pg_proc WHERE oid='account_deletion_execute(text,text,text,text)'::regprocedure;
 FOREACH edit SLICE 1 IN ARRAY ARRAY[
  ARRAY[$old$IF receipt.actor_tag<>receipt_tag THEN$old$,
        $new$IF receipt.actor_tag<>receipt_tag OR receipt.exceptional<>(exception_intent IS NOT NULL)
       OR (exception_intent IS NOT NULL AND (
          receipt.arm_intent_sha256 IS DISTINCT FROM exception_intent
          OR EXISTS (SELECT FROM "user" WHERE id=actor)
          OR EXISTS (SELECT FROM "session" WHERE "userId"=actor)
          OR EXISTS (SELECT FROM account WHERE "userId"=actor))) THEN$new$],
  ARRAY[$old$ IF credential_hash IS NULL OR credential_hash='' THEN
   RAISE EXCEPTION 'Fresh credential proof required' USING ERRCODE='42501';
 END IF;
 PERFORM account_deletion_auth(actor,session_token,credential_hash);$old$,
        $new$ IF exception_intent IS NULL THEN
  IF credential_hash IS NULL OR credential_hash='' THEN
   RAISE EXCEPTION 'Fresh credential proof required' USING ERRCODE='42501';
  END IF;
  PERFORM account_deletion_auth(actor,session_token,credential_hash);
 ELSE
  PERFORM 1 FROM "user" WHERE id=actor FOR UPDATE;
  IF NOT FOUND THEN
   -- A competing commit may have removed the subject while this call waited.
   -- The receipt path is handled by the case wrapper on reconciliation.
   RAISE EXCEPTION 'Exception outcome needs reconciliation' USING ERRCODE='P0027';
  END IF;
 END IF;$new$],
  ARRAY[$old$AND r.armed_until>clock_timestamp() FOR UPDATE;$old$,
        $new$AND r.armed_until>clock_timestamp()
     AND (r.exception_authority_sha256 IS NOT NULL)=(exception_intent IS NOT NULL) FOR UPDATE;$new$],
  ARRAY[$old$encode(sha256(convert_to(account_deletion_scope(actor)::text,'UTF8')),'hex')$old$,
        $new$(account_deletion_arm_scope(approved_request.id)->>'scopeSha256')$new$],
  ARRAY[$old$ SELECT email INTO email_value FROM "user" WHERE id=actor;$old$,
        $new$ IF exception_intent IS NOT NULL AND NOT account_deletion_verify_exception(approved_request,exception_intent) THEN
  RAISE EXCEPTION 'Independent current exception approvals required' USING ERRCODE='42501';
 END IF;
 SELECT email INTO email_value FROM "user" WHERE id=actor;$new$],
  ARRAY[$old$expires_at,arm_intent_sha256) VALUES(approved_request.id,nonce_hash,receipt_tag,clock_timestamp()+policy.receipt_lifetime,approved_request.arm_intent_sha256)$old$,
        $new$expires_at,arm_intent_sha256,exceptional) VALUES(approved_request.id,nonce_hash,receipt_tag,clock_timestamp()+policy.receipt_lifetime,approved_request.arm_intent_sha256,exception_intent IS NOT NULL)$new$]
 ] LOOP
  IF strpos(body,edit[1])=0 OR strpos(substr(body,strpos(body,edit[1])+length(edit[1])),edit[1])<>0 THEN
   RAISE EXCEPTION 'Unexpected common eraser definition';
  END IF;
  body:=replace(body,edit[1],edit[2]);
 END LOOP;
 EXECUTE format('CREATE FUNCTION %I.account_deletion_execute_core(actor text, session_token text, credential_hash text, nonce_hash text, exception_intent text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,%I,pg_temp AS %L',schema_name,schema_name,body);

 -- Change the existing routine in place, preserving identity, owner and ACL.
 SELECT pg_get_functiondef(oid),prosrc INTO STRICT definition,body FROM pg_proc
   WHERE oid='account_deletion_execute(text,text,text,text)'::regprocedure;
 EXECUTE replace(definition,body,$body$
BEGIN
 RETURN account_deletion_execute_core(actor,session_token,credential_hash,nonce_hash,NULL);
END $body$);

 FOREACH edit SLICE 1 IN ARRAY ARRAY[
  ARRAY['account_deletion_open_request(text,text,text,text)',
        'WHERE account_deletion_request.user_id=actor RETURNING',
        'WHERE account_deletion_request.user_id=actor AND account_deletion_request.exception_authority_sha256 IS NULL RETURNING'],
  ARRAY['account_deletion_arm_scope(uuid)',
        $old$ snapshot:=account_deletion_scope(subject);$old$,
        $new$ snapshot:=account_deletion_scope(subject);
 IF EXISTS(SELECT FROM account_deletion_request WHERE id=case_id AND exception_authority_sha256 IS NOT NULL
    AND exception_email_sha256 IS DISTINCT FROM snapshot->>'emailSha256') THEN
   RAISE EXCEPTION 'Exceptional identity evidence no longer matches the account' USING ERRCODE='P0028';
 END IF;
 snapshot:=snapshot||coalesce((SELECT jsonb_build_object('exceptionAuthoritySha256',exception_authority_sha256)
   FROM account_deletion_request WHERE id=case_id AND exception_authority_sha256 IS NOT NULL),'{}');$new$],
  ARRAY['account_deletion_evidence_control(text,text,text,text,jsonb)',
        $old$ IF action='identify' THEN$old$,
        $new$ IF action='approve-exception' THEN
  IF credential_hash IS NULL OR credential_hash='' THEN
   RAISE EXCEPTION 'Fresh reviewer credential proof required' USING ERRCODE='42501';
  END IF;
  RETURN account_deletion_review_exception(actor,payload);
 ELSIF action='identify' THEN$new$]
 ] LOOP
   definition:=pg_get_functiondef(format('%I.%s',schema_name,edit[1])::regprocedure);
   IF strpos(definition,edit[2])=0 OR strpos(substr(definition,strpos(definition,edit[2])+length(edit[2])),edit[2])<>0 THEN
     RAISE EXCEPTION 'Unexpected authorization definition %',edit[1];
   END IF;
   EXECUTE replace(definition,edit[2],edit[3]);
 END LOOP;
END $migration$;

CREATE FUNCTION account_deletion_execute_exception(case_id uuid, subject text, intent text) RETURNS jsonb
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE capability text; receipt account_deletion_receipt_store%ROWTYPE;
BEGIN
 PERFORM account_deletion_policy_ready();
 IF case_id IS NULL OR subject IS NULL OR (intent ~ '^[a-f0-9]{64}$') IS NOT TRUE THEN
   RAISE EXCEPTION 'Exact exception target required' USING ERRCODE='42501';
 END IF;
 SELECT nonce INTO capability FROM account_deletion_request
   WHERE id=case_id AND user_id=subject AND exception_authority_sha256 IS NOT NULL AND arm_intent_sha256=intent;
 IF FOUND THEN RETURN account_deletion_execute_core(subject,NULL,NULL,capability,intent); END IF;
 SELECT * INTO receipt FROM account_deletion_receipt_store WHERE id=case_id;
 IF FOUND AND receipt.exceptional AND receipt.arm_intent_sha256=intent
   AND receipt.actor_tag=encode(sha256(convert_to(subject||':'||receipt.nonce,'UTF8')),'hex')
   AND NOT EXISTS (SELECT FROM "user" WHERE id=subject)
   AND NOT EXISTS (SELECT FROM "session" WHERE "userId"=subject)
   AND NOT EXISTS (SELECT FROM account WHERE "userId"=subject) THEN
   RETURN account_deletion_receipt(receipt.nonce);
 END IF;
 RAISE EXCEPTION 'Exception outcome needs reconciliation' USING ERRCODE='P0027';
END $$;

DO $configuration$
DECLARE schema_name text := current_schema(); signature text;
BEGIN
 FOREACH signature IN ARRAY ARRAY['account_deletion_open_exception(text,text,text,text,timestamptz)',
   'account_deletion_review_exception(text,jsonb)', 'account_deletion_verify_exception(account_deletion_request,text)',
   'account_deletion_execute_core(text,text,text,text,text)', 'account_deletion_execute_exception(uuid,text,text)'] LOOP
   EXECUTE format('ALTER FUNCTION %I.%s SET search_path=pg_catalog,%I,pg_temp',schema_name,signature,schema_name);
   EXECUTE format('REVOKE ALL ON FUNCTION %I.%s FROM PUBLIC',schema_name,signature);
   IF EXISTS (SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
      WHERE p.oid=to_regprocedure(format('%I.%s',schema_name,signature)) AND a.grantee<>p.proowner) THEN
     RAISE EXCEPTION 'Unexpected private exception routine ACL';
   END IF;
 END LOOP;
END $configuration$;
COMMIT;
