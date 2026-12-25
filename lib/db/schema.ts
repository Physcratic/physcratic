import arenaRegistry from "@/lib/arena/index.json";
import { sql } from "drizzle-orm";
import type { AuthoredDocument, PrivatePart } from "@/lib/problem-authoring";
import { check, foreignKey, index, type AnyPgColumn, boolean, bigint, date, doublePrecision, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { ProfileEducationLevel, ProfileTopicId } from "@/lib/community/profile-contracts";
import type { SolutionSubmission } from "@/lib/solution-grading";
import type { ProblemAnswerCheck } from "@/lib/individual-elo";
import type { BadgeId } from "@/lib/community/achievements";

// Mirrors the already-deployed Better Auth shared limiter table.
export const rateLimit = pgTable("rateLimit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("lastRequest", { mode: "number" }).notNull(),
});

export const user = pgTable("user", {
  id: text("id").primaryKey(), name: text("name").notNull(), email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false), image: text("image"),
  termsAcceptedVersion: text("termsAcceptedVersion"), termsAcceptedAt: timestamp("termsAcceptedAt", { withTimezone: true }),
  profileSignupHandle: text("profileSignupHandle"), profileSignupPolicyVersion: text("profileSignupPolicyVersion"),
  createdAt: timestamp("createdAt").notNull().defaultNow(), updatedAt: timestamp("updatedAt").notNull().defaultNow(),
}, (t) => [
  check("user_profile_signup_pair", sql`(${t.profileSignupHandle} IS NULL AND ${t.profileSignupPolicyVersion} IS NULL)
    OR (${t.profileSignupHandle} IS NOT NULL AND ${t.profileSignupPolicyVersion} IS NOT NULL
      AND char_length(${t.profileSignupPolicyVersion}) BETWEEN 1 AND 80)`),
]);
// SQL owns the immutable identity, timestamps and publication transition triggers.
export const communityProfiles = pgTable("community_profile", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  handle: text("handle").notNull(),
  displayName: text("display_name").notNull().default(""),
  bio: text("bio").notNull().default(""),
  educationLevel: text("education_level").$type<ProfileEducationLevel>().notNull().default("prefer-not-to-say"),
  favoriteTopicIds: text("favorite_topic_ids").array().$type<ProfileTopicId[]>().notNull().default(sql`'{}'::text[]`),
  publicVisibility: boolean("public_visibility").notNull().default(false),
  publicationBasis: text("publication_basis").$type<"signup" | "legacy_acknowledgement">(),
  publicationPolicyVersion: text("publication_policy_version"),
  publicationRecordedAt: timestamp("publication_recorded_at", { withTimezone: true }),
  deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [
  uniqueIndex("community_profile_handle_unique").on(sql`lower(${t.handle})`),
  check("community_profile_handle_format", sql`${t.handle} ~ '^[a-z0-9][a-z0-9_]{2,23}$'`),
  check("community_profile_handle_reserved", sql`${t.handle} NOT IN ('admin','administrator','moderator','mod','physcratic','support','root','system','api','auth','me','profile','profiles','settings','account','login','logout','dashboard','deleted','null','undefined','official','staff')`),
  check("community_profile_display_name_check", sql`char_length(${t.displayName})<=80`),
  check("community_profile_bio_check", sql`char_length(${t.bio})<=500`),
  check("community_profile_education_level_check", sql`${t.educationLevel} IN ('high-school','university','other','prefer-not-to-say')`),
  check("community_profile_favorite_topic_ids_check", sql`cardinality(${t.favoriteTopicIds})<=6 AND (cardinality(${t.favoriteTopicIds})=0 OR array_ndims(${t.favoriteTopicIds})=1) AND array_position(${t.favoriteTopicIds},NULL) IS NULL AND ${t.favoriteTopicIds} <@ ARRAY['mechanics','electromagnetism','waves','thermodynamics','optics','modern-physics']::text[]`),
  check("community_profile_publication_record", sql`(${t.publicationBasis} IS NULL AND ${t.publicationPolicyVersion} IS NULL
    AND ${t.publicationRecordedAt} IS NULL AND ${t.deactivatedAt} IS NULL)
    OR (${t.publicationBasis} IS NOT NULL AND ${t.publicationBasis} IN ('signup', 'legacy_acknowledgement')
      AND ${t.publicationPolicyVersion} IS NOT NULL AND char_length(${t.publicationPolicyVersion}) BETWEEN 1 AND 80
      AND ${t.publicationRecordedAt} IS NOT NULL)`),
]);
export const communityProfileWriteLimits = pgTable("community_profile_write_limit", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
}, (t) => [check("community_profile_write_limit_requests_check", sql`${t.requests} BETWEEN 1 AND 11`)]);

// Additive 0009. SQL owns live eligibility functions and the selection validation trigger.
export const communityBadgeSelections = pgTable("community_badge_selection", {
  userId: text("user_id").primaryKey().references(() => communityProfiles.userId, { onDelete: "cascade" }),
  badgeIds: text("badge_ids").array().$type<BadgeId[]>().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [check("community_badge_selection_ids_check", sql`(
  cardinality(${t.badgeIds})<=2 AND (cardinality(${t.badgeIds})=0 OR (array_ndims(${t.badgeIds})=1 AND array_lower(${t.badgeIds},1)=1))
  AND array_position(${t.badgeIds},NULL) IS NULL AND (cardinality(${t.badgeIds})<2 OR ${t.badgeIds}[1]<>${t.badgeIds}[2])
  AND community_showcase_ids_valid(${t.badgeIds})
  ) IS TRUE`)]);
export const communityAchievementWriteLimits = pgTable("community_achievement_write_limit", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
}, (t) => [check("community_achievement_write_limit_requests_check", sql`${t.requests} BETWEEN 1 AND 11`)]);

