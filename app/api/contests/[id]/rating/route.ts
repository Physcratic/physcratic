import { competitionRelease, competitionUnavailable } from "@/lib/competition-release";
import { z } from "zod";
import { contestIdSchema } from "@/lib/contest-contracts";

export const runtime = "nodejs";

const input = z.strictObject({ action: z.enum(["finalize", "exclude"]) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const release = competitionRelease();
  if (!release.discovery) return competitionUnavailable();
  const { contestHandler, contestJson, contestUser } = await import("@/lib/contest-http");
  const { finalizeArenaElo } = await import("@/lib/contest-server");
  return contestHandler(async () => {
    const user = await contestUser(request);
    const { action } = input.parse(await contestJson(request));
    return finalizeArenaElo(user.id, contestIdSchema.parse((await params).id), action === "exclude");
  });
}
