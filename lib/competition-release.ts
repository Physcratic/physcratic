/** Read only on the server. Runtime switches do not require rebuilding the UI. */
import "server-only";
import { localCompetitionPreviewAllowed } from "./local-competition-preview";

type Env = Record<string, string | undefined>;
export function competitionRelease(env: Env = process.env) {
  const preview = localCompetitionPreviewAllowed(env.NODE_ENV, env.NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS);
  const enabled = (flag: string | undefined) => flag === undefined ? preview : flag === "1";
  const discovery = enabled(env.PHYSCRATIC_PUBLIC_CONTESTS);
  return {
    discovery,
    participation: discovery && enabled(env.PHYSCRATIC_CONTEST_PARTICIPATION),
    rankings: enabled(env.PHYSCRATIC_PUBLIC_RANKINGS),
  };
}
export const rankingsReleaseEnabled = () => competitionRelease().rankings;
export function competitionUnavailable(paused = false) {
  return Response.json({ error: paused ? "Contest participation is paused. Your saved answers are safe." : "Contests are unavailable." },
    { status: paused ? 503 : 404, headers: { "Cache-Control": "private, no-store", ...(paused ? { "Retry-After": "60" } : {}) } });
}
