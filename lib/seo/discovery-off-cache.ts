// With discovery off these routes must answer exactly as main does. Main serves /llms.txt and /llms-full.txt as
// force-static route handlers, which Next sends with s-maxage=31536000, and /sitemap.xml as a metadata route, which
// Next sends with public, max-age=0, must-revalidate. The branch routes are dynamic, so they set the same values.
export const llmsOffCacheControl = "s-maxage=31536000";
export const sitemapOffCacheControl = "public, max-age=0, must-revalidate";
