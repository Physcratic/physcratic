import "server-only";
import { createHmac } from "node:crypto";
import type { Pool } from "pg";
import { ForumOverload, type ForumWork } from "./forums-admission";
import { z } from "zod";
import { forumBodyLimit, forumTitleLimit } from "./forums";
import { openCompletionCursor, sealCompletionCursor } from "./opaque-completion-cursor";
import { readRequestBytes, RequestBodyTimeoutError } from "./submission-request";
import { forumContentReview } from "./forums-moderation-policy";
import { trustedCommentIp } from "./community/comments-ip";
import { isAllowedSubmissionOrigin } from "./submission-security";

const uuid = z.uuid();
const category = z.enum(["physics", "olympiad", "general"]);
const filters = z.strictObject({
  category: z.union([category, z.literal("all")]).default("all"),
  sort: z.enum(["new", "top"]).default("new"),
  limit: z.string().regex(/^(?:[1-9]|1[0-9]|2[0-4])$/).transform(Number).default(12),
  after: z.string().min(1).max(500).optional(),
});
const replyPage = filters.pick({ limit: true, after: true }).extend({ parent: uuid.optional() });
const position = z.strictObject({ id: uuid, createdAt: z.iso.datetime({ offset: true }), score: z.number().int().nonnegative().optional() });
const version = z.number().int().min(1).max(2147483646);
const versionOnly = z.strictObject({ version });
const deleteInput = versionOnly.extend({ reviewVersion: version.optional() });
const title = boundedText(forumTitleLimit);
const postBody = boundedText(forumBodyLimit);
const replyBody = boundedText(2000);
const postEdit = versionOnly.extend({ title, body: postBody });
const replyEdit = versionOnly.extend({ body: replyBody });
const postCreate = postEdit.omit({ version: true }).extend({ category, requestId: uuid });
const replyCreate = replyEdit.omit({ version: true }).extend({ parent: uuid.optional(), requestId: uuid });
const vote = z.strictObject({ desired: z.boolean() });

const target = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("post"), postId: uuid }),
  z.strictObject({ kind: z.literal("reply"), postId: uuid, replyId: uuid }),
]);
const moderationFields = z.strictObject({ target, reason: boundedText(1000), revision: version });
const reviewFields = moderationFields.extend({ reviewVersion: version });
const caseFields = reviewFields.extend({ caseId: uuid, caseVersion: version });
const moderationInput = z.discriminatedUnion("op", [
  moderationFields.extend({ op: z.literal("report"), requestId: uuid }),
  reviewFields.extend({ op: z.literal("appeal"), requestId: uuid }),
  reviewFields.extend({ op: z.literal("review"), decision: z.enum(["held", "hidden", "visible"]) }),
  caseFields.extend({ op: z.literal("resolve-report"), decision: z.enum(["dismissed", "actioned"]) }),
  caseFields.extend({ op: z.literal("resolve-appeal"), decision: z.enum(["accepted", "rejected"]) }),
  caseFields.extend({ op: z.literal("close-stale"), currentRevision: version, currentReviewVersion: version }),
  moderationFields.extend({ op: z.literal("lock"), reviewVersion: z.number().int().min(0).max(2147483646), decision: z.enum(["locked", "open"]) }),
]);

const moderationFilters = z.strictObject({
  scope: z.enum(["mine", "staff"]),
  caseAfter: filters.shape.after,
  restrictedAfter: filters.shape.after,
});
const restrictedPosition = z.tuple([uuid, uuid.nullable()]);
const moderationPageSize = 24;

function boundedText(limit: number) {
  return z.string().trim().min(1).refine(value => value.isWellFormed() && !value.includes("\0") && Array.from(value).length <= limit);
}

