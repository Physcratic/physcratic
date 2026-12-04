BEGIN;

-- Legacy cases keep their original authorization and can still be reconciled.
ALTER TABLE public.account_deletion_request
 ADD COLUMN automated_custody boolean NOT NULL DEFAULT false,
 ADD COLUMN automatic_epoch uuid,
 ADD COLUMN automatic_generation uuid,
 ADD COLUMN automatic_exception_authority jsonb,
 ADD COLUMN automatic_exception_reviewer text,
 ADD COLUMN automatic_exception_appointment timestamptz,
 ADD CHECK (automated_custody=(automatic_epoch IS NOT NULL AND automatic_generation IS NOT NULL)),
 ADD CHECK (
   (automatic_exception_authority IS NULL AND automatic_exception_reviewer IS NULL AND automatic_exception_appointment IS NULL)
   OR (automated_custody AND exception_authority_sha256 IS NOT NULL AND automatic_exception_authority IS NOT NULL
       AND automatic_exception_reviewer IS NOT NULL AND automatic_exception_appointment IS NOT NULL
       AND automatic_exception_reviewer<>user_id)
 );

ALTER TABLE public.account_deletion_receipt_store
 ADD COLUMN automatic_exception_authority_sha256 text UNIQUE,
 ADD COLUMN automatic_exception_reviewer_tag text,
 ADD CHECK (
   (automatic_exception_authority_sha256 IS NULL AND automatic_exception_reviewer_tag IS NULL)
   OR (exceptional AND (automatic_exception_authority_sha256 ~ '^[a-f0-9]{64}$') IS TRUE
      AND (automatic_exception_reviewer_tag ~ '^[a-f0-9]{64}$') IS TRUE)
 );

CREATE FUNCTION public.account_deletion_verify_automatic_exception(pending public.account_deletion_request, intent text)
RETURNS boolean LANGUAGE sql SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT pending.automated_custody AND pending.automatic_exception_authority IS NOT NULL
   AND pending.arm_intent_sha256=intent AND pending.exception_authority_sha256 IS NOT NULL
   AND pending.exception_reviewed_intent=intent
   AND pending.automatic_exception_reviewer<>pending.user_id
   AND EXISTS (
     SELECT FROM community_staff s WHERE s.user_id=pending.automatic_exception_reviewer
       AND s.role='admin' AND s.updated_at=pending.automatic_exception_appointment
     FOR SHARE NOWAIT
   )
$$;

