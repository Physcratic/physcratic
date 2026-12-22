import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { readCommunityBoundaries } from "@/lib/authored-discovery-server";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { firstShardAfter, liveDiscoveryHeaders, sharedSitemapHeaders } from "@/lib/seo/community-discovery";
import { sealDiscoveryCursor } from "@/lib/seo/discovery-cursor";
import { sitemapIndexXml } from "@/lib/seo/discovery-xml";
import { staticSitemapResponse } from "@/lib/seo/static-sitemap";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!authoredSeoEnabled()) return staticSitemapResponse();
  const base = publicDiscoveryUrl();
  const secret = process.env.BETTER_AUTH_SECRET;
  let boundaries: string[] | null = null;
  try {
    if (secret) boundaries = await readCommunityBoundaries((await import("@/lib/db")).pool);
  } catch { /* Static sitemap and a retryable community endpoint stay advertised. */ }
  const urls = [`${base}/sitemap-static.xml`];
  if (secret) {
    let after = firstShardAfter;
    for (const through of [...(boundaries ?? []), null]) {
      const params = new URLSearchParams({ after: sealDiscoveryCursor(secret, after) });
      if (through) params.set("through", sealDiscoveryCursor(secret, through));
      urls.push(`${base}/sitemap-community.xml?${params}`);
      if (through) after = through;
    }
  }
  // A failed boundary read still advertises one retryable shard, but the index is not shared until the read works.
  return new Response(sitemapIndexXml(urls), {
    headers: { "Content-Type": "application/xml", ...(boundaries ? sharedSitemapHeaders : liveDiscoveryHeaders) },
  });
}
