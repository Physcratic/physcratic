import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { communityShardSize } from "@/lib/authored-discovery-server";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { communityPage, liveDiscoveryHeaders, parseDiscoveryRange, textResponse, unavailableMessage } from "@/lib/seo/community-discovery";
import { sitemapXml } from "@/lib/seo/discovery-xml";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!authoredSeoEnabled()) return textResponse("Not found.\n", 404);
  const range = parseDiscoveryRange(request);
  if (!range) return textResponse("Invalid sitemap range.\n", 400);
  const base = publicDiscoveryUrl();
  const entries: { url: string; lastModified: string }[] = [];
  const deadline = Date.now() + 8000;
  let inspected = 0;
  for (let round = 0; round < 32 && Date.now() < deadline; round++) {
    const page = await communityPage(range);
    if (page.kind !== "page" || page.requiredFailures) break;
    inspected += page.inspected;
    if (inspected > communityShardSize + 64) break;
    for (const entry of page.entries) entries.push({ url: base + entry.path, lastModified: entry.lastmod });
    if (!page.next) {
      return new Response(sitemapXml(entries), {
        headers: { "Content-Type": "application/xml", ...liveDiscoveryHeaders },
      });
    }
    range.after = page.next;
  }
  return textResponse(unavailableMessage, 503);
}
