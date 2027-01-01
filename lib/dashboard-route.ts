export type DashboardParams = Record<string, string | string[] | undefined>;

const VIEW_PATHS = new Map([
  ["problems", "/problems"],
  ["contests", "/contests"],
  ["rankings", "/rankings"],
  ["guide", "/learn/how-to-use-physcratic"],
]);

/**
 * Every page has one address. /dashboard was the signed-in start page and held other pages as views. It sends people to
 * the page they mean, or Home, with every other parameter kept, so a saved link with a topic, a filter, a page or a
 * guided exercise still opens the same thing. The browser keeps the part after # by itself.
 */
export function dashboardRedirect(params: DashboardParams): string {
  const path = (typeof params.view === "string" && VIEW_PATHS.get(params.view)) || "/";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "view" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
