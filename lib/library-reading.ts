import { corpusProblems } from "./corpus-pilot";
import { parseLibraryFilters } from "./problem-library-route";

type Params = Pick<URLSearchParams, "get">;

/**
 * True when the library URL opens a guided problem, the same test `ProblemLibrary` uses for `reading`.
 * The dashboard page works it out on the server, so the page title is already a paragraph in the server HTML
 * and the guided problem's title is the only h1 before and after the library hydrates.
 */
export function guidedProblemOpen(params: Params) {
  const { collection, exercise } = parseLibraryFilters(params);
  return collection === "pilot" && corpusProblems.some((problem) => problem.id === exercise);
}

/** Next gives a repeated search parameter as an array. `URLSearchParams.get` reads the first value, so this does too. */
export function firstValueParams(params: Record<string, string | string[] | undefined>): Params {
  return {
    get(name: string) {
      const value = params[name];
      return typeof value === "string" ? value : Array.isArray(value) ? (value[0] ?? null) : null;
    },
  };
}