// Additive 0008. SQL owns media identity/state-transition/deletion guards.
export const communityProfileMedia = pgTable("community_profile_media", {
  id: uuid("id").primaryKey(),
  userId: text("user_id").notNull().references(() => communityProfiles.userId, { onDelete: "restrict" }),
  kind: text("kind").$type<"avatar" | "banner">().notNull(),
  pathname: text("pathname").notNull().unique(),
  state: text("state").$type<"pending" | "active" | "retired" | "deleting">().notNull().default("pending"),
  bytes: integer("bytes").notNull(),
  deleteAfter: timestamp("delete_after", { withTimezone: true }).notNull().default(sql`clock_timestamp()+interval '1 hour'`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [
  uniqueIndex("community_profile_media_active").on(t.userId,t.kind).where(sql`${t.state}='active'`),
  index("community_profile_media_owner").on(t.userId,t.createdAt),
  check("community_profile_media_kind_check", sql`${t.kind} IN ('avatar','banner')`),
  check("community_profile_media_state_check", sql`${t.state} IN ('pending','active','retired','deleting')`),
  check("community_profile_media_bytes_check", sql`${t.bytes} BETWEEN 1 AND 1048576`),
  check("community_profile_media_pathname_check", sql`${t.pathname}='community-profile-media/'||${t.id}::text||'.webp'`),
]);
export const communityProfileMediaLimits = pgTable("community_profile_media_limit", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  minuteStart: timestamp("minute_start", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
  dayStart: timestamp("day_start", { withTimezone: true }).notNull(),
  uploads: integer("uploads").notNull(),
}, (t) => [check("community_profile_media_limit_requests_check", sql`${t.requests} BETWEEN 1 AND 6`),
  check("community_profile_media_limit_uploads_check", sql`${t.uploads} BETWEEN 0 AND 21`)]);

export const session = pgTable("session", {
  id: text("id").primaryKey(), expiresAt: timestamp("expiresAt").notNull(), token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt").notNull().defaultNow(), updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  ipAddress: text("ipAddress"), userAgent: text("userAgent"), userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
});
export const account = pgTable("account", {
  id: text("id").primaryKey(), accountId: text("accountId").notNull(), providerId: text("providerId").notNull(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"), refreshToken: text("refreshToken"), idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"), refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"), scope: text("scope"), password: text("password"),
  createdAt: timestamp("createdAt").notNull().defaultNow(), updatedAt: timestamp("updatedAt").notNull().defaultNow(),
});
export const verification = pgTable("verification", {
  id: text("id").primaryKey(), identifier: text("identifier").notNull(), value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(), createdAt: timestamp("createdAt").defaultNow(), updatedAt: timestamp("updatedAt").defaultNow(),
});
export const solutionAttempts = pgTable("solution_attempt", {
  id: uuid("id").primaryKey(), userId: text("userId").notNull(), problemId: text("problemId").notNull(),
  problemVersion: text("problemVersion").notNull(), partId: text("partId").notNull(), payload: jsonb("payload").$type<SolutionSubmission>().notNull(),
  status: text("status").$type<"awaiting-reference">().notNull(), idempotencyKey: uuid("idempotencyKey").notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("solution_attempt_userId_idempotencyKey_key").on(table.userId, table.idempotencyKey)]);
export const solutionEvidence = pgTable("solution_evidence", {
  id: uuid("id").primaryKey(), userId: text("userId").notNull(), pathname: text("pathname").notNull(), filename: text("filename").notNull(),
  mediaType: text("mediaType").notNull(), bytes: integer("bytes").notNull(), sha256: text("sha256").notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
});

export const problemRatings = pgTable("problem_rating", {
  problemId: text("problemId").primaryKey(), sourceVersion: text("sourceVersion").notNull(),
  rating: integer("rating"), ratingVersion: integer("ratingVersion").notNull().default(1),
  ratedEnabled: boolean("ratedEnabled").notNull().default(false), checks: jsonb("checks").$type<ProblemAnswerCheck[]>().notNull().default([]),
  reviewedBy: text("reviewedBy"), updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
});

export const individualRatings = pgTable("individual_rating", {
  userId: text("userId").primaryKey(), rating: integer("rating").notNull().default(1200),
  ratedAttempts: integer("ratedAttempts").notNull().default(0), updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
});

export const individualRatingEvents = pgTable("individual_rating_event", {
  id: uuid("id").primaryKey(), userId: text("userId").notNull(), attemptId: uuid("attemptId").notNull().unique(),
  problemId: text("problemId").notNull(), sourceVersion: text("sourceVersion").notNull(), ratingVersion: integer("ratingVersion").notNull(),
  problemRating: integer("problemRating").notNull(), beforeRating: integer("beforeRating").notNull(), afterRating: integer("afterRating").notNull(),
  change: integer("change").notNull(), score: doublePrecision("score").notNull(), expectedScore: doublePrecision("expectedScore").notNull(),
  kFactor: integer("kFactor").notNull().default(32), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("individual_rating_event_once").on(table.userId, table.problemId)]);

export const solutionChecks = pgTable("solution_check", {
  attemptId: uuid("attemptId").primaryKey(), userId: text("userId").notNull(), problemId: text("problemId").notNull(), partId: text("partId").notNull(),
  sourceVersion: text("sourceVersion").notNull(), ratingVersion: integer("ratingVersion").notNull(), matched: boolean("matched").notNull(),
  maxPoints: doublePrecision("maxPoints").notNull(), awardedPoints: doublePrecision("awardedPoints").notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
});

export const practiceAttempts = pgTable("practice_attempt", {
  id: uuid("id").primaryKey(), userId: text("userId").notNull(), problemId: text("problemId").notNull(),
  idempotencyKey: uuid("idempotencyKey").notNull(), answer: doublePrecision("answer").notNull(), working: text("working").notNull().default(""),
  correct: boolean("correct").notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("practice_attempt_userId_idempotencyKey_key").on(table.userId, table.idempotencyKey)]);

export const contests = pgTable("contest", {
  id: text("id").primaryKey(), name: text("name").notNull(), description: text("description").notNull(),
  startsAt: timestamp("startsAt", { withTimezone: true }).notNull(), durationMinutes: integer("durationMinutes").notNull(),
  published: boolean("published").notNull().default(false), rated: boolean("rated").notNull().default(false),
  registrationOpen: boolean("registrationOpen").notNull().default(false), problemIds: jsonb("problemIds").$type<string[]>().notNull().default([]),
  creators: jsonb("creators").$type<string[]>().notNull().default([]), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  creatorUserId: text("creatorUserId"), launchOnPublish: boolean("launchOnPublish").notNull().default(false),
  version: integer("version").notNull().default(1), publishedAt: timestamp("publishedAt", { withTimezone: true }),
});

export const contestAdmins = pgTable("contest_admin", {
  userId: text("userId").primaryKey(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
});

export const contestProblems = pgTable("contest_problem", {
  contestId: text("contestId").notNull(), problemId: text("problemId").notNull(), position: integer("position").notNull(),
  title: text("title").notNull(), topic: text("topic").notNull(), statement: text("statement").notNull(), version: text("version").notNull(),
  metadata: jsonb("metadata").$type<import("@/lib/archive-grading-contracts").ArchiveMetadata>().notNull(),
  definition: jsonb("definition").$type<import("@/lib/archive-grading/definitions").ArchiveDefinition>().notNull(),
}, (t) => [primaryKey({ columns: [t.contestId, t.problemId] }), unique("contest_problem_position_unique").on(t.contestId, t.position)]);

export const contestAttempts = pgTable("contest_attempt", {
  id: uuid("id").primaryKey(), userId: text("userId").notNull(), contestId: text("contestId").notNull(), problemId: text("problemId").notNull(),
  idempotencyKey: uuid("idempotencyKey").notNull(), version: text("version").notNull(),
  answers: jsonb("answers").$type<{ partId: string; latex: string }[]>().notNull(),
  results: jsonb("results").$type<import("@/lib/archive-grading-contracts").ArchivePartResult[]>().notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
}, (t) => [unique("contest_attempt_idempotency_unique").on(t.userId, t.contestId, t.idempotencyKey), index("contest_attempt_owner_time").on(t.userId, t.contestId, t.createdAt)]);

export const contestRegistrations = pgTable("contest_registration", {
  userId: text("userId").notNull(), contestId: text("contestId").notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.contestId] })]);

