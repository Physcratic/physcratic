import type { Metadata } from "next";
import { topics, type View } from "./physics";
import { topicHasProblems } from "./seo/public-routes";
import { SITE, baseOpenGraph } from "./site";
import { resolvePhysicsTag } from "./physics-taxonomy";

export type DashboardParams = Record<string, string | string[] | undefined>;
export interface ParsedDashboard {
  view: View;
  topic?: string;
  query?: string;
}

const VIEWS = ["overview", "problems", "contests", "rankings", "guide"];

export function parseDashboardParams(params: DashboardParams): ParsedDashboard {
  const requestedView =
    typeof params.view === "string" ? params.view : "overview";
  const view: View = VIEWS.includes(requestedView)
    ? (requestedView as View)
    : "overview";
  const resolvedTopic = typeof params.topic === "string"
    ? resolvePhysicsTag(params.topic, "topic") : undefined;
  const topic = topics.find((item) =>
    resolvedTopic && resolvePhysicsTag(item.name, "topic")?.id === resolvedTopic.id,
  )?.name;
  const query =
    typeof params.q === "string" ? params.q.slice(0, 200) : undefined;
  return { view, topic, query };
}

/**
 * The problem list has one address, /problems. The old dashboard view sends people there with every other parameter kept,
 * so a saved link with a topic, a filter, a page or a guided exercise still opens the same list.
 */
export function problemListRedirect(params: DashboardParams): string | undefined {
  if (parseDashboardParams(params).view !== "problems") return undefined;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "view" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
  }
  const query = search.toString();
  return query ? `/problems?${query}` : "/problems";
}

const VIEW_COPY: Record<Exclude<View, "overview">, [string, string]> = {
  problems: [
    "Physics Olympiad problems",
    "Browse IPhO, APhO and EuPhO theory problems by topic, with original diagrams and English translations.",
  ],
  contests: [
    "Physics contests",
    "Practise the complete IPhO 2025 papers at your own pace and join published Physcratic contests.",
  ],
  rankings: ["Rankings", "Contest ratings of Physcratic contestants, from the published contests on the Physcratic olympiad practice site."],
  guide: [
    "Learning guide",
    "How to start practising physics olympiad problems on Physcratic, and how to use the problems and contests.",
  ],
};

/** Canonical path keeps only view and topic. */
export function dashboardCanonicalPath({ view, topic }: ParsedDashboard) {
  const search = new URLSearchParams();
  if (view !== "overview") search.set("view", view);
  if (view === "problems" && topic) search.set("topic", topic);
  const qs = search.toString();
  return qs ? `/dashboard?${qs}` : "/dashboard";
}

export function dashboardMetadata(
  parsed: ParsedDashboard,
  rawParams: DashboardParams = {},
): Metadata {
  const { view, topic } = parsed;
  let title: Metadata["title"];
  let description: string;
  let titleText: string;
  if (view === "overview") {
    title = { absolute: SITE.defaultTitle };
    titleText = SITE.defaultTitle;
    description = SITE.description;
  } else if (view === "problems" && topic) {
    titleText = `${topic} physics problems`;
    title = titleText;
    description = `Olympiad-level ${topic} problems from IPhO, APhO and EuPhO, ready to practise online.`;
  } else {
    [titleText, description] = VIEW_COPY[view as Exclude<View, "overview">];
    title = titleText;
  }
  const canonical = dashboardCanonicalPath(parsed);
  const filtered =
    parsed.query !== undefined ||
    rawParams.q !== undefined ||
    rawParams.search !== undefined;
  const emptyTopic = view === "problems" && !!topic && !topicHasProblems(topic);
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      ...baseOpenGraph,
      title: titleText,
      description,
      url: canonical,
      // A page-level openGraph drops the root opengraph-image file convention.
      images: [
        { url: "/opengraph-image", width: 1200, height: 630, alt: SITE.defaultTitle },
      ],
    },
    ...(filtered || emptyTopic
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}
