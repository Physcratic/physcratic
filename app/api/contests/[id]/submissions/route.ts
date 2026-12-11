import { competitionRelease, competitionUnavailable } from "@/lib/competition-release";
import {
  contestIdSchema,
  contestSubmissionSchema,
} from "@/lib/contest-contracts";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const release = competitionRelease();
  if (!release.discovery) return competitionUnavailable();
  if (!release.participation) return competitionUnavailable(true);
  const { contestHandler, contestJson, contestUser } = await import("@/lib/contest-http");
  const { submitContestAnswer } = await import("@/lib/contest-server");
  return contestHandler(async () => {
    const user = await contestUser(request);
    const id = contestIdSchema.parse((await params).id);
    const input = contestSubmissionSchema.parse(await contestJson(request));
    return { attempt: await submitContestAnswer(user.id, id, input) };
  });
}
