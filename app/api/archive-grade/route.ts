import { handleArchiveGrade, archiveTrustedOrigins } from "@/lib/archive-grading-request";
import { createSharedBucketWarner, sharedArchiveClient } from "@/lib/archive-grade-rate-limit";
import { trustedCommentIp } from "@/lib/community/comments-ip";

export const runtime = "nodejs";
const warnSharedBucket = createSharedBucketWarner();
// The client key is read here, outside the grading code, which must not import any network module.
export async function POST(request: Request) {
  const client = trustedCommentIp(request);
  // In production every request should carry a trusted address. Without one (VERCEL not 1, no auth secret or a
  // malformed forwarded header) all such clients share one bucket, so say so in the logs, once a minute at most.
  if (client === sharedArchiveClient && process.env.NODE_ENV === "production") warnSharedBucket();
  return handleArchiveGrade(request, archiveTrustedOrigins(), undefined, client);
}
