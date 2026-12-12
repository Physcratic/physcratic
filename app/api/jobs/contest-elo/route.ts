import { handleScheduledElo } from "@/lib/contest-elo-job";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export function GET(request: Request) {
  return handleScheduledElo(request, async () => {
    const [{ db }, { reconcileEndedArenaElo }] = await Promise.all([
      import("@/lib/db"), import("@/lib/contest-elo-server"),
    ]);
    return reconcileEndedArenaElo(db, { scheduled: true });
  }, metric => console.info(JSON.stringify(metric)));
}

// Do not allow Next's automatic HEAD handling to run a maintenance job.
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
}
