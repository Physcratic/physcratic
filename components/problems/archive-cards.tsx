import Link from "next/link";
import { OlympiadProblemCard } from "@/components/physics/olympiad-problem-card";
import { catalogProblems } from "@/lib/corpus-catalog";
import { yearHubPath, yearHubRows, type ArchiveCompetition } from "@/lib/seo/archive-hubs";
import type { ProblemPage } from "@/lib/seo/problem-pages";

const catalog = new Map(catalogProblems.map((problem) => [problem.id, problem]));

/** Two columns from 1440px, where a card is wide enough to keep each tag word whole. The registry controls membership and order. The catalogue card supplies the source, tags, host and rating. */
export function ArchiveCardGrid({ pages, headingLevel }: { pages: readonly ProblemPage[]; headingLevel: 3 | 4 }) {
  return (
    <ul className="grid min-w-0 items-start gap-4 min-[1440px]:grid-cols-2">
      {pages.map((page) => {
        const problem = catalog.get(page.id);
        if (!problem) throw new Error(`Archive registry entry missing catalog metadata: ${page.id}`);
        return <li key={page.id} className="min-w-0"><OlympiadProblemCard headingLevel={headingLevel} problem={{ ...problem, title: page.title }} /></li>;
      })}
    </ul>
  );
}

/** The id a year chip jumps to, such as ipho-2025. */
export const yearGroupId = (competition: ArchiveCompetition, year: number) => `${competition.slug}-${year}`;

/** One year of one olympiad: its heading, a link to its own page and its cards. */
export function ArchiveYearGroup({ competition, year, headingLevel }: { competition: ArchiveCompetition; year: number; headingLevel: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const id = yearGroupId(competition, year);
  const name = `${competition.code} ${year}`;
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex min-w-0 scroll-mt-24 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4">
        <Heading id={`${id}-heading`} className="text-lg font-medium">{name}</Heading>
        <Link
          href={yearHubPath(competition, year)}
          className="inline-flex min-h-11 items-center rounded-md text-sm text-accent-foreground underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          All {name} problems
        </Link>
      </div>
      <ArchiveCardGrid pages={yearHubRows(competition, year).map((row) => row.page)} headingLevel={headingLevel === 2 ? 3 : 4} />
    </section>
  );
}
