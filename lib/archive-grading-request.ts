import "server-only";
import { gradeArchiveAnswers, ArchiveGradeRequestError } from "./archive-grading";
import { isAllowedSubmissionOrigin } from "./submission-security";
import { readSubmissionJson, RequestBodyTimeoutError } from "./submission-request";
import { createArchiveGradeLimiter, sharedArchiveClient, type ArchiveGradeLimiter } from "./archive-grade-rate-limit";

export function archiveTrustedOrigins() {
  return [process.env.NEXT_PUBLIC_SITE_URL, process.env.BETTER_AUTH_URL,
    ...(process.env.NODE_ENV === "development" ? ["http://localhost:3000", process.env.V0_RUNTIME_URL, process.env.V0_DEV_APP_URL, process.env.V0_BUILD_URL, process.env.V0_SANDBOX_URL] : []),
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`] : []),
  ];
}
/** Nothing is saved by this route, so none of these mention saving. */
export const archiveRequestMessages = {
  reload: "Reload the page and try again.",
  tooLarge: "That's too much to check at once. Shorten your answers.",
  slow: "That took too long to send. Check again.",
  unavailable: "The checker isn't working right now. Your answers are still here. Try again in a minute.",
  tooMany: "Too many checks in a short time. Your answers are still here. Wait a minute, then check again.",
} as const;
/** One limiter per server instance. The route keys it by the keyed hash of the platform address the discussion limits use. */
const archiveGradeLimiter = createArchiveGradeLimiter();
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store", "Vary": "Origin" } });
}
export async function handleArchiveGrade(request: Request, trustedOrigins = archiveTrustedOrigins(), limiter: ArchiveGradeLimiter = archiveGradeLimiter, client = sharedArchiveClient) {
  if (!isAllowedSubmissionOrigin(request, trustedOrigins)) return json({ error: archiveRequestMessages.reload }, 403);
  const allowance = limiter.take(client);
  if (!allowance.allowed) {
    const response = json({ error: archiveRequestMessages.tooMany }, 429);
    response.headers.set("Retry-After", String(allowance.retryAfterSeconds));
    return response;
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return json({ error: archiveRequestMessages.reload }, 415);
  if (Number(request.headers.get("content-length")) > 65536) return json({ error: archiveRequestMessages.tooLarge }, 413);
  try {
    return json(gradeArchiveAnswers(await readSubmissionJson(request, 65536)));
  } catch (reason) {
    if (reason instanceof ArchiveGradeRequestError) return json({ error: reason.message }, reason.status);
    if (reason instanceof RangeError) return json({ error: archiveRequestMessages.tooLarge }, 413);
    if (reason instanceof RequestBodyTimeoutError) return json({ error: archiveRequestMessages.slow }, 408);
    if (reason instanceof SyntaxError || reason instanceof TypeError) return json({ error: archiveRequestMessages.reload }, 400);
    return json({ error: archiveRequestMessages.unavailable }, 503);
  }
}
