BEGIN;

-- Legacy cases keep their original authorization and can still be reconciled.
ALTER TABLE public.account_deletion_request
 ADD COLUMN automated_custody boolean NOT NULL DEFAULT false,
 ADD COLUMN automatic_epoch uuid,
 ADD COLUMN automatic_exception_authority jsonb,
 ADD COLUMN automatic_exception_reviewer text,
 ADD COLUMN automatic_exception_appointment timestamptz,
 ADD CHECK (automated_custody=(automatic_epoch IS NOT NULL)),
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

-- The first standing dispositions cover directly owned comments and their
-- snapshots. Explicitly identified or active mixed evidence retains review.
CREATE FUNCTION public.account_deletion_standing_comment(actor text, relation_name text,
 record_key jsonb, source_row jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE selected_comment uuid;
BEGIN
 IF relation_name NOT IN ('community_comment','community_comment_evidence','community_comment_review','community_moderation_audit') THEN RETURN false; END IF;
 IF relation_name='community_comment_review' AND coalesce(source_row->>'reason','')<>'' THEN RETURN false; END IF;
 IF relation_name='community_moderation_audit' THEN
   -- Limit this rule to audit written by the comment capture and content
   -- policy routines. Independently authored moderation remains reviewable.
   IF source_row->>'actor_id' IS DISTINCT FROM actor
      OR (source_row->>'target' ~ '^comment:[a-f0-9-]{36}$') IS NOT TRUE
      OR ((source_row->>'action' IN ('content','soft-delete') AND source_row->>'reason'='Content snapshot')
        OR (source_row->>'action'='policy' AND source_row->>'reason'='Server content policy')) IS NOT TRUE
      OR jsonb_typeof(source_row->'data') IS DISTINCT FROM 'object'
      OR (source_row->'data') - ARRAY['contentVersion','state','codes','policy']<>'{}' THEN RETURN false; END IF;
   selected_comment := substring(source_row->>'target' FROM 9)::uuid;
 ELSE
   selected_comment := (CASE WHEN relation_name='community_comment' THEN source_row->>'id' ELSE source_row->>'comment_id' END)::uuid;
 END IF;
 RETURN EXISTS (SELECT FROM community_comment c WHERE c.id=selected_comment AND c.user_id=actor)
  AND NOT EXISTS (
    SELECT FROM community_comment_review r WHERE r.comment_id=selected_comment AND (r.restricted OR r.state<>'visible')
  )
  AND NOT EXISTS (SELECT FROM community_report r WHERE r.subject_key='comment:'||selected_comment AND r.state IN ('open','triaged'))
  AND NOT EXISTS (SELECT FROM community_moderation_appeal a WHERE a.comment_id=selected_comment AND a.state='open')
  AND NOT EXISTS (
    SELECT FROM account_deletion_case_link l
     WHERE l.subject_id=actor AND l.source_relation=relation_name AND l.source_key=record_key
  )
  AND NOT EXISTS (
    SELECT FROM account_deletion_evidence e
     WHERE e.subject_id=actor AND e.source_relation=relation_name AND e.source_key=record_key
  );
END $$;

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
   -- Lock the sources of built-in dispositions only when that policy applies.
   IF EXISTS (SELECT FROM community_comment c WHERE c.user_id=subject) THEN
     LOCK TABLE community_comment, community_comment_evidence, community_comment_review,
       community_report, community_moderation_appeal, community_moderation_audit IN SHARE ROW EXCLUSIVE MODE NOWAIT;
   END IF;
   snapshot:=snapshot||jsonb_build_object('standingPolicy','owned-comment-v1','standingEvidenceSha256',
     (SELECT encode(sha256(convert_to(coalesce(jsonb_agg(jsonb_build_array(i.relation_name,i.record_key,i.digest,
        account_deletion_standing_comment(subject,i.relation_name,i.record_key,i.record_data))
        ORDER BY i.relation_name,i.record_key),'[]')::text,'UTF8')),'hex')
      FROM account_deletion_inventory(subject) i));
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
  evidence_required constant text := 'IF NOT FOUND THEN RAISE EXCEPTION ''Mixed evidence requires adjudication''';
  evidence_current constant text := 'IF NOT FOUND OR evidence.review_at<=clock_timestamp() OR evidence.expires_at<=clock_timestamp() THEN RAISE EXCEPTION ''Evidence review changed''';
  declarations constant text := 'retained_plans uuid[]:=''{}'';';
  anchor text;
BEGIN
  SELECT prosrc INTO STRICT definition FROM pg_proc
   WHERE oid=previous AND proowner=current_user::regrole AND NOT prosecdef
     AND proconfig=ARRAY['search_path=pg_catalog, public, pg_temp']
     AND proacl IS NOT NULL
     AND NOT EXISTS (SELECT FROM aclexplode(proacl) p WHERE p.grantee<>proowner);
  FOREACH anchor IN ARRAY ARRAY[gate,reviewers,receipt_fields,evidence_required,evidence_current,declarations] LOOP
   IF strpos(definition,anchor)=0 OR strpos(substr(definition,strpos(definition,anchor)+length(anchor)),anchor)<>0 THEN
     RAISE EXCEPTION 'Unexpected 0029 common erasure routine';
   END IF;
  END LOOP;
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
  definition := replace(definition,declarations,declarations||' standing jsonb:=''[]'';');
  definition := replace(definition,evidence_required,$body$
 IF NOT FOUND AND expected_automation AND account_deletion_standing_comment(actor,rec.relation_name,rec.record_key,rec.record_data) THEN
  standing:=standing||jsonb_build_array(jsonb_build_array(rec.relation_name,rec.record_key,rec.digest));
 ELSIF NOT FOUND THEN RAISE EXCEPTION 'Mixed evidence requires adjudication'$body$);
  definition := replace(definition,evidence_current,$body$
 IF (NOT FOUND AND NOT standing @> jsonb_build_array(jsonb_build_array(rec.relation_name,rec.record_key,rec.digest)))
   OR (FOUND AND (evidence.review_at<=clock_timestamp() OR evidence.expires_at<=clock_timestamp()))
 THEN RAISE EXCEPTION 'Evidence review changed'$body$);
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
DECLARE case_id uuid; epoch uuid;
BEGIN
 PERFORM account_deletion_policy_ready();
 IF (nonce_hash ~ '^[a-f0-9]{64}$') IS NOT TRUE OR coalesce(credential_hash,'')='' THEN
   RAISE EXCEPTION 'Fresh proof and receipt capability required' USING ERRCODE='42501';
 END IF;
 PERFORM account_deletion_auth(actor,session_token,credential_hash);
 SELECT permit_epoch INTO STRICT epoch FROM account_deletion_policy FOR SHARE;
 IF EXISTS (SELECT FROM account_deletion_receipt_store WHERE nonce=nonce_hash) THEN
   RAISE EXCEPTION 'Reconcile the original receipt' USING ERRCODE='P0028';
 END IF;
 INSERT INTO account_deletion_request AS r (user_id,nonce,expires_at,automated_custody,automatic_epoch)
 VALUES(actor,nonce_hash,clock_timestamp()+interval '1 hour',true,epoch)
 ON CONFLICT (nonce) DO UPDATE SET nonce=excluded.nonce
   WHERE r.user_id=actor AND r.automated_custody AND r.exception_authority_sha256 IS NULL
     AND r.expires_at>clock_timestamp() AND r.automatic_epoch=epoch
 RETURNING r.id INTO case_id;
 IF case_id IS NULL THEN
   RAISE EXCEPTION 'Automatic request is unavailable' USING ERRCODE='P0028';
 END IF;
 RETURN case_id;
END $$;

-- Only the independently credentialed custodian receives the private scope.
-- No service role gets a listing or access to a different kind of case.
CREATE FUNCTION public.account_deletion_automatic_custody_scope(case_id uuid, nonce_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE snapshot jsonb; request account_deletion_request%ROWTYPE; address text;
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
 SELECT email INTO STRICT address FROM "user" WHERE id=request.user_id AND "emailVerified";
 RETURN snapshot || jsonb_build_object('caseId',case_id,'expiresUtc',request.expires_at,
   'verifiedTallyContact',address,'existingDigest',request.arm_intent_sha256,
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
   UPDATE account_deletion_request SET automated_custody=true,automatic_epoch=epoch,automatic_exception_authority=authority,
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

DO $cleanup$
DECLARE
 previous oid := 'public.account_deletion_cleanup(text,text,text,text,jsonb)'::regprocedure;
 definition text; anchor text;
 proof constant text := 'PERFORM account_deletion_auth(actor,session_token,credential_hash,true);';
 expiry_start constant text := 'DELETE FROM account_deletion_evidence WHERE expires_at<=clock_timestamp();';
 take_job constant text := 'SELECT o.* INTO job FROM account_deletion_outbox o';
BEGIN
 SELECT prosrc INTO STRICT definition FROM pg_proc WHERE oid=previous AND proowner=current_user::regrole
   AND prosecdef AND proconfig=ARRAY['search_path=pg_catalog, public, pg_temp'];
 FOREACH anchor IN ARRAY ARRAY[proof,expiry_start,take_job,'Upload outcome is unconfirmed'] LOOP
   IF strpos(definition,anchor)=0 OR strpos(substr(definition,strpos(definition,anchor)+length(anchor)),anchor)<>0 THEN
     RAISE EXCEPTION 'Unexpected leased cleanup definition';
   END IF;
 END LOOP;
 definition := replace(replace(replace(definition,proof,''),expiry_start,'IF dispose_expiry THEN '||expiry_start),
   take_job,'END IF; '||take_job);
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
 public.account_deletion_standing_comment(text,text,jsonb,jsonb)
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
     'public.account_deletion_standing_comment(text,text,jsonb,jsonb)'::regprocedure
   ) AND a.grantee<>p.proowner
 ) THEN RAISE EXCEPTION 'Unexpected default automatic erasure privilege'; END IF;
END $privileges$;
COMMIT;
