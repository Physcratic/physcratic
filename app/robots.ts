import type { MetadataRoute } from "next";
import { isProductionDeploy, siteUrl } from "@/lib/site";

// Search crawlers and assistants that fetch a page for a user are named so the policy is explicit. They get the
// same rules as "*". Cloudflare puts its own block above this file on the live site and tells AI training crawlers
// such as GPTBot and ClaudeBot to stay out (owner decision, 26 December 2026), so never name one of those here.
// /api/ is deliberately not disallowed: Google must fetch it to render pages,
// and API responses already send X-Robots-Tag: noindex.
export const CRAWLERS = ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot"] as const;

// Cover the exact authoring page, queries and descendants without matching /dashboard/authored/.
const DISALLOW = ["/dashboard/author$", "/dashboard/author?", "/dashboard/author/", "/dashboard/submissions", "/sign-in", "/sign-up"];

export default function robots(): MetadataRoute.Robots {
  if (!isProductionDeploy()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: [
      ...CRAWLERS.map((userAgent) => ({ userAgent, allow: "/", disallow: DISALLOW })),
      { userAgent: "*", allow: "/", disallow: DISALLOW },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
