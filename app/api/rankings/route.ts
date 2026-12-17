import { rankingsReleaseEnabled } from "@/lib/competition-release";
import { createRankingsReadHandler } from "@/lib/rankings-read-handler";

export const runtime = "nodejs";

export const GET = createRankingsReadHandler(rankingsReleaseEnabled, async () => {
  const [{ db, pool }, { createRankingsService }, { reserveRankingsRead }] = await Promise.all([
    import("@/lib/db"),
    import("@/lib/rankings-server"),
    import("@/lib/rankings-read-budget"),
  ]);
  return {
    reserve: (request: Request) => reserveRankingsRead(pool, request),
    list: async (query: import("@/lib/rankings").RankingsQuery) => {
      const local = process.env.VERCEL !== "1" && process.env.PHYSCRATIC_PUBLIC_RANKINGS === undefined && process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS === "1";
      const legacyFixture = local && !await (await import("@/lib/ranking-publication")).rankingPublicationInstalled(pool);
      return createRankingsService(db, legacyFixture ? "local-fixture" : "publication")(query);
    },
  };
});
