import { competitionRelease, competitionUnavailable } from "@/lib/competition-release";
import { contestIdSchema } from "@/lib/contest-contracts";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const release = competitionRelease();
  if (!release.discovery) return competitionUnavailable();
  const { contestHandler } = await import("@/lib/contest-http");
  const { getContestRoom } = await import("@/lib/contest-server");
  const { submissionUser } = await import("@/lib/submission-server");
  return contestHandler(async () => {
    const room = await getContestRoom(
      contestIdSchema.parse((await params).id),
      await submissionUser(request),
    );
    return { ...room, canJoin: release.participation && room.canJoin, participationPaused: !release.participation };
  });
}
