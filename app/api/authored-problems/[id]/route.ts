import { problemAuthoringApi } from "@/lib/problem-authoring-server";
import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { z } from "zod";

// Rechecks from an already open reader must use the same visibility verdict as HTML and Flight.
async function currentProblem(id: string) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return Response.json({ error: "Check the problem input." }, { status: 400, headers });
  try {
    const { readAuthoredPublication } = await import("@/lib/authored-discovery-server");
    const result = await readAuthoredPublication((await import("@/lib/db")).pool, parsed.data.toLowerCase());
    if (result.kind === "public") return Response.json(result.revision, { headers });
    if (result.kind === "absent") return Response.json({ error: "Problem not found." }, { status: 404, headers });
  } catch { /* Return the same sanitized failure if pool loading fails. */ }
  return Response.json({ error: "The problem is temporarily unavailable." }, { status: 503, headers });
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const response = await (authoredSeoEnabled() ? currentProblem(id) : problemAuthoringApi("public", request, id));
  if (response.ok)
    response.headers.set(
      "Link",
      `</api/authored-problems/${id.toLowerCase()}/submission-info>; rel="submission-info"; type="application/json"`,
    );
  return response;
}
