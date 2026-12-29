import Link from "next/link";
import { ChevronRight } from "lucide-react";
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

/**
 * One year of one olympiad, closed until opened unless `open` is set, so a long archive is a short list of years on a phone. The heading and the
 * problem count sit in the summary. The cards and the link to the year's own page are in the HTML either way, so every problem
 * stays reachable and crawlable, and a details element opens without JavaScript. A year chip that jumps here opens it.
 */
export function ArchiveYearGroup({ competition, year, headingLevel, open = false }: { competition: ArchiveCompetition; year: number; headingLevel: 2 | 3; open?: boolean }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const id = yearGroupId(competition, year);
  const name = `${competition.code} ${year}`;
  const rows = yearHubRows(competition, year);
  return (
    <details id={id} data-archive-year open={open || undefined} className="group min-w-0 scroll-mt-24 border-b border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-md py-2 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        <Heading id={`${id}-heading`} className="text-lg font-medium">{name}</Heading>
        <span className="text-sm text-muted-foreground">{rows.length} {rows.length === 1 ? "problem" : "problems"}</span>
      </summary>
      <div className="flex min-w-0 flex-col gap-4 pb-6 pt-2">
        <Link
          href={yearHubPath(competition, year)}
          className="inline-flex min-h-11 w-fit items-center rounded-md text-sm text-accent-foreground underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          All {name} problems
        </Link>
        <ArchiveCardGrid pages={rows.map((row) => row.page)} headingLevel={headingLevel === 2 ? 3 : 4} />
      </div>
    </details>
  );
}
