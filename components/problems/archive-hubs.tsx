import { competitionHubCrumbs, competitionYears, yearHubCrumbs, yearHubPath, yearHubRows, type ArchiveCompetition } from "@/lib/seo/archive-hubs";
import { ArchiveCardGrid, ArchiveYearGroup, yearGroupId } from "./archive-cards";
import { ArchiveHeader } from "./archive-header";
import { YearChips } from "./year-chips";
import { OpenYearOnHash } from "./open-year-on-hash";

/** One olympiad: a group of cards for each year, newest first and open, the rest closed. The year chips jump to and open each group. */
export function CompetitionHub({ competition }: { competition: ArchiveCompetition }) {
  const years = competitionYears(competition);
  const total = years.reduce((sum, y) => sum + y.count, 0);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <OpenYearOnHash />
      <ArchiveHeader
        crumbs={competitionHubCrumbs(competition)}
        title={`${competition.code} problems`}
        intro={`${total} problems from ${years.length} years of the ${competition.name}.`}
        competition={competition}
      >
        <YearChips label={`${competition.code} years`} years={years.map(({ year }) => ({ year, href: `#${yearGroupId(competition, year)}` }))} />
      </ArchiveHeader>
      <div className="flex min-w-0 flex-col border-t border-border">
        {/* The newest year starts open. The others are closed, with their cards and links still in the HTML. */}
        {years.map(({ year }, index) => <ArchiveYearGroup key={year} competition={competition} year={year} headingLevel={2} open={index === 0} />)}
      </div>
    </div>
  );
}

/** One year of one olympiad: its cards, by paper. The year chips open the other years. */
export function YearHub({ competition, year }: { competition: ArchiveCompetition; year: number }) {
  const rows = yearHubRows(competition, year);
  const checkers = rows.filter((row) => row.checker).length;
  const count = `${rows.length} ${rows.length === 1 ? "problem" : "problems"}`;
  const checkerNote = checkers === 0 ? "" : rows.length === 1 ? ", with an answer checker" : `, ${checkers === rows.length ? "all" : checkers} with an answer checker`;
  const papers = (["Theory", "Experimental"] as const).map((paper) => ({ paper, own: rows.filter((row) => row.paper === paper) })).filter(({ own }) => own.length > 0);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <ArchiveHeader
        crumbs={yearHubCrumbs(competition, year)}
        title={`${competition.code} ${year} problems`}
        intro={`${count} from the ${year} ${competition.name}${checkerNote}.`}
        competition={competition}
        onYearPage
      >
        <YearChips label={`${competition.code} years`} current={year} years={competitionYears(competition).map((y) => ({ year: y.year, href: yearHubPath(competition, y.year) }))} />
      </ArchiveHeader>
      {papers.map(({ paper, own }) => (
        <section key={paper} aria-labelledby={`paper-${paper}`} className="flex min-w-0 flex-col gap-4">
          <h2 id={`paper-${paper}`} className="text-lg font-medium">{paper} problems</h2>
          <ArchiveCardGrid pages={own.map((row) => row.page)} headingLevel={3} />
        </section>
      ))}
    </div>
  );
}
