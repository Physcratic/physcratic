import "server-only";
import { practicePointsEnabled } from "./practice-points-flag";

const refuse = (error: string) => Response.json({ error }, { status: 503, headers: {
  "Cache-Control": "private, no-store", "Vary": "Cookie, X-Practice-Account", "X-Content-Type-Options": "nosniff",
} });

// Check server configuration before importing any database or session bindings.
export function createPracticePointsRoute(enabled = practicePointsEnabled, load = () => import("./practice-points-server")) {
  return async (request: Request): Promise<Response> => {
    if (!enabled()) return refuse("Practice points are turned off right now.");
    try {
      return await (await load()).practicePointsApi(request);
    } catch {
      return refuse("Practice points are temporarily unavailable.");
    }
  };
}

export const practicePointsRoute = createPracticePointsRoute();
