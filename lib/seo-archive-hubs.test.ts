import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findCopyProblems } from "./copy-rules";
import { hasOlympiadAnswerFields } from "./olympiad/catalog";
import { archiveYearPath, problemCrumbs } from "./seo/json-ld";
import { allProblemPages } from "./seo/problem-pages";
import { indexableRoutes } from "./seo/public-routes";
import { archiveBackHref } from "./problem-back";
import {
  ARCHIVE_COMPETITIONS,
  archiveHubs,
  competitionBySlug,
  competitionHubCopy,
  competitionYears,
  yearHubCopy,
  yearHubFor,
  yearHubPath,
  yearHubRows,
} from "./seo/archive-hubs";

const archive = allProblemPages().filter((page) => page.kind === "archive");

describe("archive hubs", () => {
  it("has a hub for each olympiad and each year with problems, and every archive problem is on exactly one year hub", () => {
    const hubs = archiveHubs();
    assert.deepEqual(hubs.filter((h) => h.year === undefined).map((h) => h.path), ["/problems/archive/ipho", "/problems/archive/apho", "/problems/archive/eupho"]);
    const listed = hubs.flatMap((h) => (h.year === undefined ? [] : yearHubRows(h.competition, h.year).map((row) => row.page.id)));
    assert.equal(listed.length, archive.length);
    assert.deepEqual(new Set(listed), new Set(archive.map((p) => p.id)));
    assert.ok(hubs.some((h) => h.path === "/problems/archive/ipho/2025"));
  });

  it("puts every hub in the static sitemap registry", () => {
    const paths = new Set(indexableRoutes.map((r) => r.path));
    for (const hub of archiveHubs()) assert.ok(paths.has(hub.path), hub.path);
  });

  it("lists rows in problem order with the checker flag from the key files", () => {
    const ipho = competitionBySlug("ipho")!;
    const rows = yearHubRows(ipho, 2025);
    assert.deepEqual(rows.map((r) => r.page.number), [...rows.map((r) => r.page.number)].sort((a, b) => a! - b!));
    for (const row of rows) {
      assert.equal(row.checker, hasOlympiadAnswerFields(row.page.id));
      assert.ok(row.difficulty > 0 && row.band.length > 0);
      assert.equal(row.paper, "Theory");
    }
  });

  it("links each archive problem back to its year hub, in the back link, the breadcrumb and the collection", () => {
    for (const page of archive) {
      const hub = yearHubFor(page)!;
      assert.equal(archiveBackHref(page), hub.path, page.id);
      assert.equal(archiveYearPath(page.competition!, page.year!), hub.path, page.id);
      assert.equal(problemCrumbs(page).at(-2)!.path, hub.path, page.id);
      assert.equal(hub.path, yearHubPath(competitionBySlug(page.competition!.toLowerCase())!, page.year!));
    }
  });

  it("writes titles of at most 60 characters and descriptions of 70 to 160 that are unique and follow the copy rules", () => {
    const copies = ARCHIVE_COMPETITIONS.flatMap((c) => [competitionHubCopy(c), ...competitionYears(c).map(({ year }) => yearHubCopy(c, year))]);
    for (const { title, description } of copies) {
      assert.ok(`${title} | Physcratic`.length <= 60, title);
      assert.ok(description.length >= 70 && description.length <= 160, `${description.length} ${description}`);
      assert.deepEqual(findCopyProblems(title + " " + description), [], description);
    }
    assert.equal(new Set(copies.map((c) => c.title)).size, copies.length);
    assert.equal(new Set(copies.map((c) => c.description)).size, copies.length);
    assert.equal(yearHubCopy(competitionBySlug("ipho")!, 2025).title.startsWith("IPhO 2025 problems"), true);
  });
});
