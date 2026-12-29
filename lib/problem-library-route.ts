import { parseProblemCollection } from "./problem-collection-route";
import { tagLabel } from "./problem-tags";
import { bandFilterIds } from "./rating-bands";

type Params = Pick<URLSearchParams, "get">;

/** Shared by the public library and the dashboard. Never includes account or progress state. */
export function parseLibraryFilters(params: Params) {
  const tagInput = (params.get("tag") ?? params.get("topic") ?? "").slice(0, 80);
  const tag = tagInput.trim();
  const difficulty = params.get("difficulty") ?? "all";
  return {
    collection: parseProblemCollection(params.get("collection")),
    search: (params.get("q") ?? "").slice(0, 200),
    tagInput,
    topic: tag ? tagLabel(tag) : "all",
    competition: (params.get("competition") ?? "").slice(0, 100),
    difficulty: difficulty === "unrated" || bandFilterIds.includes(difficulty) ? difficulty : "all",
    exercise: (params.get("exercise") ?? "").slice(0, 100),
    page: parseLibraryPage(params.get("page")),
  };
}

/** The list page, counted from 1. Anything that is not a whole number from 1 to 999 is page 1. */
export function parseLibraryPage(value: string | null): number {
  if (!value || !/^[1-9]\d{0,2}$/.test(value)) return 1;
  return Number(value);
}

type FilterKey = "collection" | "q" | "tag" | "difficulty" | "competition" | "exercise" | "page";

/**
 * Keep the current route, unrelated parameters and fragment. A tag replaces the sidebar's topic. Any filter change goes
 * back to the first page. Opening or closing a guided exercise is not a filter change, so it keeps the page. Page 1 has
 * no page parameter, so the first page keeps its clean URL.
 */
export function libraryFilterHref(href: string, changes: Partial<Record<FilterKey, string>>) {
  const url = new URL(href);
  const before = new URLSearchParams(url.searchParams);
  before.delete("page");
  before.delete("exercise");
  if ("tag" in changes) url.searchParams.delete("topic");
  for (const [key, value] of Object.entries(changes)) {
    if (!value || ((key === "tag" || key === "difficulty") && value === "all") || (key === "page" && parseLibraryPage(value) === 1)) url.searchParams.delete(key);
    else url.searchParams.set(key, key === "page" ? String(parseLibraryPage(value)) : value);
  }
  const after = new URLSearchParams(url.searchParams);
  after.delete("page");
  after.delete("exercise");
  if (after.toString() !== before.toString()) url.searchParams.delete("page");
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The id of the "Find a problem" box. */
export const SEARCH_FIELD_ID = "problem-search";

/** The header's Search opens the library with search=1, which asks for the cursor in the "Find a problem" box. */
export const wantsSearchFocus = (params: Params) => params.get("search") === "1";

/** The same URL without the request, so a reload or a shared link does not move the cursor again. */
export function withoutSearchRequest(href: string) {
  const url = new URL(href);
  url.searchParams.delete("search");
  return `${url.pathname}${url.search}${url.hash}`;
}
