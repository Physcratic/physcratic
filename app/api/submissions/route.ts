import { randomUUID } from "node:crypto";
import { checkAndRateSubmission, getSubmissionAssessment } from "@/lib/individual-rating-server";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { individualRatingEvents, solutionAttempts, solutionChecks, solutionEvidence } from "@/lib/db/schema";
import { solutionSubmissionSchema } from "@/lib/solution-grading";
import { submissionIssueMessage } from "@/lib/submission-issue";
import { evidenceMatches } from "@/lib/submission-security";
import { getSubmissionSource } from "@/lib/submission-source";
import { readSubmissionJson, RequestBodyTimeoutError } from "@/lib/submission-request";
import { isSubmissionOrigin, submissionError, submissionUser } from "@/lib/submission-server";
import { dashboardAccountMatches } from "@/lib/dashboard-practice";

export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const user = await submissionUser(request);
    if (!user) return submissionError("Sign in to view saved attempts.", 401);
    const attempts = await db.select({ id: solutionAttempts.id, problemId: solutionAttempts.problemId, partId: solutionAttempts.partId, payload: solutionAttempts.payload, status: solutionAttempts.status, createdAt: solutionAttempts.createdAt, check: { matched: solutionChecks.matched, awardedPoints: solutionChecks.awardedPoints, maxPoints: solutionChecks.maxPoints }, ratingEvent: { rating: individualRatingEvents.afterRating, change: individualRatingEvents.change } }).from(solutionAttempts).leftJoin(solutionChecks, and(eq(solutionChecks.attemptId, solutionAttempts.id), eq(solutionChecks.userId, user.id))).leftJoin(individualRatingEvents, and(eq(individualRatingEvents.attemptId, solutionAttempts.id), eq(individualRatingEvents.userId, user.id))).where(eq(solutionAttempts.userId, user.id)).orderBy(desc(solutionAttempts.createdAt)).limit(50);
    return Response.json({ attempts }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return submissionError("Saved attempts are temporarily unavailable.", 503);
  }
}
export async function POST(request: Request) {
  try {
    if (!isSubmissionOrigin(request)) return submissionError("Request origin rejected.", 403);
    const user = await submissionUser(request);
    if (!user) return submissionError("Sign in to save your attempt.", 401);
    if (!dashboardAccountMatches(request, user.id)) return submissionError("The account changed. Return to the account that wrote this attempt before retrying.", 409);
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return submissionError("Send a JSON submission.", 415);
    let input: unknown;
    try {
      input = await readSubmissionJson(request);
    } catch (error) {
      if (error instanceof RangeError) return submissionError("Submission is too large.", 413);
      if (error instanceof RequestBodyTimeoutError) return submissionError("Submission upload timed out.", 408);
      return submissionError("Invalid submission JSON.", 400);
    }
    const parsed = solutionSubmissionSchema.safeParse(input);
    if (!parsed.success) {
      // The detail is for the server log. Field paths and issue codes only, never the student's text.
      console.warn("submission rejected by validation", parsed.error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code })));
      return submissionError(submissionIssueMessage(parsed.error.issues), 400);
    }
    const submission = parsed.data;
    const existing = await db.select().from(solutionAttempts).where(and(eq(solutionAttempts.userId, user.id), eq(solutionAttempts.idempotencyKey, submission.idempotencyKey))).limit(1);
    if (existing.length) {
      if (JSON.stringify(solutionSubmissionSchema.parse(existing[0].payload)) !== JSON.stringify(submission)) return submissionError("This submission key was already used for different work. Start a new attempt.", 409);
      return Response.json({ id: existing[0].id, status: existing[0].status, ...await getSubmissionAssessment(user.id, existing[0].id) }, { headers: { "Cache-Control": "no-store" } });
    }
    const source = await getSubmissionSource(submission.problemId);
    if (!source) return submissionError("Unknown archive problem.", 400);
    if (source.problemVersion !== submission.problemVersion) return submissionError("The source version changed. Reload the problem before saving.", 409);
    if (submission.evidence.length) {
      const files = await db.select().from(solutionEvidence).where(and(eq(solutionEvidence.userId, user.id), inArray(solutionEvidence.id, submission.evidence.map((item) => item.id))));
      if (files.length !== submission.evidence.length || submission.evidence.some((item) => !files.some((file) => evidenceMatches(item, file)))) return submissionError("An attachment does not belong to this account or its metadata changed.", 400);
    }
    const result = await db.transaction(async (transaction) => {
      const lock = await transaction.execute<{ acquired: boolean }>(sql`select pg_try_advisory_xact_lock(hashtextextended(${`submissions:${user.id}`}, 0)) as acquired`);
      if (!lock.rows[0]?.acquired) return submissionError("Another attempt is being saved. Please retry.", 429);
      const [usage] = await transaction.select({ total: count() }).from(solutionAttempts).where(and(eq(solutionAttempts.userId, user.id), gte(solutionAttempts.createdAt, new Date(Date.now() - 86400000))));
      if (usage.total >= 100) return submissionError("Daily submission limit reached. Try again tomorrow.", 429);
      const [created] = await transaction.insert(solutionAttempts).values({ id: randomUUID(), userId: user.id, problemId: submission.problemId, problemVersion: submission.problemVersion, partId: submission.partId, payload: submission, status: "awaiting-reference", idempotencyKey: submission.idempotencyKey }).onConflictDoNothing().returning({ id: solutionAttempts.id, status: solutionAttempts.status });
      if (!created) return submissionError("A simultaneous submission was saved. Retry to recover it.", 409);
      await checkAndRateSubmission(transaction, user.id, created.id, submission);
      return created;
    });
    if (result instanceof Response) return result;
    return Response.json({ ...result, ...await getSubmissionAssessment(user.id, result.id) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const cause = error instanceof Error ? error.cause as { code?: string; constraint?: string; message?: string } | undefined : undefined;
    console.error("Solution submission failed", { code: cause?.code, constraint: cause?.constraint });
    return submissionError("Your attempt could not be saved. Your work is unchanged. Please retry.", 503);
  }
}
