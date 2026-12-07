import { handleArchiveGrade, archiveTrustedOrigins } from "@/lib/archive-grading-request";
import { trustedCommentIp } from "@/lib/community/comments-ip";

export const runtime = "nodejs";
// The client key is read here, outside the grading code, which must not import any network module.
export async function POST(request: Request) {
  return handleArchiveGrade(request, archiveTrustedOrigins(), undefined, trustedCommentIp(request));
}
