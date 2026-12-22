import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { communitySitemap, parseDiscoveryRange, textResponse } from "@/lib/seo/community-discovery";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!authoredSeoEnabled()) return textResponse("Not found.\n", 404);
  const range = parseDiscoveryRange(request);
  if (!range) return textResponse("Invalid sitemap range.\n", 400);
  return communitySitemap(publicDiscoveryUrl(), range);
}