-- Return replacement fields only for exact, unconflicted associations. Existing
-- reviewed evidence and explicit case links always take precedence.
CREATE FUNCTION public.account_deletion_standing_evidence(actor text, relation_name text,
 record_key jsonb, source_row jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE related_comment text; own_comment boolean; target text; contact text; labels jsonb; actor_name text;
BEGIN
 IF EXISTS (SELECT FROM account_deletion_case_link l WHERE l.subject_id=actor
       AND l.source_relation=relation_name AND l.source_key=record_key)
    OR EXISTS (SELECT FROM account_deletion_evidence e WHERE e.subject_id=actor
       AND e.source_relation=relation_name AND e.source_key=record_key) THEN RETURN NULL; END IF;
 target := source_row->>'target';
 related_comment := CASE relation_name
   WHEN 'community_comment' THEN source_row->>'id'
   WHEN 'community_thread_lock' THEN source_row->>'root_id'
   WHEN 'community_report' THEN CASE WHEN source_row->>'subject_key' LIKE 'comment:%' THEN substring(source_row->>'subject_key' FROM 9) END
   WHEN 'community_moderation_audit' THEN coalesce(source_row->'data'->>'commentId',
       CASE WHEN target LIKE 'comment:%' THEN substring(target FROM 9) END)
   ELSE source_row->>'comment_id' END;
 SELECT EXISTS(SELECT FROM community_comment c WHERE c.id::text=related_comment AND c.user_id=actor) INTO own_comment;
 IF own_comment AND (
   EXISTS(SELECT FROM community_comment_review r WHERE r.comment_id::text=related_comment AND (r.restricted OR r.state<>'visible'))
   OR EXISTS(SELECT FROM community_report r WHERE r.subject_key='comment:'||related_comment AND r.state IN ('open','triaged'))
   OR EXISTS(SELECT FROM community_moderation_appeal a WHERE a.comment_id::text=related_comment AND a.state='open')
 ) THEN RETURN NULL; END IF;

 CASE relation_name
 WHEN 'community_comment', 'community_comment_evidence' THEN
   IF own_comment THEN RETURN '{}'; END IF;
 WHEN 'community_comment_review' THEN
   IF (own_comment OR source_row->>'reviewer_id'=actor) AND NOT (source_row->>'restricted')::boolean
      AND source_row->>'state'='visible' THEN RETURN '{"reason":""}'; END IF;
 WHEN 'community_thread_lock' THEN
   IF own_comment OR source_row->>'actor_id'=actor THEN RETURN '{"reason":"Identity removed"}'; END IF;
 WHEN 'community_report' THEN
   IF source_row->>'state' IN ('actioned','dismissed') AND
      (source_row->>'reporter_id'=actor OR source_row->>'subject_key'='profile:'||actor OR own_comment) THEN
     RETURN '{"details":"","resolution":""}';
   END IF;
 WHEN 'community_moderation_appeal' THEN
   IF source_row->>'state' IN ('accepted','rejected') AND (source_row->>'user_id'=actor OR own_comment) THEN
     RETURN '{"reason":"Identity removed","resolution":""}';
   END IF;
 WHEN 'community_moderation_audit' THEN
   IF source_row->>'actor_id'=actor OR target='restriction-user:'||actor OR own_comment THEN
     -- An independently owned event about this exact account keeps its action,
     -- time and version. Do not interpret a fuzzy text match as authority.
     RETURN '{"reason":"","data":{}}';
   END IF;
 WHEN 'community_staff_audit' THEN
   IF source_row->>'user_id'=actor THEN
     RETURN jsonb_build_object('reason','', 'operator', CASE
       WHEN source_row->>'operator'<>actor AND EXISTS (SELECT FROM pg_roles WHERE rolname=source_row->>'operator')
       THEN source_row->>'operator' ELSE 'identity-removed' END);
   END IF;
 WHEN 'community_medal_claim' THEN
   IF source_row->>'user_id'=actor OR source_row->>'reviewer_id'=actor THEN RETURN '{"reason":""}'; END IF;
 WHEN 'community_medal_audit' THEN
   IF source_row->>'actor_id'=actor OR EXISTS (
      SELECT FROM community_medal_claim c WHERE c.id::text=source_row->>'claim_id' AND c.user_id=actor
   ) THEN RETURN '{"reason":""}'; END IF;
 WHEN 'contest' THEN
   IF source_row->>'creatorUserId' IS DISTINCT FROM actor THEN RETURN NULL; END IF;
   SELECT lower(email),name INTO STRICT contact,actor_name FROM "user" WHERE id=actor;
   labels:=source_row->'creators';
   IF jsonb_typeof(labels) IS DISTINCT FROM 'array' OR EXISTS (
     SELECT FROM jsonb_array_elements(labels) AS item(value)
     WHERE jsonb_typeof(value)<>'string' OR NOT (
       value#>>'{}'=actor OR lower(value#>>'{}')=contact OR
       (value#>>'{}'='Physcratic' AND lower(actor_name)<>'physcratic') OR
       EXISTS(SELECT FROM "user" u WHERE u.id<>actor AND (u.id=value#>>'{}' OR lower(u.email)=lower(value#>>'{}')))
     )
   ) THEN RETURN NULL; END IF;
   RETURN jsonb_build_object('creators',(SELECT coalesce(jsonb_agg(value ORDER BY ordinal),'[]')
     FROM jsonb_array_elements_text(labels) WITH ORDINALITY AS item(value,ordinal)
     WHERE value<>actor AND lower(value)<>contact));
 WHEN 'coaching_inquiry' THEN
   contact:=lower(trim(source_row->>'contact'));
   IF EXISTS (SELECT FROM "user" WHERE id=actor AND "emailVerified" AND lower(email)=contact)
     AND NOT EXISTS (SELECT FROM "user" WHERE id<>actor AND lower(email)=contact) THEN RETURN '{}'; END IF;
 ELSE NULL;
 END CASE;
 RETURN NULL;
END $$;

CREATE FUNCTION public.account_deletion_automatic_inventory(subject text, automated boolean)
RETURNS TABLE(relation_name text,record_key jsonb,record_data jsonb,digest text)
LANGUAGE sql SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT * FROM account_deletion_inventory(subject)
 UNION
 SELECT 'community_moderation_audit',jsonb_build_object('id',a.id),to_jsonb(a),
    encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex')
 FROM community_moderation_audit a JOIN community_comment c
  ON a.target='comment:'||c.id OR a.data->>'commentId'=c.id::text
 WHERE automated AND c.user_id=subject
$$;

CREATE FUNCTION public.account_deletion_standing_digest(subject text) RETURNS text
LANGUAGE sql SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(
   (SELECT coalesce(jsonb_agg(jsonb_build_array(i.relation_name,i.record_key,i.digest,
       account_deletion_standing_evidence(subject,i.relation_name,i.record_key,i.record_data))
       ORDER BY i.relation_name,i.record_key),'[]') FROM account_deletion_automatic_inventory(subject,true) i),
   (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM account_deletion_evidence e WHERE e.subject_id=subject),
   (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.source_relation,l.source_key) FROM account_deletion_case_link l WHERE l.subject_id=subject)
 )::text,'UTF8')),'hex')
