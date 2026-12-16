import { authoredSeoEnabled } from "@/lib/authored-discovery";
import { readCommunityBoundaries } from "@/lib/authored-discovery-server";
import { publicDiscoveryUrl } from "@/lib/public-discovery";
import { liveDiscoveryHeaders } from "@/lib/seo/community-discovery";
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
  let after: string | null = null;
  for (const through of [...(boundaries ?? []), null]) {
    const params = new URLSearchParams();
    if (after && secret) params.set("after", sealDiscoveryCursor(secret, after));
    if (through && secret) params.set("through", sealDiscoveryCursor(secret, through));
    urls.push(`${base}/sitemap-community.xml${params.size ? `?${params}` : ""}`);
    after = through;
  }
  return new Response(sitemapIndexXml(urls), {
    headers: { "Content-Type": "application/xml", ...liveDiscoveryHeaders },
  });
}
