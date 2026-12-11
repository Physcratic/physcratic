import { competitionRelease, competitionUnavailable } from "@/lib/competition-release";
import { z } from "zod";
import { contestIdSchema } from "@/lib/contest-contracts";

const schema = z.strictObject({
  contestId: contestIdSchema,
  registered: z.boolean(),
});
export const runtime = "nodejs";
export async function POST(request: Request) {
  const release = competitionRelease();
  if (!release.discovery) return competitionUnavailable();
  if (!release.participation) return competitionUnavailable(true);
  const { contestHandler, contestJson, contestUser } = await import("@/lib/contest-http");
  const { setContestRegistration } = await import("@/lib/contest-server");
  return contestHandler(async () => {
    const user = await contestUser(request);
    const input = schema.parse(await contestJson(request));
    return setContestRegistration(user.id, input.contestId, input.registered);
  });
}