$$;

DO $scope$
DECLARE
 previous oid := 'public.account_deletion_arm_scope(uuid)'::regprocedure;
 definition text;
 gate constant text := 'snapshot:=account_deletion_scope(subject);';
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT definition FROM pg_proc
   WHERE oid=previous AND proowner=current_user::regrole AND NOT prosecdef;
 IF strpos(definition,gate)=0 OR strpos(substr(definition,strpos(definition,gate)+length(gate)),gate)<>0 THEN
   RAISE EXCEPTION 'Unexpected 0029 scope routine';
 END IF;
 EXECUTE replace(definition,gate,gate||$body$
 IF EXISTS (SELECT FROM account_deletion_request r WHERE r.id=case_id AND r.automated_custody) THEN
   LOCK TABLE community_comment, community_comment_evidence, community_comment_review,
       community_thread_lock, community_report, community_moderation_appeal, community_moderation_audit,
       community_staff_audit, community_medal_audit, contest, coaching_inquiry IN SHARE ROW EXCLUSIVE MODE NOWAIT;
   snapshot:=snapshot||jsonb_build_object('standingPolicy','standing-v1','automaticGeneration',
     (SELECT automatic_generation FROM account_deletion_request WHERE id=case_id),
     'standingEvidenceSha256',account_deletion_standing_digest(subject),
     'accountEmailVerified',(SELECT "emailVerified" FROM "user" WHERE id=subject));
 END IF;
$body$);
END $scope$;
ALTER FUNCTION public.account_deletion_arm_scope(uuid) SET timezone='UTC';

DO $migration$
DECLARE
  previous oid := 'public.account_deletion_execute_core(text,text,text,text,text)'::regprocedure;
  definition text;
  gate constant text := 'AND r.armed_until>clock_timestamp()';
  reviewers constant text := 'NOT account_deletion_verify_exception(approved_request,exception_intent)';
  receipt_fields constant text := 'expires_at,arm_intent_sha256,exceptional) VALUES(approved_request.id,nonce_hash,receipt_tag,clock_timestamp()+policy.receipt_lifetime,approved_request.arm_intent_sha256,exception_intent IS NOT NULL)';
  evidence_required constant text := 'IF NOT FOUND THEN RAISE EXCEPTION ''Mixed evidence requires adjudication'' USING ERRCODE=''P0002''; END IF;';
  evidence_current constant text := 'IF NOT FOUND OR evidence.review_at<=clock_timestamp() OR evidence.expires_at<=clock_timestamp() THEN RAISE EXCEPTION ''Evidence review changed''';
  declarations constant text := 'retained_plans uuid[]:=''{}'';';
  inventory constant text := 'FROM account_deletion_inventory(actor) LOOP';
  replacement constant text := 'changes:=coalesce(evidence.replacement,''{}'');';
  medal_reviewer constant text := $old$changes:=changes||jsonb_build_object('reviewer_id',principal,'reason',coalesce(changes->>'reason',''));$old$;
  medal_actor constant text := $old$changes:=changes||jsonb_build_object('actor_id',principal,'reason',coalesce(changes->>'reason',''));$old$;
  coaching constant text := 'IF evidence.purpose<>''erase'' AND evidence.retained=''{}'' THEN';
  anchor text;
