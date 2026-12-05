import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { archiveProgress } from "@/lib/db/schema";
import { iphoSubproblems } from "@/lib/ipho-archive";
import { corpusProblems } from "@/lib/corpus-pilot";

const allowedTaskIds = new Set([
  ...iphoSubproblems.map((task) => task.id),
  ...corpusProblems.flatMap((problem) =>
    problem.parts.map((part) => `${problem.id}:${part.id}`),
  ),
]);
import { readSubmissionJson } from "@/lib/submission-request";
import { archiveProgressBodyError, archiveProgressInputError, archiveProgressSchema } from "@/lib/archive-progress-input";
import {
  isSubmissionOrigin,
  submissionError,
  submissionUser,
} from "@/lib/submission-server";

export const runtime = "nodejs";
const privateHeaders = { "Cache-Control": "private, no-store", Vary: "Cookie, X-Practice-Account", "X-Content-Type-Options": "nosniff" };
function accountChanged(request: Request, userId: string) {
  return request.headers.get("x-practice-account") === userId ? null : Response.json(
    { error: "Copy any unsaved notes, then reload to confirm your account." },
    { status: 409, headers: privateHeaders },
  );
}
export async function GET(request: Request) {
  try {
    const user = await submissionUser(request);
    if (!user) return submissionError("Sign in to view archive progress.", 401);
    const changed = accountChanged(request, user.id);
    if (changed) return changed;
    const progress = await db
      .select({
        taskId: archiveProgress.taskId,
        notes: archiveProgress.notes,
        answer: archiveProgress.answer,
        reviewed: archiveProgress.reviewed,
      })
      .from(archiveProgress)
      .where(eq(archiveProgress.userId, user.id));
    return Response.json(
      { progress },
      { headers: privateHeaders },
    );
  } catch {
    return submissionError(
      "Archive progress could not be loaded. Please retry.",
      503,
    );
  }
}
export async function POST(request: Request) {
  try {
    if (!isSubmissionOrigin(request))
      return submissionError("Request origin rejected.", 403);
    const user = await submissionUser(request);
    if (!user) return submissionError("Sign in to save archive progress.", 401);
    const changed = accountChanged(request, user.id);
    if (changed) return changed;
    let body: unknown;
    try {
      body = await readSubmissionJson(request);
    } catch (reason) {
      const failed = archiveProgressBodyError(reason);
      return submissionError(failed.error, failed.status);
    }
    const rejected = archiveProgressInputError(body, (taskId) => allowedTaskIds.has(taskId));
    if (rejected) return submissionError(rejected, 400);
    const parsed = archiveProgressSchema.parse(body);
    await db
      .insert(archiveProgress)
      .values({ ...parsed, userId: user.id })
      .onConflictDoUpdate({
        target: [archiveProgress.userId, archiveProgress.taskId],
        set: {
          notes: parsed.notes,
          answer: parsed.answer,
          reviewed: parsed.reviewed,
          updatedAt: new Date(),
        },
      });
    return Response.json(
      { saved: true },
      { headers: privateHeaders },
    );
  } catch {
    return submissionError(
      "Archive progress could not be confirmed. Keep your notes and retry.",
      503,
    );
  }
}
