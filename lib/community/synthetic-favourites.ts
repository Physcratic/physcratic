import "server-only";
import { demoFavouritesSchema, reviewerFavouritesSchema } from "./problem-stats-contracts";
import seeds from "./synthetic-favourite-seeds.json";
import reviewerSeeds from "./reviewer-favourite-seeds.json";

const registry: Readonly<Record<string, unknown>> = seeds;
const reviewerRegistry: Readonly<Record<string, unknown>> = reviewerSeeds;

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
// show no on-page notice (owner decision, 10 December 2026).
export function productionReviewerFavouritesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL_ENV === "production" && env.PRODUCTION_DEMO_FAVOURITES_ENABLED === "true";
}

/** Called only for public statistics rows. Only explicitly listed problems receive reviewer offsets. */
export function reviewerFavouriteCountForPublishedProblem(key: string): number | undefined {
  const existing = syntheticFavouriteCount(key);
  if (existing !== undefined) return existing;
  if (!Object.hasOwn(reviewerRegistry, key)) return undefined;
  return reviewerFavouritesSchema.safeParse(reviewerRegistry[key]).data;
}
