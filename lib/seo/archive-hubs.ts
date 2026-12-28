/**
 * Competition and year hub pages for the olympiad archive (/problems/archive/<competition> and /problems/archive/<competition>/<year>).
 * Membership comes from the same problem page registry as the sitemap and the archive directory, so a hub cannot list a problem that has
 * no page or miss one that does.
 */
import { hasOlympiadAnswerFields } from "../olympiad/catalog";
import { getEstimatedProblemElo } from "../problem-archive";
import { ratingBand } from "../rating-bands";
import { allProblemPages, plainPunctuation, type ProblemPage } from "./problem-pages";
import type { Crumb } from "./json-ld";

export const ARCHIVE_COMPETITIONS = [
  { code: "IPhO", slug: "ipho", name: "International Physics Olympiad" },
  { code: "APhO", slug: "apho", name: "Asian Physics Olympiad" },
  { code: "EuPhO", slug: "eupho", name: "European Physics Olympiad" },
] as const;

export type ArchiveCompetition = (typeof ARCHIVE_COMPETITIONS)[number];

export const competitionBySlug = (slug: string): ArchiveCompetition | undefined => ARCHIVE_COMPETITIONS.find((c) => c.slug === slug);
const competitionByCode = (code: string): ArchiveCompetition | undefined => ARCHIVE_COMPETITIONS.find((c) => c.code === code);

export const competitionHubPath = (competition: Pick<ArchiveCompetition, "slug">) => `/problems/archive/${competition.slug}`;
export const yearHubPath = (competition: Pick<ArchiveCompetition, "slug">, year: number) => `${competitionHubPath(competition)}/${year}`;

/** The year hub of an archive problem page, or undefined for Arena pages. */
export function yearHubFor(page: Pick<ProblemPage, "competition" | "year">): { path: string; name: string } | undefined {
  const competition = page.competition && competitionByCode(page.competition);
  if (!competition || !page.year) return undefined;
  return { path: yearHubPath(competition, page.year), name: `${competition.code} ${page.year}` };
}

export interface HubRow {
  page: ProblemPage;
  paper: "Theory" | "Experimental";
  difficulty: number;
  band: string;
  checker: boolean;
}

const paperOf = (code: string | undefined): HubRow["paper"] => (code?.startsWith("E") ? "Experimental" : "Theory");

/** Archive problems of one olympiad and year, theory papers first, then by problem number. */
export function yearHubRows(competition: ArchiveCompetition, year: number): HubRow[] {
  return allProblemPages()
    .filter((page) => page.kind === "archive" && page.competition === competition.code && page.year === year)
    .map((page) => {
      const difficulty = getEstimatedProblemElo(page.id);
      return { page, paper: paperOf(page.code), difficulty, band: ratingBand(difficulty).name, checker: hasOlympiadAnswerFields(page.id) };
    })
    .sort((a, b) => (a.paper === b.paper ? a.page.number! - b.page.number! : a.paper === "Theory" ? -1 : 1));
}

/** Years with at least one problem, newest first, with their counts. */
export function competitionYears(competition: ArchiveCompetition): { year: number; count: number; checkers: number }[] {
  const years = [...new Set(allProblemPages().filter((p) => p.kind === "archive" && p.competition === competition.code).map((p) => p.year!))];
  return years
    .sort((a, b) => b - a)
    .map((year) => {
      const rows = yearHubRows(competition, year);
      return { year, count: rows.length, checkers: rows.filter((row) => row.checker).length };
    });
}

/** Every hub, competition first and then its years. The sitemap, the page params and the guard test read this. */
export function archiveHubs(): { competition: ArchiveCompetition; year?: number; path: string }[] {
  return ARCHIVE_COMPETITIONS.filter((c) => competitionYears(c).length > 0).flatMap((competition) => [
    { competition, path: competitionHubPath(competition) },
    ...competitionYears(competition).map(({ year }) => ({ competition, year, path: yearHubPath(competition, year) })),
  ]);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function competitionHubCopy(competition: ArchiveCompetition) {
  const years = competitionYears(competition);
  const total = years.reduce((sum, y) => sum + y.count, 0);
  const checkers = years.reduce((sum, y) => sum + y.checkers, 0);
  const span = years.length > 1 ? `from ${years.at(-1)!.year} to ${years[0].year}` : `from ${years[0].year}`;
  return {
    title: `${competition.code} problems by year${checkers > 0 ? " with answer checker" : ""}`,
    description: `${plural(total, `${competition.name} problem`)} ${span}, listed by year with topic, difficulty and ${checkers === 0 ? "a link to each statement" : checkers === total ? "an answer checker on every problem" : `an answer checker on ${checkers}`}.`,
  };
}

const DESCRIPTION_MAX = 160;

export function yearHubCopy(competition: ArchiveCompetition, year: number) {
  const rows = yearHubRows(competition, year);
  const checkers = rows.filter((row) => row.checker).length;
  const head = `${competition.code} ${year} ${rows.length === 1 ? "problem" : "problems"}`;
  const checkerLine = checkers === 0 ? "" : checkers === rows.length ? ` All ${checkers} have an answer checker.` : ` ${checkers} of ${rows.length} have an answer checker.`;
  // The problem titles make each year's description its own. Titles are dropped from the end until it fits.
  let titles = rows.map((row) => plainPunctuation(row.page.title.replace(/(\S)[–—](\S)/g, "$1-$2")));
  const build = (list: string[]) => {
    const names = `${list.join(", ")}${list.length < rows.length ? " and more" : ""}`;
    return `${head}: ${names}${/[.!?]$/.test(names) ? "" : "."}${checkerLine} Topic and difficulty for each.`;
  };
  while (titles.length > 1 && build(titles).length > DESCRIPTION_MAX) titles = titles.slice(0, -1);
  let description = build(titles);
  if (description.length > DESCRIPTION_MAX) description = `${head} with topic, difficulty and a link to each statement.${checkerLine}`;
  if (description.length < 70) description = `${description} Each links to its statement and the official PDF.`;
  return { title: `${head}${checkers > 0 ? " with answer checker" : ""}`, description };
}

export const archiveCrumbs: readonly Crumb[] = [
  { name: "Physcratic", path: "/" },
  { name: "Problems", path: "/problems" },
  { name: "Archive", path: "/problems/archive" },
];

export function competitionHubCrumbs(competition: ArchiveCompetition): Crumb[] {
  return [
    ...archiveCrumbs,
    { name: competition.code, path: competitionHubPath(competition) },
  ];
}

export function yearHubCrumbs(competition: ArchiveCompetition, year: number): Crumb[] {
  return [...competitionHubCrumbs(competition), { name: String(year), path: yearHubPath(competition, year) }];
}

/** The hubs share the archive's preview image. A page that sets openGraph does not inherit the parent segment's file image. */
export const ARCHIVE_OG_IMAGE = { url: "/problems/archive/opengraph-image", width: 1200, height: 630, alt: "Physcratic physics olympiad problem archive" };