BEGIN
  SELECT prosrc INTO STRICT definition FROM pg_proc
   WHERE oid=previous AND proowner=current_user::regrole AND NOT prosecdef
     AND proconfig=ARRAY['search_path=pg_catalog, public, pg_temp']
     AND proacl IS NOT NULL
     AND NOT EXISTS (SELECT FROM aclexplode(proacl) p WHERE p.grantee<>proowner);
  FOREACH anchor IN ARRAY ARRAY[gate,reviewers,receipt_fields,evidence_required,evidence_current,declarations,replacement,coaching,medal_reviewer,medal_actor] LOOP
   IF strpos(definition,anchor)=0 OR strpos(substr(definition,strpos(definition,anchor)+length(anchor)),anchor)<>0 THEN
     RAISE EXCEPTION 'Unexpected 0029 common erasure routine';
   END IF;
  END LOOP;
  IF length(definition)-length(replace(definition,inventory,''))<>2*length(inventory) THEN
   RAISE EXCEPTION 'Unexpected 0029 mixed evidence inventory';
  END IF;
  definition := replace(definition,inventory,'FROM account_deletion_automatic_inventory(actor,expected_automation) LOOP');
  definition := replace(definition,gate,gate||' AND r.automated_custody=expected_automation');
  definition := replace(definition,reviewers,'(CASE WHEN expected_automation
    THEN account_deletion_verify_automatic_exception(approved_request,exception_intent)
    ELSE account_deletion_verify_exception(approved_request,exception_intent) END) IS NOT TRUE');
  definition := replace(definition,receipt_fields,$body$expires_at,arm_intent_sha256,exceptional,
    automatic_exception_authority_sha256,automatic_exception_reviewer_tag)
   VALUES(approved_request.id,nonce_hash,receipt_tag,clock_timestamp()+policy.receipt_lifetime,approved_request.arm_intent_sha256,exception_intent IS NOT NULL,
    CASE WHEN expected_automation AND exception_intent IS NOT NULL THEN approved_request.exception_authority_sha256 END,
    CASE WHEN expected_automation AND exception_intent IS NOT NULL THEN
      encode(sha256(convert_to(approved_request.automatic_exception_reviewer||':'||nonce_hash,'UTF8')),'hex') END)$body$);
  definition := replace(definition,declarations,declarations||' standing jsonb:=''{}''; standing_key text; standing_changes jsonb;');
  definition := replace(definition,evidence_required,$body$
 IF NOT FOUND THEN
  standing_key:=jsonb_build_array(rec.relation_name,rec.record_key,rec.digest)::text;
  standing_changes:=NULL;
  IF expected_automation THEN
   standing_changes:=account_deletion_standing_evidence(actor,rec.relation_name,rec.record_key,rec.record_data);
  END IF;
  IF standing_changes IS NULL THEN RAISE EXCEPTION 'Mixed evidence requires adjudication' USING ERRCODE='P0002'; END IF;
  standing:=standing||jsonb_build_object(standing_key,standing_changes);
 END IF;
$body$);
  definition := replace(definition,evidence_current,$body$
 IF (NOT FOUND AND NOT standing ? jsonb_build_array(rec.relation_name,rec.record_key,rec.digest)::text)
   OR (FOUND AND (evidence.review_at<=clock_timestamp() OR evidence.expires_at<=clock_timestamp()))
 THEN RAISE EXCEPTION 'Evidence review changed'$body$);
  definition := replace(definition,replacement,$body$
  changes:=CASE WHEN evidence.id IS NULL THEN standing->(jsonb_build_array(rec.relation_name,rec.record_key,rec.digest)::text)
    ELSE coalesce(evidence.replacement,'{}') END;$body$);
  definition := replace(definition,coaching,'IF evidence.id IS NOT NULL AND evidence.purpose<>''erase'' AND evidence.retained=''{}'' THEN');
  definition := replace(definition,medal_reviewer,
   'IF NOT expected_automation OR rec.record_data->>''reviewer_id''=actor THEN '||medal_reviewer||' END IF;');
  definition := replace(definition,medal_actor,
   'IF NOT expected_automation OR rec.record_data->>''actor_id''=actor THEN '||medal_actor||' END IF;');
  EXECUTE format(
    'CREATE FUNCTION public.account_deletion_execute_core(actor text, session_token text, credential_hash text, nonce_hash text, exception_intent text, expected_automation boolean)
     RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS %L',definition);
END $migration$;

REVOKE ALL ON FUNCTION public.account_deletion_execute_core(text,text,text,text,text,boolean) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.account_deletion_execute_core(actor text, session_token text,
 credential_hash text, nonce_hash text, exception_intent text)
RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT account_deletion_execute_core(actor,session_token,credential_hash,nonce_hash,exception_intent,false)
$$;

-- The eraser prepares only for the authenticated account. The nonce hash is
-- already bound to the browser capability and is never sent back to a browser.
CREATE FUNCTION public.account_deletion_prepare_automatic(actor text, session_token text,
 credential_hash text, nonce_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE pending account_deletion_request%ROWTYPE; epoch uuid; retention interval;
BEGIN
 PERFORM account_deletion_policy_ready();
 IF (nonce_hash ~ '^[a-f0-9]{64}$') IS NOT TRUE OR coalesce(credential_hash,'')='' THEN
   RAISE EXCEPTION 'Fresh proof and receipt capability required' USING ERRCODE='42501';
 END IF;
 PERFORM account_deletion_auth(actor,session_token,credential_hash);
 SELECT permit_epoch,receipt_lifetime INTO STRICT epoch,retention FROM account_deletion_policy FOR SHARE;
 IF EXISTS (SELECT FROM account_deletion_receipt_store WHERE nonce=nonce_hash) THEN
   RAISE EXCEPTION 'Reconcile the original receipt' USING ERRCODE='P0028';
 END IF;
 INSERT INTO account_deletion_request (user_id,nonce,expires_at,automated_custody,automatic_epoch,automatic_generation)
 VALUES(actor,nonce_hash,clock_timestamp()+interval '1 hour',true,epoch,gen_random_uuid())
 ON CONFLICT (nonce) DO NOTHING;
 SELECT * INTO STRICT pending FROM account_deletion_request r WHERE r.nonce=nonce_hash FOR UPDATE;
 IF pending.user_id<>actor OR NOT pending.automated_custody OR pending.exception_authority_sha256 IS NOT NULL
    OR pending.automatic_epoch<>epoch OR pending.expires_at+retention<=clock_timestamp() THEN
   RAISE EXCEPTION 'Automatic request is unavailable' USING ERRCODE='P0028';
 END IF;
 IF pending.expires_at<=clock_timestamp() THEN
   IF pending.arm_intent_sha256 IS NOT NULL THEN
     PERFORM account_deletion_disarm(pending.id,pending.arm_intent_sha256);
   END IF;
   UPDATE account_deletion_request SET expires_at=clock_timestamp()+interval '1 hour',automatic_generation=gen_random_uuid()
    WHERE id=pending.id;
 END IF;
 RETURN pending.id;
END $$;

-- Only the independently credentialed custodian receives the private scope.
-- No service role gets a listing or access to a different kind of case.
CREATE FUNCTION public.account_deletion_automatic_custody_scope(case_id uuid, nonce_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE snapshot jsonb; request account_deletion_request%ROWTYPE; address text; verified boolean;
BEGIN
 IF (nonce_hash ~ '^[a-f0-9]{64}$') IS NOT TRUE OR NOT EXISTS (
   SELECT FROM account_deletion_request r WHERE r.id=case_id AND r.nonce=nonce_hash AND r.automated_custody
 ) THEN RAISE EXCEPTION 'Automatic custody request is unavailable' USING ERRCODE='42501'; END IF;
 snapshot := account_deletion_arm_scope(case_id);
 SELECT r.* INTO STRICT request FROM account_deletion_request r
  WHERE r.id=case_id AND r.nonce=nonce_hash AND r.automated_custody;
 IF request.automatic_epoch::text IS DISTINCT FROM snapshot->'scope'->>'permitEpoch' THEN
   RAISE EXCEPTION 'Automatic request belongs to an older permit epoch' USING ERRCODE='P0028';
 END IF;
 SELECT email,"emailVerified" INTO STRICT address,verified FROM "user" WHERE id=request.user_id;
 IF verified IS NOT TRUE AND request.automatic_exception_authority IS NULL THEN
   RAISE EXCEPTION 'Verified ordinary account required' USING ERRCODE='42501';
 END IF;
 RETURN snapshot || jsonb_build_object('caseId',case_id,'expiresUtc',request.expires_at,
   'tallyContact',address,'accountEmailVerified',verified,'existingDigest',request.arm_intent_sha256,
   'existingScope',request.armed_scope_sha256)
   || CASE WHEN request.automatic_exception_authority IS NULL THEN '{}'::jsonb
      ELSE jsonb_build_object('exceptionAuthority',request.automatic_exception_authority,
        'reviewer',request.automatic_exception_reviewer,'reviewerAppointment',request.automatic_exception_appointment) END;
END $$;

-- This capability is granted only to the custody writer, outside the erasure
-- deployment. The database checks scope and expiry again after provider I/O.
CREATE FUNCTION public.account_deletion_attest_automatic(case_id uuid, nonce_hash text,
 expected_scope text, intent_sha256 text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE snapshot jsonb; reviewed account_deletion_request%ROWTYPE;
BEGIN
 snapshot := account_deletion_automatic_custody_scope(case_id,nonce_hash);
 IF snapshot->>'scopeSha256' IS DISTINCT FROM expected_scope THEN
   RAISE EXCEPTION 'Custody scope changed' USING ERRCODE='P0028';
 END IF;
 IF snapshot->>'existingDigest' IS NOT NULL AND snapshot->>'existingScope' IS DISTINCT FROM expected_scope THEN
   -- The live request and subject are locked and the old record remains in custody.
   PERFORM account_deletion_disarm(case_id,snapshot->>'existingDigest');
 END IF;
 PERFORM account_deletion_arm(case_id,snapshot->>'subject',expected_scope,intent_sha256,(snapshot->>'expiresUtc')::timestamptz);
 SELECT r.* INTO STRICT reviewed FROM account_deletion_request r WHERE r.id=case_id;
 IF reviewed.exception_authority_sha256 IS NOT NULL THEN
   UPDATE account_deletion_request SET exception_reviewed_intent=intent_sha256,
      exception_reviewers=ARRAY[reviewed.automatic_exception_reviewer],
      exception_reviewer_generations=ARRAY[reviewed.automatic_exception_appointment]
   WHERE id=case_id AND automatic_exception_authority IS NOT NULL;
   SELECT r.* INTO STRICT reviewed FROM account_deletion_request r WHERE r.id=case_id;
   IF account_deletion_verify_automatic_exception(reviewed,intent_sha256) IS NOT TRUE THEN
     RAISE EXCEPTION 'Current exceptional reviewer required' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN case_id;
END $$;

CREATE FUNCTION public.account_deletion_execute_automatic(actor text, session_token text,
 credential_hash text, nonce_hash text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT account_deletion_execute_core(actor,session_token,credential_hash,nonce_hash,NULL,true)
$$;

CREATE FUNCTION public.account_deletion_prepare_automatic_exception(actor text, session_token text,
 credential_hash text, authority jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE target text; field text; authority_digest text; appointment timestamptz;
 pending account_deletion_request%ROWTYPE; settled account_deletion_receipt_store%ROWTYPE; selected_id uuid; epoch uuid;
BEGIN
 IF coalesce(credential_hash,'')='' THEN RAISE EXCEPTION 'Fresh administrator proof required' USING ERRCODE='42501'; END IF;
 PERFORM account_deletion_auth(actor,session_token,credential_hash,true);
 target := authority->>'subject';
 IF (target ~ '^[A-Za-z0-9_-]{1,128}$') IS NOT TRUE OR target=actor
   OR jsonb_typeof(authority) IS DISTINCT FROM 'object'
   OR authority - ARRAY['subject','subjectFingerprint','emailSha256','verifiedAtUtc','identityRef','intentRef','ordinaryRecoveryRef'] <> '{}' THEN
   RAISE EXCEPTION 'Exact exceptional authority required' USING ERRCODE='42501';
 END IF;
 FOREACH field IN ARRAY ARRAY['identityRef','intentRef','ordinaryRecoveryRef'] LOOP
   IF jsonb_typeof(authority->field) IS DISTINCT FROM 'string'
     OR (length(trim(authority->>field)) BETWEEN 1 AND 256) IS NOT TRUE THEN
     RAISE EXCEPTION 'Documented exceptional authority required' USING ERRCODE='42501';
   END IF;
 END LOOP;
 authority_digest := encode(sha256(convert_to(jsonb_build_array('automatic-exception-v1',authority)::text,'UTF8')),'hex');
 SELECT r.* INTO settled FROM account_deletion_receipt_store r WHERE r.automatic_exception_authority_sha256=authority_digest;
 IF FOUND THEN
   IF settled.expires_at<=clock_timestamp() OR settled.automatic_exception_reviewer_tag IS DISTINCT FROM
     encode(sha256(convert_to(actor||':'||settled.nonce,'UTF8')),'hex')
     OR settled.actor_tag IS DISTINCT FROM encode(sha256(convert_to(target||':'||settled.nonce,'UTF8')),'hex')
     OR EXISTS(SELECT FROM "user" WHERE id=target)
     OR EXISTS(SELECT FROM account WHERE "userId"=target)
     OR EXISTS(SELECT FROM "session" WHERE "userId"=target) THEN
     RAISE EXCEPTION 'Exceptional outcome requires reconciliation' USING ERRCODE='42501';
   END IF;
   RETURN jsonb_build_object('settledReceipt',account_deletion_receipt(settled.nonce));
 END IF;
 -- Use the same lock order as the installed exception opener, and refuse to
 -- convert an already recorded manual authorization.
 PERFORM 1 FROM "user" WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Exceptional identity unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('erasure-exception:'||authority_digest,0));
 SELECT r.* INTO pending FROM account_deletion_request r WHERE r.exception_authority_sha256=authority_digest;
 SELECT permit_epoch INTO STRICT epoch FROM account_deletion_policy FOR SHARE;
 SELECT updated_at INTO STRICT appointment FROM community_staff WHERE user_id=actor AND role='admin';
 IF pending.id IS NOT NULL AND (NOT pending.automated_custody OR pending.automatic_exception_reviewer IS DISTINCT FROM actor
   OR pending.automatic_exception_appointment IS DISTINCT FROM appointment OR pending.automatic_epoch IS DISTINCT FROM epoch) THEN
   RAISE EXCEPTION 'Exceptional approval cannot be reassigned' USING ERRCODE='42501';
 END IF;
 selected_id := account_deletion_open_exception(target,authority->>'subjectFingerprint',authority->>'emailSha256',
   authority_digest,(authority->>'verifiedAtUtc')::timestamptz);
 IF pending.id IS NULL THEN
   UPDATE account_deletion_request SET automated_custody=true,automatic_epoch=epoch,automatic_generation=gen_random_uuid(),automatic_exception_authority=authority,
     automatic_exception_reviewer=actor,automatic_exception_appointment=appointment
   WHERE id=selected_id RETURNING * INTO STRICT pending;
   INSERT INTO account_deletion_access(operator_tag,purpose,action,expires_at)
   SELECT actor,'Documented exceptional account deletion','approve-exception',clock_timestamp()+access_lifetime
   FROM account_deletion_policy;
 END IF;
 RETURN jsonb_build_object('caseId',selected_id,'nonceHash',pending.nonce);
END $$;

CREATE FUNCTION public.account_deletion_execute_automatic_exception(actor text, session_token text,
 credential_hash text, case_id uuid, nonce_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE pending account_deletion_request%ROWTYPE;
BEGIN
 IF coalesce(credential_hash,'')='' THEN RAISE EXCEPTION 'Fresh administrator proof required' USING ERRCODE='42501'; END IF;
 PERFORM account_deletion_auth(actor,session_token,credential_hash,true);
 SELECT r.* INTO pending FROM account_deletion_request r WHERE r.id=case_id AND r.nonce=nonce_hash
  AND r.automated_custody AND r.exception_authority_sha256 IS NOT NULL AND r.automatic_exception_reviewer=actor;
 IF NOT FOUND OR pending.arm_intent_sha256 IS NULL THEN
   RAISE EXCEPTION 'Reconcile exceptional custody or receipt' USING ERRCODE='P0028';
 END IF;
 RETURN account_deletion_execute_core(pending.user_id,NULL,NULL,nonce_hash,pending.arm_intent_sha256,true);
END $$;

DO $legacy$
DECLARE definition text; anchor constant text :=
 'AND account_deletion_request.exception_authority_sha256 IS NULL RETURNING';
BEGIN
 SELECT pg_get_functiondef('public.account_deletion_open_request(text,text,text,text)'::regprocedure) INTO STRICT definition;
 IF strpos(definition,anchor)=0 OR strpos(substr(definition,strpos(definition,anchor)+length(anchor)),anchor)<>0
 THEN RAISE EXCEPTION 'Unexpected manual request routine'; END IF;
 EXECUTE replace(definition,anchor,'AND account_deletion_request.exception_authority_sha256 IS NULL AND NOT account_deletion_request.automated_custody RETURNING');
END $legacy$;

DO $cleanup$
DECLARE
 previous oid := 'public.account_deletion_cleanup(text,text,text,text,jsonb)'::regprocedure;
 definition text; anchor text;
 proof constant text := 'PERFORM account_deletion_auth(actor,session_token,credential_hash,true);';
 request_expiry constant text := 'DELETE FROM account_deletion_request WHERE expires_at<=clock_timestamp();';
 expiry_start constant text := 'DELETE FROM account_deletion_evidence WHERE expires_at<=clock_timestamp();';
 take_job constant text := 'SELECT o.* INTO job FROM account_deletion_outbox o';
BEGIN
 SELECT prosrc INTO STRICT definition FROM pg_proc WHERE oid=previous AND proowner=current_user::regrole
   AND prosecdef AND proconfig=ARRAY['search_path=pg_catalog, public, pg_temp'];
 FOREACH anchor IN ARRAY ARRAY[proof,expiry_start,take_job,request_expiry,'Upload outcome is unconfirmed'] LOOP
   IF strpos(definition,anchor)=0 OR strpos(substr(definition,strpos(definition,anchor)+length(anchor)),anchor)<>0 THEN
     RAISE EXCEPTION 'Unexpected leased cleanup definition';
   END IF;
 END LOOP;
 definition := replace(replace(replace(definition,proof,''),expiry_start,'IF dispose_expiry THEN '||expiry_start),
   take_job,'END IF; '||take_job);
 definition := replace(definition,request_expiry,$body$
 DELETE FROM account_deletion_request WHERE expires_at<=clock_timestamp()
  AND (NOT automated_custody OR exception_authority_sha256 IS NOT NULL
    OR expires_at+(SELECT receipt_lifetime FROM account_deletion_policy)<=clock_timestamp());$body$);
 EXECUTE format('CREATE FUNCTION public.account_deletion_cleanup_core(actor text,action text,payload jsonb,dispose_expiry boolean)
   RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS %L',definition);
END $cleanup$;

CREATE OR REPLACE FUNCTION public.account_deletion_cleanup(actor text,session_token text,
 credential_hash text,action text,payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 PERFORM account_deletion_policy_ready();
 PERFORM account_deletion_auth(actor,session_token,credential_hash,true);
 RETURN account_deletion_cleanup_core(actor,action,payload,true);
END $$;

CREATE FUNCTION public.account_deletion_cleanup_files(action text,payload jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT account_deletion_cleanup_core('scheduled-file-cleanup',action,payload,false)
$$;

-- Service grants belong to the separately reviewed deployment delta.
REVOKE ALL ON FUNCTION
 public.account_deletion_prepare_automatic(text,text,text,text),
 public.account_deletion_execute_automatic(text,text,text,text),
 public.account_deletion_automatic_custody_scope(uuid,text),
 public.account_deletion_attest_automatic(uuid,text,text,text),
 public.account_deletion_verify_automatic_exception(public.account_deletion_request,text),
 public.account_deletion_prepare_automatic_exception(text,text,text,jsonb),
 public.account_deletion_execute_automatic_exception(text,text,text,uuid,text),
 public.account_deletion_cleanup_core(text,text,jsonb,boolean),
 public.account_deletion_cleanup_files(text,jsonb),
 public.account_deletion_standing_evidence(text,text,jsonb,jsonb),
 public.account_deletion_automatic_inventory(text,boolean),
 public.account_deletion_standing_digest(text)
 FROM PUBLIC;

DO $privileges$
BEGIN
 IF EXISTS (
   SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
   WHERE p.oid IN (
     'public.account_deletion_execute_core(text,text,text,text,text,boolean)'::regprocedure,
     'public.account_deletion_prepare_automatic(text,text,text,text)'::regprocedure,
     'public.account_deletion_execute_automatic(text,text,text,text)'::regprocedure,
     'public.account_deletion_automatic_custody_scope(uuid,text)'::regprocedure,
     'public.account_deletion_attest_automatic(uuid,text,text,text)'::regprocedure,
     'public.account_deletion_verify_automatic_exception(public.account_deletion_request,text)'::regprocedure,
     'public.account_deletion_prepare_automatic_exception(text,text,text,jsonb)'::regprocedure,
     'public.account_deletion_execute_automatic_exception(text,text,text,uuid,text)'::regprocedure,
     'public.account_deletion_cleanup_core(text,text,jsonb,boolean)'::regprocedure,
     'public.account_deletion_cleanup_files(text,jsonb)'::regprocedure,
     'public.account_deletion_standing_evidence(text,text,jsonb,jsonb)'::regprocedure,
     'public.account_deletion_automatic_inventory(text,boolean)'::regprocedure,
     'public.account_deletion_standing_digest(text)'::regprocedure
   ) AND a.grantee<>p.proowner
 ) THEN RAISE EXCEPTION 'Unexpected default automatic erasure privilege'; END IF;
END $privileges$;
COMMIT;
