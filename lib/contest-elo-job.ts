import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { arenaEloAlphaEnabled } from "./arena-elo";

type Result = "busy" | "up-to-date" | "replayed" | "more-pending";
type Metric = { job: "contest-elo"; status: Result | "failed"; elapsedMs: number };

const headers = { "Cache-Control": "private, no-store" };
const digest = (value: string) => createHash("sha256").update(value).digest();

export function eloSchedulerReady(env: Record<string, string | undefined> = process.env) {
  return arenaEloAlphaEnabled(env) && env.PHYSCRATIC_ELO_SCHEDULER === "1" && (env.CRON_SECRET?.length ?? 0) >= 32;
}

export async function handleScheduledElo(request: Request, run: () => Promise<Result>,
  log: (metric: Metric) => void, env: Record<string, string | undefined> = process.env) {
  if (env.PHYSCRATIC_ELO_SCHEDULER !== "1" || !arenaEloAlphaEnabled(env))
    return Response.json({ error: "Not available." }, { status: 404, headers });
  const secret = env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!eloSchedulerReady(env) || !auth || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`)))
    return Response.json({ error: "Unauthorized." }, { status: 401, headers });
  const started = performance.now();
  let result: Metric["status"];
  try { result = await run(); } catch { result = "failed"; }
  log({ job: "contest-elo", status: result, elapsedMs: Math.round(performance.now() - started) });
  if (result === "busy" || result === "failed")
    return Response.json({ status: result }, { status: 503, headers: { ...headers, "Retry-After": "60" } });
  return Response.json({ status: result }, { headers });
}
