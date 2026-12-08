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

// A dedicated, default-off deployment-wide MVP demo mode. Its combined counters
// must be accompanied by the visible disclosure in ProblemStatsBatch.
export function productionDemoFavouriteCountsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL_ENV === "production" && env.PRODUCTION_DEMO_FAVOURITES_ENABLED === "true";
}