export const contestRatings = pgTable("contest_rating", {
  id: uuid("id").primaryKey(), userId: text("userId").notNull(), contestId: text("contestId").notNull(), publicHandle: text("publicHandle"),
  rating: integer("rating").notNull(), change: integer("change").notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [unique("contest_rating_userId_contestId_key").on(table.userId, table.contestId)]);

export const coachingInquiries = pgTable("coaching_inquiry", {
  id: uuid("id").primaryKey().defaultRandom(), pathway: text("pathway").notNull(), audience: text("audience").notNull(),
  currentLevel: text("current_level").notNull(), goals: text("goals").notNull(), contact: text("contact").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const archiveProgress = pgTable("archive_progress", {
  userId: text("userId").notNull(), taskId: text("taskId").notNull(), reviewed: boolean("reviewed").notNull().default(false),
  notes: text("notes").notNull().default(""), answer: text("answer").notNull().default(""), updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.taskId] })]);

// Authored content is isolated from the static/archive contracts above.
export const authoredProblems = pgTable("authored_problem", {
  id: uuid("id").primaryKey(), slug: text("slug").notNull().unique(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  state: text("state").$type<"draft" | "published" | "archived">().notNull().default("draft"),
  publishedRevisionId: uuid("published_revision_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("authored_problem_owner_idx").on(t.ownerId),
  index("community_achievement_author_idx").on(t.ownerId,t.id).where(sql`${t.state}='published'`),
  index("authored_problem_discovery_idx").on(t.id).where(sql`${t.state}='published'`),
  check("authored_problem_state_check", sql`${t.state} in ('draft','published','archived')`),
  check("authored_problem_slug_check", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(${t.slug}) <= 120`),
  check("authored_problem_publication_check", sql`${t.state} <> 'published' or ${t.publishedRevisionId} is not null`),
  foreignKey({ name: "authored_problem_revision_fk", columns: [t.id, t.publishedRevisionId], foreignColumns: [authoredRevisions.problemId, authoredRevisions.id] }),
]);

export const authoredDrafts = pgTable("authored_draft", {
  problemId: uuid("problem_id").primaryKey().references((): AnyPgColumn => authoredProblems.id, { onDelete: "cascade" }),
  version: integer("version").notNull().default(1),
  content: jsonb("content").$type<AuthoredDocument>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("authored_draft_version_check", sql`${t.version} > 0`)]);

export const authoredRevisions = pgTable("authored_revision", {
  id: uuid("id").primaryKey(),
  problemId: uuid("problem_id").notNull().references((): AnyPgColumn => authoredProblems.id, { onDelete: "restrict" }),
  number: integer("number").notNull(), schemaVersion: integer("schema_version").notNull().default(1),
  content: jsonb("content").$type<AuthoredDocument>().notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  solutionPolicy: text("solution_policy").notNull().default("legacy-private-v1"),
  solutionConsentedAt: timestamp("solution_consented_at", { withTimezone: true }),
}, (t) => [unique("authored_revision_number_key").on(t.problemId, t.number), unique("authored_revision_problem_id_key").on(t.problemId, t.id),
  index("authored_revision_discovery_search_idx").using("gin", sql`authored_discovery_terms(${t.content})`),
  index("authored_revision_discovery_metadata_idx").using("gin", sql`${t.content} jsonb_path_ops`),
  index("authored_revision_discovery_difficulty_idx").on(sql`(${t.content}->>'estimatedDifficulty')`),
  check("authored_revision_solution_consent_check", sql`(${t.solutionPolicy}='legacy-private-v1' and ${t.solutionConsentedAt} is null) or (${t.solutionPolicy}='public-solutions-v1' and ${t.solutionConsentedAt} is not null and ${t.solutionConsentedAt}=${t.publishedAt})`),
  check("authored_revision_version_check", sql`${t.number} > 0 and ${t.schemaVersion} = 1`)]);

export const authoredDraftPrivateParts = pgTable("authored_draft_private_part", {
  problemId: uuid("problem_id").notNull().references(() => authoredDrafts.problemId, { onDelete: "cascade" }),
  partId: uuid("part_id").notNull(), data: jsonb("data").$type<PrivatePart>().notNull(),
}, (t) => [primaryKey({ columns: [t.problemId, t.partId] }), check("authored_draft_private_identity_check", sql`(jsonb_typeof(${t.data}) = 'object' and jsonb_typeof(${t.data}->'partId') = 'string' and ${t.data}->>'partId' = ${t.partId}::text) is true`)]);

// Stable revision/part identities support future attempt foreign keys without JSON joins.
export const authoredRevisionParts = pgTable("authored_revision_part", {
  revisionId: uuid("revision_id").notNull().references(() => authoredRevisions.id, { onDelete: "restrict" }),
  partId: uuid("part_id").notNull(), answerMode: text("answer_mode").$type<"numeric" | "expression" | "manual">().notNull(),
}, (t) => [primaryKey({ columns: [t.revisionId, t.partId] }), unique("authored_revision_part_mode_key").on(t.revisionId,t.partId,t.answerMode),
  check("authored_revision_part_mode_check", sql`${t.answerMode} in ('numeric','expression','manual')`)]);

export const authoredRevisionPrivateParts = pgTable("authored_revision_private_part", {
  revisionId: uuid("revision_id").notNull(), partId: uuid("part_id").notNull(),
  answerMode: text("answer_mode").$type<"numeric" | "expression" | "manual">().notNull(), data: jsonb("data").$type<PrivatePart>().notNull(),
}, (t) => [primaryKey({ columns: [t.revisionId,t.partId] }),
  foreignKey({ name:"authored_revision_private_part_fk", columns:[t.revisionId,t.partId,t.answerMode], foreignColumns:[authoredRevisionParts.revisionId,authoredRevisionParts.partId,authoredRevisionParts.answerMode] }),
  check("authored_revision_private_identity_check", sql`(jsonb_typeof(${t.data}) = 'object' and jsonb_typeof(${t.data}->'partId') = 'string' and ${t.data}->>'partId' = ${t.partId}::text and ${t.data} ? 'key' and jsonb_typeof(${t.data}->'key') = 'object' and ${t.data}->'key' ? 'kind' and ${t.data}->'key'->>'kind' = ${t.answerMode}) is true`)]);

export const authoredWriteLimits = pgTable("authored_write_limit", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
}, (t) => [check("authored_write_limit_requests_check", sql`${t.requests}>0`)]);

// Server-owned author media. SQL defines deferred sealing/lifecycle triggers.
export const authorMedia = pgTable(
  "author_media",
  {
    id: uuid("id").primaryKey(),
    problemId: uuid("problem_id")
      .notNull()
      .references(() => authoredProblems.id, { onDelete: "restrict" }),
    purpose: text("purpose")
      .$type<
        "statement-image" | "solution-image" | "statement-pdf" | "solution-pdf"
      >()
      .notNull(),
    pathname: text("pathname").notNull().unique(),
    filename: text("filename").notNull(),
    mediaType: text("media_type").notNull(),
    bytes: integer("bytes").notNull(),
    sha256: text("sha256").notNull(),
    state: text("state")
      .$type<"pending" | "ready" | "deleting">()
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("author_media_id_problem_id_purpose_key").on(
      t.id,
      t.problemId,
      t.purpose,
    ),
    index("author_media_problem_idx").on(t.problemId),
    index("author_media_cleanup_idx").on(t.state, t.createdAt),
    check(
      "author_media_purpose_check",
      sql`${t.purpose} in ('statement-image','solution-image','statement-pdf','solution-pdf')`,
    ),
    check(
      "author_media_media_type_check",
      sql`${t.mediaType} in ('image/png','image/jpeg','image/webp','application/pdf')`,
    ),
    check(
      "author_media_bytes_check",
      sql`${t.bytes}>0 and ${t.bytes}<=3145728`,
    ),
    check("author_media_sha256_check", sql`${t.sha256} ~ '^[a-f0-9]{64}$'`),
    check(
      "author_media_state_check",
      sql`${t.state} in ('pending','ready','deleting')`,
    ),
    check(
      "author_media_purpose_type_check",
      sql`(${t.purpose} in ('statement-pdf','solution-pdf'))=(${t.mediaType}='application/pdf')`,
    ),
  ],
);
export const authorMediaUsage = pgTable(
  "author_media_usage",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    attempts: integer("attempts").notNull(),
  },
  (t) => [
    check(
      "author_media_usage_attempts_check",
      sql`${t.attempts}>0 and ${t.attempts}<=31`,
    ),
  ],
);
export const authorDraftMedia = pgTable(
  "author_draft_media",
  {
    problemId: uuid("problem_id")
      .notNull()
      .references(() => authoredDrafts.problemId, { onDelete: "cascade" }),
    mediaId: uuid("media_id").notNull(),
    purpose: text("purpose").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.problemId, t.mediaId] }),
    index("author_draft_media_media_idx").on(t.mediaId),
    foreignKey({
      columns: [t.mediaId, t.problemId, t.purpose],
      foreignColumns: [
        authorMedia.id,
        authorMedia.problemId,
        authorMedia.purpose,
      ],
    }),
  ],
);
export const authorRevisionMedia = pgTable(
  "author_revision_media",
  {
    revisionId: uuid("revision_id").notNull(),
    problemId: uuid("problem_id").notNull(),
    mediaId: uuid("media_id").notNull(),
    purpose: text("purpose").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.revisionId, t.mediaId] }),
    index("author_revision_media_media_idx").on(t.mediaId),
    foreignKey({
      columns: [t.problemId, t.revisionId],
      foreignColumns: [authoredRevisions.problemId, authoredRevisions.id],
    }),
    foreignKey({
      columns: [t.mediaId, t.problemId, t.purpose],
      foreignColumns: [
        authorMedia.id,
        authorMedia.problemId,
        authorMedia.purpose,
      ],
    }),
  ],
);

// Student-authored attempts: SQL is authoritative for JSON/outcome/current-publication/immutability guards.
export const authoredStudentRate = pgTable(
  "authored_student_rate",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    requests: integer("requests").notNull(),
    submissions: integer("submissions").notNull(),
  },
  (t) => [
    check(
      "authored_student_rate_requests_check",
      sql`${t.requests} between 1 and 61`,
    ),
    check(
      "authored_student_rate_submissions_check",
      sql`${t.submissions} between 0 and 21`,
    ),
  ],
);
export const authoredAttempts = pgTable(
  "authored_attempt",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    problemId: uuid("problem_id").notNull(),
    revisionId: uuid("revision_id").notNull(),
    partId: uuid("part_id").notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    answer: jsonb("answer")
      .$type<
        import("@/lib/authored-grading-contracts").AuthoredGradeInput["answer"]
      >()
      .notNull(),
    status: text("status")
      .$type<
        import("@/lib/authored-attempt-contracts").StudentGrade["status"]
      >()
      .notNull(),
    reason: text("reason")
      .$type<
        import("@/lib/authored-attempt-contracts").StudentGrade["reason"]
      >()
      .notNull(),
    engineVersion: text("engine_version")
      .$type<
        import("@/lib/authored-attempt-contracts").StudentGrade["engineVersion"]
      >()
      .notNull(),
    attemptNumber: bigint("attempt_number", { mode: "bigint" }).notNull(),
    spoilerPolicy: text("spoiler_policy").notNull().default("no-reveal-v1"),
    assisted: boolean("assisted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    unique("authored_attempt_user_id_idempotency_key_key").on(
      t.userId,
      t.idempotencyKey,
    ),
    unique(
      "authored_attempt_user_id_revision_id_part_id_attempt_number_key",
    ).on(t.userId, t.revisionId, t.partId, t.attemptNumber),
    index("authored_attempt_history_idx").on(
      t.userId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    index("authored_attempt_problem_idx").on(
      t.userId,
      t.problemId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    index("authored_attempt_revision_idx").on(t.revisionId, t.partId),
    index("community_solve_scan_idx").on(t.revisionId,t.partId,t.userId).where(sql`${t.status}='correct' AND ${t.assisted}=false`),
    index("community_achievement_attempt_idx").on(t.userId,t.problemId,t.revisionId,t.partId).where(sql`${t.status}='correct' AND ${t.assisted}=false`),
    foreignKey({
      columns: [t.problemId, t.revisionId],
      foreignColumns: [authoredRevisions.problemId, authoredRevisions.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.revisionId, t.partId],
      foreignColumns: [
        authoredRevisionParts.revisionId,
        authoredRevisionParts.partId,
      ],
    }).onDelete("restrict"),
    check(
      "authored_attempt_attempt_number_check",
      sql`${t.attemptNumber} > 0`,
    ),
    check(
      "authored_attempt_engine_version_check",
      sql`${t.engineVersion} in ('numeric-v1','symbolic-v1')`,
    ),
    check(
      "authored_attempt_spoiler_policy_check",
      sql`${t.spoilerPolicy}='no-reveal-v1'`,
    ),
  ],
);

// Phase 6C-A revocable authorization metadata; sealed revision solutions remain untouched.
// SQL0005 is authoritative for lock ordering, generations, expiry and ledger/attempt guards.
export const authoredSolutionPermissions = pgTable(
  "authored_solution_permission",
  {
    problemId: uuid("problem_id").notNull(),
    revisionId: uuid("revision_id").notNull(),
    partId: uuid("part_id").notNull(),
    approvedBy: text("approved_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    authorizationId: uuid("authorization_id").notNull().unique(),
    version: integer("version").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }),
    updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.revisionId, t.partId] }),
    unique().on(t.revisionId, t.partId, t.authorizationId),
    foreignKey({
      columns: [t.problemId, t.revisionId],
      foreignColumns: [authoredRevisions.problemId, authoredRevisions.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.revisionId, t.partId],
      foreignColumns: [
        authoredRevisionParts.revisionId,
        authoredRevisionParts.partId,
      ],
    }).onDelete("restrict"),
    check("authored_solution_permission_version_check", sql`${t.version}>0`),
    check(
      "authored_solution_permission_check",
      sql`${t.enabled} OR ${t.expiresAt} IS NULL`,
    ),
  ],
);
export const authoredSolutionPermissionMedia = pgTable(
  "authored_solution_permission_media",
  {
    revisionId: uuid("revision_id").notNull(),
    partId: uuid("part_id").notNull(),
    authorizationId: uuid("authorization_id").notNull(),
    mediaId: uuid("media_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.revisionId, t.partId, t.mediaId] }),
    foreignKey({
      columns: [t.revisionId, t.partId, t.authorizationId],
      foreignColumns: [
        authoredSolutionPermissions.revisionId,
        authoredSolutionPermissions.partId,
        authoredSolutionPermissions.authorizationId,
      ],
    }),
    foreignKey({
      columns: [t.revisionId, t.mediaId],
      foreignColumns: [
        authorRevisionMedia.revisionId,
        authorRevisionMedia.mediaId,
      ],
    }).onDelete("restrict"),
  ],
);
export const authoredSolutionReveals = pgTable(
  "authored_solution_reveal",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    problemId: uuid("problem_id").notNull(),
    revisionId: uuid("revision_id").notNull(),
    partId: uuid("part_id").notNull(),
    authorizationId: uuid("authorization_id").notNull(),
    policy: text("policy").notNull().default("explicit-solution-v1"),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    unique().on(t.userId, t.revisionId, t.partId, t.authorizationId),
    index("authored_solution_reveal_authorization_idx").on(t.authorizationId),
    foreignKey({
      columns: [t.problemId, t.revisionId],
      foreignColumns: [authoredRevisions.problemId, authoredRevisions.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.revisionId, t.partId],
      foreignColumns: [
        authoredRevisionParts.revisionId,
        authoredRevisionParts.partId,
      ],
    }).onDelete("restrict"),
    check(
      "authored_solution_reveal_policy_check",
      sql`${t.policy}='explicit-solution-v1'`,
    ),
  ],
);

// 0010 SQL owns immutable submission/audit guards, state transitions and locked staff authorization.
export const communityStaff = pgTable('community_staff', {
 userId:text('user_id').primaryKey().references(()=>user.id,{onDelete:'restrict'}), role:text('role').notNull(),reason:text('reason').notNull(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[check('community_staff_role_check',sql`${t.role} IN ('admin','moderator','none')`)]);
export const communityStaffAudit=pgTable('community_staff_audit',{
 id:bigint('id',{mode:'number'}).primaryKey().generatedAlwaysAsIdentity(),userId:text('user_id').notNull().references(()=>user.id),oldRole:text('old_role'),newRole:text('new_role').notNull(),reason:text('reason').notNull(),operator:text('operator').notNull(),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
});
export const communityMedalClaims=pgTable('community_medal_claim',{
 id:uuid('id').primaryKey(),userId:text('user_id').notNull().references(()=>user.id,{onDelete:'restrict'}),competition:text('competition').notNull(),award:text('award').notNull(),year:integer('year').notNull(),country:text('country').notNull(),competitionName:text('competition_name').notNull(),certificateName:text('certificate_name').notNull(),pathname:text('pathname').notNull().unique(),bytes:integer('bytes').notNull(),sha256:text('sha256').notNull(),state:text('state').notNull().default('uploading'),version:integer('version').notNull().default(1),reviewerId:text('reviewer_id').references(()=>user.id),reason:text('reason').notNull().default(''),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp('updated_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[index('community_medal_owner').on(t.userId,t.createdAt.desc(),t.id),index('community_medal_queue').on(t.state,t.createdAt,t.id),uniqueIndex('community_medal_pending').on(t.userId,t.competition,t.year,sql`CASE WHEN ${t.competition}='National' THEN ${t.country} ELSE '' END`,sql`CASE WHEN ${t.competition}='National' THEN lower(${t.competitionName}) ELSE '' END`).where(sql`${t.state} IN ('uploading','pending','more-info','approved')`)]);
export const communityMedalAudit=pgTable('community_medal_audit',{
 id:bigint('id',{mode:'number'}).primaryKey().generatedAlwaysAsIdentity(),claimId:uuid('claim_id').notNull().references(()=>communityMedalClaims.id),version:integer('version').notNull(),actorId:text('actor_id').notNull().references(()=>user.id),state:text('state').notNull(),reason:text('reason').notNull(),createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
},t=>[unique().on(t.claimId,t.version)]);
export const communityMedalLimits=pgTable('community_medal_limit',{
 userId:text('user_id').primaryKey().references(()=>user.id),minute:timestamp('minute',{withTimezone:true}).notNull(),requests:integer('requests').notNull(),day:date('day').notNull(),uploads:integer('uploads').notNull(),
});

// Additive 0012. SQL guards own immutable identities, publication locks and atomic totals.
export const communityProblemTotals=pgTable('community_problem_total',{
 problemKey:text('problem_key').primaryKey(),favourites:bigint('favourites',{mode:'number'}).notNull().default(0),
},t=>[check('community_problem_total_favourites_check',sql`${t.favourites}>=0`)]);
export const communityFavourites=pgTable('community_favourite',{
 userId:text('user_id').notNull().references(()=>user.id,{onDelete:'cascade'}),
 problemKey:text('problem_key').notNull(),
 authoredProblemId:uuid('authored_problem_id').generatedAlwaysAs(sql`CASE WHEN problem_key LIKE 'authored:%' THEN substring(problem_key FROM 10)::uuid END`).references(()=>authoredProblems.id,{onDelete:'cascade'}),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull().default(sql`clock_timestamp()`),
},t=>[primaryKey({columns:[t.userId,t.problemKey]}),index('community_favourite_problem_idx').on(t.problemKey,t.userId),index('community_favourite_authored_idx').on(t.authoredProblemId).where(sql`${t.authoredProblemId} IS NOT NULL`),check('community_favourite_key_check',sql`${t.problemKey} ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR ${t.problemKey}=ANY(${sql.raw("ARRAY["+arenaRegistry.problems.map(p=>"'arena:"+p.id+"'").join(',')+"]::text[]")})`)]);
export const communityFavouriteLimits=pgTable('community_favourite_limit',{
 userId:text('user_id').primaryKey().references(()=>user.id,{onDelete:'cascade'}),windowStart:timestamp('window_start',{withTimezone:true}).notNull(),requests:integer('requests').notNull(),
},t=>[check('community_favourite_limit_requests_check',sql`${t.requests} BETWEEN 1 AND 61`)]);

export const personalProblemCompletions = pgTable("personal_problem_completion", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  problemKey: text("problem_key").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true, precision: 3 }).notNull().default(sql`clock_timestamp()`),
}, t => [
  primaryKey({ columns: [t.userId, t.problemKey] }),
  index("personal_problem_completion_history_idx").on(t.userId, t.completedAt.desc(), t.problemKey.desc()),
  check("personal_problem_completion_key_check", sql`length(${t.problemKey}) <= 128 AND (
    ${t.problemKey} ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'
    OR ${t.problemKey} ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')`),
]);

export const personalCompletionWriteLimits = pgTable("personal_completion_write_limit", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
}, t => [check("personal_completion_write_limit_requests_check", sql`${t.requests} BETWEEN 1 AND 61`)]);

// Additive 0035. Private practice score, separate from every rating. The runtime cannot update an award or delete a row.
export const practicePointAwards = pgTable("practice_point_award", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  problemKey: text("problem_key").notNull(),
  version: text("version").notNull(),
  problemRating: integer("problem_rating").notNull(),
  studentLevel: integer("student_level"),
  points: integer("points").notNull(),
  wrongAnswers: integer("wrong_answers").notNull(),
  hintsOpened: integer("hints_opened").notNull(),
  solutionOpened: boolean("solution_opened").notNull(),
  authorLimited: boolean("author_limited").notNull().default(false),
  localDay: date("local_day").notNull(),
  awardedAt: timestamp("awarded_at", { withTimezone: true, precision: 3 }).notNull().default(sql`clock_timestamp()`),
}, t => [
  primaryKey({ columns: [t.userId, t.problemKey] }),
  index("practice_point_award_time_idx").on(t.userId, t.awardedAt),
  check("practice_point_award_problem_rating_check", sql`${t.problemRating} BETWEEN 0 AND 4000`),
  check("practice_point_award_student_level_check", sql`${t.studentLevel} BETWEEN 0 AND 4000`),
  check("practice_point_award_points_check", sql`${t.points} BETWEEN 0 AND 400`),
  check("practice_point_award_wrong_answers_check", sql`${t.wrongAnswers} >= 0`),
  check("practice_point_award_hints_opened_check", sql`${t.hintsOpened} >= 0`),
  check("practice_point_award_key_check", sql`length(${t.problemKey}) <= 128 AND (
    (${t.problemKey} ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$' AND ${t.version} ~ '^[a-f0-9]{64}$')
    OR (${t.problemKey} ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND ${t.version} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))`),
]);
export const practicePointDays = pgTable("practice_point_day", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  localDay: date("local_day").notNull(),
  partsSolved: integer("parts_solved").notNull(),
  points: integer("points").notNull(),
  dailyGoal: integer("daily_goal").notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.localDay] }),
  check("practice_point_day_parts_solved_check", sql`${t.partsSolved} >= 0`),
  check("practice_point_day_points_check", sql`${t.points} >= 0`),
  check("practice_point_day_daily_goal_check", sql`${t.dailyGoal} IN (30, 60, 120)`),
]);
export const practicePointAssists = pgTable("practice_point_assist", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  problemKey: text("problem_key").notNull(),
  scope: text("scope").notNull(),
  hintsOpened: integer("hints_opened").notNull().default(0),
  solutionOpenedAt: timestamp("solution_opened_at", { withTimezone: true, precision: 3 }),
}, t => [
  primaryKey({ columns: [t.userId, t.problemKey, t.scope] }),
  check("practice_point_assist_hints_opened_check", sql`${t.hintsOpened} BETWEEN 0 AND 100`),
  check("practice_point_assist_key_check", sql`length(${t.problemKey}) <= 128 AND (
    ${t.problemKey} ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'
    OR ${t.problemKey} ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')`),
  check("practice_point_assist_scope_check", sql`length(${t.scope}) <= 100 AND (
    (${t.scope} = '*' AND ${t.hintsOpened} = 0 AND ${t.solutionOpenedAt} IS NOT NULL)
    OR (${t.scope} ~ '^[a-z0-9]+([.-][a-z0-9]+)*$' AND (${t.hintsOpened} > 0 OR ${t.solutionOpenedAt} IS NOT NULL)))`),
]);
export const practicePointSettings = pgTable("practice_point_settings", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  timeZone: text("time_zone").notNull().default("UTC"),
  zoneChangedAt: timestamp("zone_changed_at", { withTimezone: true, precision: 3 }),
  dailyGoal: integer("daily_goal").notNull().default(30),
  previousGoal: integer("previous_goal").notNull().default(30),
  goalFrom: date("goal_from"),
}, t => [
  check("practice_point_settings_time_zone_check", sql`length(${t.timeZone}) <= 64 AND ${t.timeZone} ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+)*$'`),
  check("practice_point_settings_daily_goal_check", sql`${t.dailyGoal} IN (30, 60, 120)`),
  check("practice_point_settings_previous_goal_check", sql`${t.previousGoal} IN (30, 60, 120)`),
]);
export const practicePointRates = pgTable("practice_point_rate", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requests: integer("requests").notNull(),
}, t => [check("practice_point_rate_requests_check", sql`${t.requests} BETWEEN 1 AND 61`)]);

