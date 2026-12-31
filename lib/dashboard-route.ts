import type { Metadata } from "next";
import { topics } from "./physics";
import { SITE, baseOpenGraph } from "./site";
import { resolvePhysicsTag } from "./physics-taxonomy";

export type DashboardParams = Record<string, string | string[] | undefined>;

/** The topic named in the address, as the site writes it. */
export function parseDashboardTopic(params: DashboardParams): string | undefined {
  const resolved = typeof params.topic === "string" ? resolvePhysicsTag(params.topic, "topic") : undefined;
  return topics.find((item) => resolved && resolvePhysicsTag(item.name, "topic")?.id === resolved.id)?.name;
}

const VIEW_PATHS = new Map([
  ["problems", "/problems"],
  ["contests", "/contests"],
  ["rankings", "/rankings"],
  ["guide", "/learn/how-to-use-physcratic"],
]);

/**
 * Every page has one address. The old dashboard views send people there with every other parameter kept, so a saved link
 * with a topic, a filter, a page or a guided exercise still opens the same thing. The Lobby itself has no redirect.
 */
export function dashboardViewRedirect(params: DashboardParams): string | undefined {
  const path = typeof params.view === "string" ? VIEW_PATHS.get(params.view) : undefined;
  if (!path) return undefined;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "view" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

/** The home page (/) is the public front door. The dashboard is the signed-in app, so it is not indexed. Its links still work. */
export const dashboardMetadata: Metadata = {
  title: { absolute: SITE.defaultTitle },
  description: SITE.description,
  alternates: { canonical: "/dashboard" },
  robots: { index: false, follow: true },
  openGraph: {
    ...baseOpenGraph,
    title: SITE.defaultTitle,
    description: SITE.description,
    url: "/dashboard",
    // A page-level openGraph drops the root opengraph-image file convention.
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE.defaultTitle }],
  },
};
