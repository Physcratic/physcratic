import { indexableRoutes } from "./public-routes";
import { publicDiscoveryUrl } from "../public-discovery";
import { sitemapXml } from "./discovery-xml";
import { sitemapOffCacheControl } from "./discovery-off-cache";

export default function staticSitemap() {
  const base = publicDiscoveryUrl();
  return indexableRoutes.map(({ path, lastmod }) => ({
    url: `${base}${path}`,
    ...(lastmod ? { lastModified: lastmod } : {}),
  }));
}

export function staticSitemapResponse() {
  return new Response(sitemapXml(staticSitemap()), {
    headers: { "Content-Type": "application/xml", "Cache-Control": sitemapOffCacheControl },
  });
}