// Additive 0013, key check widened to the Arena pattern by 0031. SQL owns ancestry/immutability/version and reaction-score guards.
export const communityComments=pgTable('community_comment',{
 id:uuid('id').primaryKey(),problemKey:text('problem_key').notNull(),userId:text('user_id').references(()=>user.id,{onDelete:'set null'}),
 parentId:uuid('parent_id'),requestId:uuid('request_id').notNull(),body:text('body').notNull(),depth:integer('depth').notNull().default(0),
 version:integer('version').notNull().default(1),score:bigint('score',{mode:'number'}).notNull().default(0),
 createdAt:timestamp('created_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),updatedAt:timestamp('updated_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
 editedAt:timestamp('edited_at',{withTimezone:true,precision:3}),deletedAt:timestamp('deleted_at',{withTimezone:true,precision:3}),
 authoredProblemId:uuid('authored_problem_id').generatedAlwaysAs(sql`CASE WHEN problem_key LIKE 'authored:%' THEN substring(problem_key FROM 10)::uuid END`).references(()=>authoredProblems.id,{onDelete:'restrict'}),
},t=>[unique().on(t.userId,t.requestId),unique().on(t.problemKey,t.id),foreignKey({columns:[t.problemKey,t.parentId],foreignColumns:[t.problemKey,t.id]}).onDelete('restrict'),index('community_comment_newest_idx').on(t.problemKey,t.parentId,t.createdAt.desc(),t.id.desc()),index('community_comment_top_idx').on(t.problemKey,t.parentId,t.score.desc(),t.createdAt.desc(),t.id.desc()),index('community_comment_authored_idx').on(t.authoredProblemId).where(sql`${t.authoredProblemId} IS NOT NULL`),check('community_comment_depth_check',sql`${t.depth} BETWEEN 0 AND 64`),check('community_comment_version_check',sql`${t.version}>0`),check('community_comment_score_check',sql`${t.score}>=0`),check('community_comment_key_check',sql`${t.problemKey} ~ '^authored:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR ${t.problemKey} ~ '^arena:arena-[a-z0-9]+(-[a-z0-9]+)*$'`),check('community_comment_check',sql`(${t.deletedAt} IS NULL AND char_length(${t.body}) BETWEEN 1 AND 2000 AND octet_length(${t.body})<=8000) OR (${t.deletedAt} IS NOT NULL AND ${t.body}='')`)]);
export const communityCommentLikes=pgTable('community_comment_like',{
 commentId:uuid('comment_id').notNull().references(()=>communityComments.id,{onDelete:'restrict'}),userId:text('user_id').notNull().references(()=>user.id,{onDelete:'cascade'}),
},t=>[primaryKey({columns:[t.commentId,t.userId]})]);
export const communityCommentLimits=pgTable('community_comment_limit',{
 bucket:text('bucket').primaryKey(),minute:timestamp('minute',{withTimezone:true}).notNull(),requests:integer('requests').notNull(),postMinute:timestamp('post_minute',{withTimezone:true}).notNull(),minutePosts:integer('minute_posts').notNull().default(0),day:date('day').notNull(),posts:integer('posts').notNull().default(0),
},t=>[check('community_comment_limit_requests_check',sql`${t.requests} BETWEEN 1 AND 121`),check('community_comment_limit_minute_posts_check',sql`${t.minutePosts} BETWEEN 0 AND 7`),check('community_comment_limit_posts_check',sql`${t.posts} BETWEEN 0 AND 51`)]);
export const communityCommentSpam=pgTable('community_comment_spam',{
 userId:text('user_id').notNull().references(()=>user.id,{onDelete:'cascade'}),bodyHash:text('body_hash').notNull(),lastPost:timestamp('last_post',{withTimezone:true}).notNull(),
},t=>[primaryKey({columns:[t.userId,t.bodyHash]}),check('community_comment_spam_body_hash_check',sql`${t.bodyHash} ~ '^[0-9a-f]{64}$'`)]);

// Additive 0014. SQL routines own moderation decisions/evidence/audit writes.
export const communityCommentReviews=pgTable('community_comment_review',{
 commentId:uuid('comment_id').primaryKey().references(()=>communityComments.id,{onDelete:'restrict'}),contentVersion:integer('content_version').notNull(),version:integer('version').notNull().default(1),state:text('state').notNull(),restricted:boolean('restricted').notNull(),codes:text('codes').array().notNull().default(sql`'{}'::text[]`),policyVersion:text('policy_version').notNull().default('unreviewed'),reviewerId:text('reviewer_id'),reason:text('reason').notNull().default(''),updatedAt:timestamp('updated_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[index('community_comment_review_queue').on(t.state,t.commentId),check('community_comment_review_state_check',sql`${t.state} IN ('visible','held','hidden')`),check('community_comment_review_content_version_check',sql`${t.contentVersion}>0`),check('community_comment_review_version_check',sql`${t.version}>0`),check('community_comment_review_codes_check',sql`cardinality(${t.codes})<=10`),check('community_comment_review_reason_check',sql`length(${t.reason})<=1000`)]);
export const communityCommentEvidence=pgTable('community_comment_evidence',{
 commentId:uuid('comment_id').notNull().references(()=>communityComments.id,{onDelete:'restrict'}),contentVersion:integer('content_version').notNull(),body:text('body').notNull(),deleted:boolean('deleted').notNull(),createdAt:timestamp('created_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[primaryKey({columns:[t.commentId,t.contentVersion]}),check('community_comment_evidence_body_check',sql`length(${t.body})<=2000 AND octet_length(${t.body})<=8000`)]);
export const communityThreadLocks=pgTable('community_thread_lock',{
 rootId:uuid('root_id').primaryKey().references(()=>communityComments.id,{onDelete:'restrict'}),problemKey:text('problem_key').notNull(),locked:boolean('locked').notNull(),version:integer('version').notNull(),actorId:text('actor_id').notNull(),reason:text('reason').notNull(),updatedAt:timestamp('updated_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[foreignKey({columns:[t.problemKey,t.rootId],foreignColumns:[communityComments.problemKey,communityComments.id]}),check('community_thread_lock_version_check',sql`${t.version}>0`),check('community_thread_lock_reason_check',sql`length(${t.reason}) BETWEEN 1 AND 1000`)]);
export const communityReports=pgTable('community_report',{
 id:uuid('id').primaryKey(),reporterId:text('reporter_id').references(()=>user.id,{onDelete:'set null'}),requestId:uuid('request_id').notNull(),subject:jsonb('subject').notNull(),subjectKey:text('subject_key').notNull(),reason:text('reason').notNull(),details:text('details').notNull(),requestHash:text('request_hash').notNull(),state:text('state').notNull().default('open'),version:integer('version').notNull().default(1),resolution:text('resolution').notNull().default(''),createdAt:timestamp('created_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),updatedAt:timestamp('updated_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[unique().on(t.reporterId,t.requestId),uniqueIndex('community_report_active').on(t.reporterId,t.subjectKey).where(sql`${t.state} IN ('open','triaged')`),index('community_report_queue').on(t.state,t.id),index('community_report_owner').on(t.reporterId,t.id),check('community_report_subject_check',sql`jsonb_typeof(${t.subject})='object' AND octet_length(${t.subject}::text)<=2048`),check('community_report_state_check',sql`${t.state} IN ('open','triaged','dismissed','actioned')`),check('community_report_reason_check',sql`${t.reason} IN ('abuse','hate','threat','spam','privacy','rights','other')`),check('community_report_version_check',sql`${t.version}>0`),check('community_report_details_check',sql`length(${t.details})<=1000`),check('community_report_request_hash_check',sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),check('community_report_resolution_check',sql`length(${t.resolution})<=1000`)]);
export const communityModerationAppeals=pgTable('community_moderation_appeal',{
 id:uuid('id').primaryKey(),userId:text('user_id').references(()=>user.id,{onDelete:'set null'}),requestId:uuid('request_id').notNull(),commentId:uuid('comment_id').notNull().references(()=>communityComments.id),contentVersion:integer('content_version').notNull(),reviewVersion:integer('review_version').notNull(),reason:text('reason').notNull(),state:text('state').notNull().default('open'),version:integer('version').notNull().default(1),resolution:text('resolution').notNull().default(''),createdAt:timestamp('created_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),updatedAt:timestamp('updated_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[unique().on(t.userId,t.requestId),unique().on(t.commentId,t.contentVersion,t.reviewVersion),index('community_appeal_queue').on(t.state,t.id),index('community_appeal_owner').on(t.userId,t.id),check('community_moderation_appeal_state_check',sql`${t.state} IN ('open','accepted','rejected')`),check('community_moderation_appeal_version_check',sql`${t.version}>0`),check('community_moderation_appeal_reason_check',sql`length(${t.reason}) BETWEEN 1 AND 1000`),check('community_moderation_appeal_resolution_check',sql`length(${t.resolution})<=1000`)]);
export const communityModerationAudit=pgTable('community_moderation_audit',{
 id:bigint('id',{mode:'number'}).primaryKey().generatedAlwaysAsIdentity(),actorId:text('actor_id'),action:text('action').notNull(),target:text('target').notNull(),version:integer('version').notNull(),reason:text('reason').notNull(),data:jsonb('data').notNull(),createdAt:timestamp('created_at',{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[index('community_moderation_audit_target').on(t.target,t.id.desc()),check('community_moderation_audit_reason_check',sql`length(${t.reason})<=1000`),check('community_moderation_audit_data_check',sql`octet_length(${t.data}::text)<=4096`)]);
export const communityModerationLimits=pgTable('community_moderation_limit',{
 bucket:text('bucket').primaryKey(),minute:timestamp('minute',{withTimezone:true}).notNull(),requests:integer('requests').notNull(),day:date('day').notNull(),reports:integer('reports').notNull().default(0),appeals:integer('appeals').notNull().default(0),
},t=>[check('community_moderation_limit_requests_check',sql`${t.requests} BETWEEN 1 AND 121`),check('community_moderation_limit_reports_check',sql`${t.reports} BETWEEN 0 AND 11`),check('community_moderation_limit_appeals_check',sql`${t.appeals} BETWEEN 0 AND 4`)]);
export const communityContentLimits=pgTable('community_content_limit',{
 userId:text('user_id').primaryKey().references(()=>user.id,{onDelete:'cascade'}),day:date('day').notNull(),writes:integer('writes').notNull(),
},t=>[check('community_content_limit_writes_check',sql`${t.writes} BETWEEN 1 AND 101`)]);

// Additive 0017. SQL also enforces immutable attempts and refuses populated DOWN.
export const practiceCheckRate = pgTable("practice_check_rate", {
  userId:text("user_id").primaryKey().references(()=>user.id,{onDelete:"cascade"}),
  windowStart:timestamp("window_start",{withTimezone:true}).notNull(),
  requests:integer("requests").notNull(),submissions:integer("submissions").notNull(),
},t=>[check("practice_check_rate_requests_check",sql`${t.requests} BETWEEN 1 AND 61`),check("practice_check_rate_submissions_check",sql`${t.submissions} BETWEEN 0 AND 21`)]);
export const practiceCheckAttempts = pgTable("practice_check_attempt", {
  id:uuid("id").primaryKey(),userId:text("user_id").notNull().references(()=>user.id,{onDelete:"restrict"}),
  kind:text("kind").$type<"practice"|"arena">().notNull(),problemId:text("problem_id").notNull(),version:text("version").notNull(),
  idempotencyKey:uuid("idempotency_key").notNull(),
  answers:jsonb("answers").$type<import("@/lib/archive-grading-contracts").ArchiveGradeRequest["answers"]>().notNull(),
  results:jsonb("results").$type<import("@/lib/archive-grading-contracts").ArchivePartResult[]>().notNull(),
  createdAt:timestamp("created_at",{withTimezone:true,precision:3}).notNull().default(sql`clock_timestamp()`),
},t=>[
  unique("practice_check_attempt_user_id_idempotency_key_key").on(t.userId,t.idempotencyKey),
  unique("practice_check_attempt_id_user_id_kind_problem_id_version_key").on(t.id,t.userId,t.kind,t.problemId,t.version),
  index("practice_check_owner_time").on(t.userId,t.createdAt.desc(),t.id.desc()),
  index("practice_check_selection").on(t.userId,t.kind,t.problemId,t.version,t.createdAt),
  check("practice_check_attempt_kind_check",sql`${t.kind} IN ('practice','arena')`),
  check("practice_check_attempt_problem_id_check",sql`${t.problemId} ~ '^[a-z]+(-[a-z]+)*$' AND length(${t.problemId})<=100`),
  check("practice_check_attempt_version_check",sql`${t.version} ~ '^[a-f0-9]{64}$'`),
  check("practice_check_attempt_answers_check",sql`jsonb_typeof(${t.answers})='array' AND jsonb_array_length(${t.answers}) BETWEEN 1 AND 64 AND octet_length(${t.answers}::text)<=100000`),
  check("practice_check_attempt_results_check",sql`jsonb_typeof(${t.results})='array' AND jsonb_array_length(${t.results}) BETWEEN 1 AND 64 AND octet_length(${t.results}::text)<=100000`),
]);
export const practiceCheckParts = pgTable("practice_check_part", {
  userId:text("user_id").notNull(),kind:text("kind").$type<"practice"|"arena">().notNull(),problemId:text("problem_id").notNull(),version:text("version").notNull(),
  partId:text("part_id").notNull(),correct:boolean("correct").notNull(),lastAttemptId:uuid("last_attempt_id").notNull(),
  checkedAt:timestamp("checked_at",{withTimezone:true,precision:3}).notNull(),
},t=>[
  primaryKey({columns:[t.userId,t.kind,t.problemId,t.version,t.partId]}),
  foreignKey({columns:[t.lastAttemptId,t.userId,t.kind,t.problemId,t.version],foreignColumns:[practiceCheckAttempts.id,practiceCheckAttempts.userId,practiceCheckAttempts.kind,practiceCheckAttempts.problemId,practiceCheckAttempts.version]}).onDelete("restrict"),
  check("practice_check_part_part_id_check",sql`${t.partId} ~ '^[a-z0-9]+([.-][a-z0-9]+)*$' AND length(${t.partId})<=100`),
]);
