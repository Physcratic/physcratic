import { rankingsReleaseEnabled } from "@/lib/competition-release";
import { rankingPreferenceHandler } from "@/lib/rankings-preference-handler";

export const runtime = "nodejs";
const handle = rankingPreferenceHandler(rankingsReleaseEnabled, async () => {
  const [{pool}, {submissionUser,isSubmissionOrigin}, {readRankingPreference,saveRankingPreference,rankingPublicationInstalled},
    {reserveRankingPreferenceWrite}] = await Promise.all([
    import("@/lib/db"), import("@/lib/submission-server"), import("@/lib/ranking-publication"), import("@/lib/rankings-read-budget"),
  ]);
  return {
    origin: isSubmissionOrigin, user: submissionUser,
    installed: () => rankingPublicationInstalled(pool), reserve: id => reserveRankingPreferenceWrite(pool,id),
    read: id => readRankingPreference(pool,id), save: (id,input) => saveRankingPreference(pool,id,input),
  };
});
export const GET = handle;
export const POST = handle;
