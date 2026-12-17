BEGIN;
INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES
  ('ci-public-player', 'Public fixture', 'ci-public@example.invalid', false, now(), now()),
  ('ci-private-player', 'Private fixture', 'ci-private@example.invalid', false, now(), now());
INSERT INTO contest (id, name, description, "startsAt", "durationMinutes", published, rated, "problemIds")
VALUES ('ci-ended', 'Synthetic round', 'Disposable release check', timestamptz '2020-01-01 00:00Z', 5, true, true, '["arena-rated-ci"]');
INSERT INTO contest_ranking_publication (user_id, handle, consent_version)
VALUES ('ci-public-player', 'ci_public', 1);
INSERT INTO contest_rating (id, "userId", "contestId", "publicHandle", rating, change, "createdAt") VALUES
  ('00000000-0000-4000-8000-000000000001', 'ci-public-player', 'ci-ended', NULL, 1232, 32, timestamptz '2020-01-01 00:05Z'),
  ('00000000-0000-4000-8000-000000000002', 'ci-private-player', 'ci-ended', 'legacy_private', 1242, 42, timestamptz '2020-01-01 00:05Z');
INSERT INTO contest (id, name, description, "startsAt", "durationMinutes", published, rated, "registrationOpen", "problemIds", "cancelledAt") VALUES
  ('ci-upcoming', 'Next round', 'Disposable check', now() + interval '1 day', 5, true, false, true, '["incline"]', NULL),
  ('ci-past', 'Past round', 'Disposable check', now() - interval '1 day', 5, true, false, false, '["circuit"]', NULL),
  ('ci-draft', 'Draft round', 'Disposable check', now() + interval '1 day', 5, false, false, false, '["incline"]', NULL),
  ('ci-cancelled', 'Cancelled round', 'Disposable check', now() + interval '1 day', 5, true, false, false, '["incline"]', now()),
  ('ci-excluded', 'Excluded rated round', 'Disposable check', now() - interval '1 day', 5, true, false, false, '["arena-rated-excluded"]', NULL),
  ('ci-demo', 'Demo round', 'Disposable check', now() - interval '1 day', 5, true, false, false, '["arena-alpha-field-cart"]', NULL);
INSERT INTO contest_problem ("contestId", "problemId", position, title, topic, statement, version, metadata, definition)
VALUES ('ci-upcoming', 'incline', 0, 'Synthetic', 'Mechanics', 'Fixture statement', '1', '{}', '{}'),
       ('ci-excluded', 'arena-rated-excluded', 0, 'Synthetic', 'Mechanics', 'Fixture statement', '1', '{}', '{}'),
       ('ci-past', 'circuit', 0, 'Synthetic', 'Circuits', 'Fixture statement', '1', '{}', '{}');
COMMIT;