export const forumRuntimeRoutines = {
  feed: "text,text,integer,integer,timestamptz,uuid",
  thread: "uuid",
  replies: "uuid,uuid,integer,timestamptz,uuid",
  viewer: "text,uuid,uuid",
  create_post: "text,uuid,text,text,text,jsonb,text",
  create_reply: "text,uuid,uuid,uuid,text,jsonb,text",
  change_post: "text,uuid,integer,text,text,jsonb,text,integer",
  change_reply: "text,uuid,uuid,integer,text,jsonb,text,integer",
  set_vote: "text,uuid,uuid,boolean,text",
  moderation_read: "text,boolean,uuid,uuid,uuid",
  moderation_write: "text,text,jsonb",
} as const;
type Query = keyof typeof forumRuntimeRoutines;
export type ForumSession = { id: string; emailVerified?: boolean; sessionId?: string; sessionToken?: string };
export type ForumAuthorizedQuery = (operation: Query, args: unknown[], session: ForumSession) => Promise<unknown>;
type FeedRow = { id: string; createdAt: string; score: number };
type ReplyRow = { id: string; positionCreatedAt: string; createdAt: string | null };
type Options = {
  pool: Pick<Pool, "query">;
  user: (request: Request) => Promise<ForumSession | null | undefined>;
  origin: string;
  cursorSecret: string;
  schema?: "forum_fixture" | "forum_persistence";
  writes?: boolean;
  ip?: (request: Request) => string;
  admit?: (kind: ForumWork, network: string | null, actor: string | null) => Promise<void>;
  work?: <T>(kind: ForumWork, query: (client: Pick<Pool, "query">) => Promise<T>) => Promise<T>;
} & (
  | { authorize: ForumAuthorizedQuery; admitAccount: (kind: "private" | "mutation", session: ForumSession) => Promise<void> }
  | { authorize?: undefined; admitAccount?: undefined }
);

