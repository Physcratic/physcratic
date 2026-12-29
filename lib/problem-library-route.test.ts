import assert from "node:assert/strict";
import { test } from "node:test";
import { libraryFilterHref, parseLibraryFilters, parseLibraryPage, wantsSearchFocus, withoutSearchRequest } from "./problem-library-route";

test("library URL restores every public filter and guided exercise", () => {
  const state = parseLibraryFilters(new URLSearchParams("collection=catalog&q=clock&topic=mechanics&competition=IPhO+2025&difficulty=advanced&exercise=ipho-2025-t2"));
  assert.deepEqual(state, { collection: "catalog", search: "clock", topic: "Mechanics", tagInput: "mechanics", competition: "IPhO 2025", difficulty: "advanced", exercise: "ipho-2025-t2", page: 1 });
  assert.equal(parseLibraryFilters(new URLSearchParams("tag=waves&topic=mechanics")).topic, "Waves");
  assert.equal(parseLibraryFilters(new URLSearchParams("collection=authored&difficulty=unrated")).collection, "authored");
  assert.equal(parseLibraryFilters(new URLSearchParams("collection=unknown&difficulty=unknown")).difficulty, "all");
  assert.equal(parseLibraryFilters(new URLSearchParams("collection=unknown")).collection, "arena");
});

test("filter updates retain either entry route, unrelated parameters and hash", () => {
  for (const path of ["/problems", "/dashboard?view=problems"]) {
    const url = new URL(path, "https://physcratic.com");
    url.searchParams.set("topic", "Mechanics");
    url.hash = "results";
    const next = new URL(libraryFilterHref(url.href, { tag: "Waves", collection: "catalog", difficulty: "advanced", q: "clock" }), url);
    assert.equal(next.pathname, url.pathname);
    assert.equal(next.searchParams.get("view"), url.searchParams.get("view"));
    assert.equal(next.searchParams.get("topic"), null);
    assert.equal(next.searchParams.get("tag"), "Waves");
    assert.equal(next.hash, "#results");
    const reset = new URL(libraryFilterHref(next.href, { q: "", tag: "all", difficulty: "all", competition: "", exercise: "" }), url);
    assert.equal(reset.searchParams.get("collection"), "catalog");
    assert.equal(reset.searchParams.has("tag"), false);
    assert.equal(reset.searchParams.has("q"), false);
  }
});

test("URL inputs are bounded and text drafts retain spaces", () => {
  const state = parseLibraryFilters(new URLSearchParams({ q: "x".repeat(500), tag: "Modern ", competition: "x".repeat(500), exercise: "x".repeat(500) }));
  assert.equal(state.search.length, 200);
  assert.equal(state.tagInput, "Modern ");
  assert.equal(state.competition.length, 100);
  assert.equal(state.exercise.length, 100);
});

// "all" is a control value only for tag/rating, and remains an ordinary search term.
test("does not erase literal search text that equals a filter sentinel", () => {
  const url = new URL(libraryFilterHref("https://physcratic.com/problems", { q: "all", competition: "all", tag: "all", difficulty: "all" }), "https://physcratic.com");
  assert.equal(url.searchParams.get("q"), "all");
  assert.equal(url.searchParams.get("competition"), "all");
  assert.equal(url.searchParams.has("tag"), false);
  assert.equal(url.searchParams.has("difficulty"), false);
});

test("the list page is kept in the URL and page 1 has a clean URL", () => {
  assert.equal(parseLibraryFilters(new URLSearchParams("page=3")).page, 3);
  for (const bad of ["0", "-2", "1.5", "abc", "01", "1000", ""]) assert.equal(parseLibraryPage(bad), 1, bad);
  assert.equal(parseLibraryPage(null), 1);
  for (const path of ["/problems", "/dashboard?view=problems"]) {
    const base = new URL(path, "https://physcratic.com");
    base.searchParams.set("q", "clock");
    base.searchParams.set("difficulty", "advanced");
    const third = new URL(libraryFilterHref(base.href, { page: "3" }), base);
    assert.equal(third.searchParams.get("page"), "3");
    assert.equal(third.searchParams.get("q"), "clock");
    assert.equal(third.searchParams.get("difficulty"), "advanced");
    assert.equal(third.searchParams.get("view"), base.searchParams.get("view"));
    // Page 1 never carries ?page=1.
    const first = libraryFilterHref(third.href, { page: "1" });
    assert.equal(new URL(first, base).searchParams.has("page"), false);
    assert.equal(first.includes("page="), false);
    // A filter change starts again at page 1. Setting a filter to the value it already has keeps the page.
    assert.equal(new URL(libraryFilterHref(third.href, { q: "spring" }), base).searchParams.has("page"), false);
    assert.equal(new URL(libraryFilterHref(third.href, { collection: "authored" }), base).searchParams.has("page"), false);
    assert.equal(new URL(libraryFilterHref(third.href, { q: "clock" }), base).searchParams.get("page"), "3");
  }
  assert.equal(libraryFilterHref("https://physcratic.com/problems", { page: "1" }), "/problems");
});

test("opening and closing a guided exercise keeps the list page, and a tab change does not", () => {
  const base = "https://physcratic.com";
  const open = libraryFilterHref(`${base}/problems?collection=pilot&page=2`, { exercise: "ipho-2025-t1" });
  assert.equal(open, "/problems?collection=pilot&page=2&exercise=ipho-2025-t1");
  assert.equal(libraryFilterHref(base + open, { exercise: "" }), "/problems?collection=pilot&page=2");
  assert.equal(libraryFilterHref(`${base}/problems?collection=catalog&page=4`, { collection: "pilot", exercise: "ipho-2025-t1" }), "/problems?collection=pilot&exercise=ipho-2025-t1");
});

test("the header's search request is read once and leaves the filters alone", () => {
  assert.equal(wantsSearchFocus(new URLSearchParams("view=problems&search=1")), true);
  for (const other of ["", "search=0", "search=", "q=1"]) assert.equal(wantsSearchFocus(new URLSearchParams(other)), false, other);
  assert.equal(withoutSearchRequest("https://physcratic.com/dashboard?view=problems&search=1"), "/dashboard?view=problems");
  assert.equal(withoutSearchRequest("https://physcratic.com/problems?search=1&tag=Waves&page=2#results"), "/problems?tag=Waves&page=2#results");
});
