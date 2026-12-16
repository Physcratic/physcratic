-- Disposable only. The admission LOGIN gets EXECUTE on reserve and no other Forum authority.
BEGIN;
DO $$
BEGIN
 IF current_database() !~ '^forum_fixture_[a-f0-9]{32}$' THEN
  RAISE EXCEPTION 'Forums admission requires a named disposable fixture database';
 END IF;
END $$;
CREATE SCHEMA forum_admission;
REVOKE ALL ON SCHEMA forum_admission FROM PUBLIC;
CREATE TABLE forum_admission.window (
 lane text PRIMARY KEY,
 started timestamptz NOT NULL,
 used integer NOT NULL CHECK (used>=0)
);
CREATE TABLE forum_admission.bucket (
 lane text REFERENCES forum_admission.window(lane) ON DELETE RESTRICT,
 key text NOT NULL,
 account_id text REFERENCES public."user"(id) ON DELETE RESTRICT,
 used integer NOT NULL CHECK (used>0),
 PRIMARY KEY(lane,key)
);
CREATE INDEX admission_account ON forum_admission.bucket(account_id,lane) WHERE account_id IS NOT NULL;

CREATE FUNCTION forum_admission.reserve(kind text, network text, actor text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, forum_admission, pg_temp AS $$
DECLARE
 lane_id text; bucket_key text; window_at timestamptz;
 window_row forum_admission.window;
 total_budget integer; key_budget integer;
BEGIN
 IF kind IS NULL OR kind NOT IN ('public','private','mutation') OR
    (actor IS NULL AND (network IS NULL OR network !~ '^(local|unknown|[a-f0-9]{64})$')) OR
    (actor IS NOT NULL AND (network IS NOT NULL OR kind='public' OR octet_length(actor)>200)) THEN
  RAISE EXCEPTION 'Invalid admission input' USING ERRCODE='23514';
 END IF;
 IF actor IS NOT NULL THEN
  -- Serialize against the canonical eraser before touching the admission tables.
  PERFORM 1 FROM public."user" WHERE id=actor AND "emailVerified"
    AND id<>'__physcratic_deleted_principal_v1__' FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Live account required' USING ERRCODE='42501'; END IF;
 END IF;
 lane_id:=kind||CASE WHEN actor IS NULL THEN ':network' ELSE ':account' END;
 bucket_key:=coalesce(actor,network);
 total_budget:=CASE kind WHEN 'public' THEN 3600 WHEN 'private' THEN 1800 ELSE 1200 END;
 key_budget:=CASE WHEN actor IS NOT NULL THEN CASE kind WHEN 'private' THEN 180 ELSE 100 END
   WHEN network='unknown' THEN CASE kind WHEN 'public' THEN 360 WHEN 'private' THEN 180 ELSE 120 END
   ELSE CASE kind WHEN 'public' THEN 1200 ELSE 480 END END;
 INSERT INTO forum_admission.window VALUES(lane_id,date_trunc('minute',clock_timestamp()),0) ON CONFLICT DO NOTHING;
 SELECT * INTO window_row FROM forum_admission.window WHERE lane=lane_id FOR UPDATE;
 window_at:=greatest(window_row.started,date_trunc('minute',clock_timestamp()));
 IF window_at>window_row.started THEN
  DELETE FROM forum_admission.bucket WHERE lane=lane_id;
  UPDATE forum_admission.window SET started=window_at,used=0 WHERE lane=lane_id;
  window_row.used:=0;
 END IF;
 IF window_row.used>=total_budget OR EXISTS (
   SELECT FROM forum_admission.bucket WHERE lane=lane_id AND key=bucket_key AND used>=key_budget
 ) THEN
  RETURN least(60,greatest(1,ceil(extract(epoch FROM window_at+interval '1 minute'-clock_timestamp()))::integer));
 END IF;
 INSERT INTO forum_admission.bucket VALUES(lane_id,bucket_key,actor,1)
 ON CONFLICT(lane,key) DO UPDATE SET used=forum_admission.bucket.used+1;
 UPDATE forum_admission.window SET used=used+1 WHERE lane=lane_id;
 RETURN 0;
END $$;
REVOKE ALL ON FUNCTION forum_admission.reserve(text,text,text) FROM PUBLIC;

CREATE FUNCTION forum_admission.reserve_network(kind text, network text) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog, forum_admission, pg_temp AS $$
 SELECT forum_admission.reserve(kind,network,NULL)
$$;
REVOKE ALL ON FUNCTION forum_admission.reserve_network(text,text) FROM PUBLIC;

-- Only the disposable owner can prune an idle lane. Skip active reservations.
CREATE FUNCTION forum_admission.prune_expired() RETURNS integer
LANGUAGE sql SET search_path=pg_catalog, forum_admission, pg_temp AS $$
 WITH expired AS MATERIALIZED (
  SELECT lane FROM forum_admission.window WHERE started<date_trunc('minute',clock_timestamp()) FOR UPDATE SKIP LOCKED
 ), removed AS (
  DELETE FROM forum_admission.bucket b USING expired w WHERE b.lane=w.lane RETURNING 1
 ) SELECT count(*)::integer FROM removed
$$;
REVOKE ALL ON FUNCTION forum_admission.prune_expired() FROM PUBLIC;
COMMIT;