class ForumResponseError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function response(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

function readPosition(secret: string, scope: string[], after?: string) {
  if (!after) return null;
  return position.parse(openCompletionCursor(secret, "pc2", scope, after));
}

function page<Row, Visible>(rows: Row[], limit: number, next: (last: Row) => string, project: (row: Row) => Visible) {
  const selected = rows.slice(0, limit);
  return { items: selected.map(project), nextCursor: rows.length > limit ? next(selected.at(-1)!) : null };
}

function unavailable(): never {
  throw new ForumResponseError(404, "Forum content is unavailable.");
}

const route = /^\/api\/forums(?:\/([0-9a-f-]{36})(?:\/(replies)(?:\/([0-9a-f-]{36}))?)?(?:\/(viewer|vote))?)?$/;

// This opaque match value identifies the account the page was opened under.
export function forumAccountMatch(secret: string, userId: string, sessionId?: string) {
  return createHmac("sha256", secret).update("forums-account:")
    .update(JSON.stringify([userId, sessionId ?? null])).digest("base64url");
}

// The built loopback App Router and fixture harness supply the restricted LOGIN and session binding.
export function createForumPersistenceApi({ pool, user, origin, cursorSecret, schema = "forum_fixture", writes = false, ip = trustedCommentIp, admit, work, authorize, admitAccount }: Options) {
  const query = async <Result>(operation: Query, args: unknown[], actor?: ForumSession): Promise<Result> => {
    if (actor && authorize) return await authorize(operation, args, actor) as Result;
    if (actor) args = [actor.id, ...args];
    const parameters = args.map((_, index) => "$" + (index + 1)).join(",");
    const config = { text: `SELECT ${schema}.${operation}(${parameters}) AS value`, values: args, query_timeout: 6000 };
    const kind: ForumWork = operation === "viewer" || operation === "moderation_read" ? "private"
      : operation === "feed" || operation === "thread" || operation === "replies" ? "public" : "mutation";
    const execute = (db: Pick<Pool, "query">) => db.query<{ value: Result }>(config);
    const result = await (work ? work(kind, execute) : execute(pool));
    return result.rows[0].value;
  };
  const accountAdmission = admitAccount ?? ((kind, actor) => admit?.(kind, null, actor.id));
  const cursor = (scope: string[], value: z.infer<typeof position>) => sealCompletionCursor(cursorSecret, "pc2", scope, value);
  const session = async (request: Request) => {
    const viewer = await user(request);
    if (!viewer) throw new ForumResponseError(401, "Sign in to continue.");
    if (request.headers.get("x-community-account") !== forumAccountMatch(cursorSecret, viewer.id, viewer.sessionId))
      throw new ForumResponseError(409, "Your account changed. Reload before continuing.");
    return viewer;
  };

  return async (request: Request) => {
    try {
      if (request.method !== "GET" && !writes) throw new ForumResponseError(503, "Forum writes are unavailable.");
      if (request.url.length > 2048) throw new ForumResponseError(400, "Invalid forum request.");
      const url = new URL(request.url);
      if (url.pathname === "/api/forums/session" && request.method === "GET" && !url.search) {
        await admit?.("private", ip(request), null);
        const viewer = await user(request);
        if (!viewer?.sessionId || viewer.sessionId !== request.headers.get("x-forum-session"))
          throw new ForumResponseError(409, "Your account changed. Reload before continuing.");
        if (viewer.emailVerified) await accountAdmission("private", viewer);
        return response({ accountMatch: viewer.emailVerified ? forumAccountMatch(cursorSecret, viewer.id, viewer.sessionId) : null });
      }
      const moderation = url.pathname === "/api/forums/moderation";
      const match = route.exec(url.pathname);
      if (!match && !moderation) return unavailable();
      const [, rawPost, replies, rawReply, action] = match ?? [];
      if ((rawPost && !uuid.safeParse(rawPost).success) ||
          (rawReply && !uuid.safeParse(rawReply).success) || (action && replies && !rawReply)) return unavailable();
      const root = rawPost?.toLowerCase() ?? null;
      const item = rawReply?.toLowerCase() ?? null;
      const queryArgs = Object.fromEntries(url.searchParams);
      if (url.searchParams.size !== Object.keys(queryArgs).length) throw new ForumResponseError(400, "Invalid forum request.");
      const { method } = request;

      if (method === "GET") {
        await admit?.(moderation || action === "viewer" ? "private" : "public", ip(request), null);
        if (moderation) {
          const { scope, caseAfter, restrictedAfter } = moderationFilters.parse(queryArgs);
          const actor = await session(request);
          if (!actor.emailVerified) throw new ForumResponseError(403, "Verify your email to continue.");
          await accountAdmission("private", actor);
          const caseScope = ["forums-test-moderation-cases", actor.id, scope];
          const restrictedScope = ["forums-test-moderation-restricted", actor.id, scope];
          const casePosition = caseAfter ? uuid.parse(openCompletionCursor(cursorSecret, "pc2", caseScope, caseAfter)) : null;
          const [postPosition, replyPosition] = restrictedAfter
            ? restrictedPosition.parse(openCompletionCursor(cursorSecret, "pc2", restrictedScope, restrictedAfter))
            : [null, null];
          const result = await query<{ role: string | null; cases: { id: string }[]; held: { postId: string; replyId: string | null }[] }>(
            "moderation_read", [scope === "staff", casePosition, postPosition, replyPosition], actor);
          const cases = page(result.cases, moderationPageSize, row => sealCompletionCursor(cursorSecret, "pc2", caseScope, row.id), row => row);
          const restricted = page(result.held, moderationPageSize,
            row => sealCompletionCursor(cursorSecret, "pc2", restrictedScope, [row.postId, row.replyId]), row => row);
          return response({ role: result.role, cases: cases.items, caseNext: cases.nextCursor,
            held: restricted.items, restrictedNext: restricted.nextCursor });
        }
        if (!root) {
          const { category, sort, limit, after } = filters.parse(queryArgs);
          const scope = ["forums-test-feed", category, sort];
          const last = readPosition(cursorSecret, scope, after);
          const rows = await query<FeedRow[]>("feed", [category, sort, limit + 1, last?.score ?? null, last?.createdAt ?? null, last?.id ?? null]);
          return response(page(rows, limit, row => cursor(scope, { id: row.id, createdAt: row.createdAt, ...(sort === "top" && { score: row.score }) }), row => row));
        }
        if (replies && !item) {
          const { limit, parent, after } = replyPage.parse(queryArgs);
          const parentId = parent?.toLowerCase() ?? null;
          const scope = ["forums-test-replies", root, parentId ?? "root"];
          const last = readPosition(cursorSecret, scope, after);
          const rows = await query<ReplyRow[] | null>("replies", [root, parentId, limit + 1, last?.createdAt ?? null, last?.id ?? null]);
          if (!rows) return unavailable();
          return response(page(rows, limit, row => cursor(scope, { id: row.id, createdAt: row.positionCreatedAt }),
            ({ positionCreatedAt: _, ...publicRow }) => publicRow));
        }
        if (url.search) throw new ForumResponseError(400, "Invalid forum request.");
        if (action === "viewer") {
          const viewer = await session(request);
          if (viewer.emailVerified) await accountAdmission("private", viewer);
          const row = await query("viewer", [root, item], viewer);
          return row ? response(row) : unavailable();
        }
        if (!action && !item) {
          const row = await query("thread", [root]);
          return row ? response(row) : unavailable();
        }
        throw new ForumResponseError(405, "Method not allowed.");
      }

      const caseAction = moderation && method === "POST";
      const create = !moderation && method === "POST" && !action && (!root || (replies && !item));
      const change = (method === "PATCH" || method === "DELETE") && !action && root && (!replies || item);
      const voting = method === "PUT" && action === "vote";
      if (!create && !change && !voting && !caseAction) throw new ForumResponseError(405, "Method not allowed.");
      if (url.search) throw new ForumResponseError(400, "Invalid forum request.");
      if (!isAllowedSubmissionOrigin(request, [origin])) throw new ForumResponseError(403, "Request not permitted.");
      const address = ip(request);
      await admit?.("mutation", address, null);
      const actor = await session(request);
      if (!actor.emailVerified) throw new ForumResponseError(403, "Verify your email to continue.");
      await accountAdmission("mutation", actor);
      if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
        throw new ForumResponseError(415, "Send JSON.");
      const bytes = await readRequestBytes(request, 52000, 5000);
      const input: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (caseAction) {
        const { target, ...data } = moderationInput.parse(input);
        if (data.op === "lock" && target.kind !== "post") throw new ForumResponseError(400, "Select a thread.");
        return response(await query("moderation_write", [address, { ...data, ...target }], actor));
      }
      if (create && !root) {
        const data = postCreate.parse(input);
        const review = forumContentReview(data.title, data.body);
        return response({ id: await query("create_post", [data.requestId, data.category, data.title, data.body, review, address], actor),
          ...(review.state === "held" && { held: true }) });
      }
      if (create) {
        const data = replyCreate.parse(input);
        const review = forumContentReview(null, data.body);
        return response({ id: await query("create_reply", [data.requestId, root, data.parent ?? null, data.body, review, address], actor),
          ...(review.state === "held" && { held: true }) });
      }
      if (voting) {
        const data = vote.parse(input);
        return response({ score: await query("set_vote", [root, item, data.desired, address], actor) });
      }
      if (method === "DELETE") {
        const data = deleteInput.parse(input);
        return response({ version: item
          ? await query("change_reply", [root, item, data.version, null, null, address, data.reviewVersion ?? null], actor)
          : await query("change_post", [root, data.version, null, null, null, address, data.reviewVersion ?? null], actor) });
      }
      if (item) {
        const data = replyEdit.parse(input);
        return response({ version: await query("change_reply", [root, item, data.version, data.body, forumContentReview(null, data.body), address], actor) });
      }
      const data = postEdit.parse(input);
      return response({ version: await query("change_post", [root, data.version, data.title, data.body, forumContentReview(data.title, data.body), address], actor) });
    } catch (error) {
      if (error instanceof ForumOverload) {
        if (error.retryAfter === undefined) return response({ error: "Forums are temporarily unavailable." }, 503);
        const limited = response({ error: "Too many forum requests. Try again shortly." }, 429);
        limited.headers.set("Retry-After", String(error.retryAfter));
        return limited;
      }
      if (error instanceof ForumResponseError) return response({ error: error.message }, error.status);
      if (error instanceof RangeError) return response({ error: "Forum request is too large." }, 413);
      if (error instanceof RequestBodyTimeoutError) return response({ error: "Forum request timed out." }, 408);
      if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError)
        return response({ error: "Invalid forum request." }, 400);
      const code = (error as { code?: unknown })?.code;
      if (code === "P0002") return response({ error: "Forum content is unavailable." }, 404);
      if (code === "42501") return response({ error: "Request not permitted." }, 403);
      if (code === "P0409") return response({ error: "Forum content changed or the thread is closed. Reload and try again." }, 409);
      if (code === "23514") return response({ error: "Forum action is invalid." }, 400);
      if (code === "23505") return response({ error: "An active case already exists for this revision." }, 409);
      if (code === "P0422") return response({ error: "This text cannot be posted." }, 422);
      if (code === "P0429") {
        const limited = response({ error: "Too many forum actions. Try again shortly." }, 429);
        limited.headers.set("Retry-After", "60");
        return limited;
      }
      if (code === "57014") return response({ error: "Forum database request timed out. Check your changes before trying again." }, 503);
      return response({ error: "Forums are temporarily unavailable." }, 503);
    }
  };
}
