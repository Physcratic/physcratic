-- Disposable CI service baseline for the built runtime switch matrix.
-- Production predates the migration history for these three contest tables.
BEGIN;

CREATE TABLE contest (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  "startsAt" timestamptz NOT NULL,
  "durationMinutes" integer NOT NULL,
  published boolean NOT NULL DEFAULT false,
  rated boolean NOT NULL DEFAULT false,
  "registrationOpen" boolean NOT NULL DEFAULT false,
  "problemIds" jsonb NOT NULL DEFAULT '[]',
  creators jsonb NOT NULL DEFAULT '[]',
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE contest_registration (
  "userId" text NOT NULL,
  "contestId" text NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("userId", "contestId")
);
CREATE TABLE contest_rating (
  id uuid PRIMARY KEY,
  "userId" text NOT NULL,
  "contestId" text NOT NULL,
  "publicHandle" text,
  rating integer NOT NULL,
  change integer NOT NULL,
  "createdAt" timestamptz NOT NULL,
  UNIQUE ("userId", "contestId")
);
COMMIT;
