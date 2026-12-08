import "server-only";
import { demoFavouritesSchema } from "./problem-stats-contracts";
import seeds from "./synthetic-favourite-seeds.json";

const registry: Readonly<Record<string, unknown>> = seeds;

export function syntheticFavouriteCountsEnabled(env: Record<string, string | undefined> = process.env) {
  if (env.SYNTHETIC_FAVOURITE_COUNTS_ENABLED !== "true") return false;
  if (env.VERCEL_ENV === "preview") return true;
  return env.NODE_ENV === "development" && env.VERCEL_ENV === undefined && env.VERCEL !== "1";
}

export function syntheticFavouriteCount(key: string): number | undefined {
  if (!Object.hasOwn(registry, key)) return undefined;
  return demoFavouritesSchema.safeParse(registry[key]).data;
}

// Only individually designated, verified reviewer sessions can receive the display offset.
// Missing or malformed configuration fails closed. Never use a request-supplied identity.
export function reviewerFavouriteCountsEnabled(user: { id: string; emailVerified?: boolean } | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL_ENV !== "production" || !user?.id || user.emailVerified !== true) return false;
  try {
    const ids: unknown = JSON.parse(env.REVIEWER_DEMO_FAVOURITE_IDS ?? "[]");
    return Array.isArray(ids) && ids.every(id => typeof id === "string" && id.length > 0 && id.trim() === id) && ids.includes(user.id);
  } catch {
    return false;
  }
}
