import { ARCHIVE_COMPETITIONS, archiveCrumbs, competitionYears } from "@/lib/seo/archive-hubs";
import { ArchiveYearGroup, yearGroupId } from "./archive-cards";
import { ArchiveHeader } from "./archive-header";
import { YearChips } from "./year-chips";
import { OpenYearOnHash } from "./open-year-on-hash";

/** The whole archive: each olympiad with its years as chips, then one closed group per year, newest first. */
export function ArchiveDirectory() {
  const competitions = ARCHIVE_COMPETITIONS.map((competition) => ({ competition, years: competitionYears(competition) })).filter(({ years }) => years.length > 0);
  const total = competitions.reduce((sum, { years }) => sum + years.reduce((n, y) => n + y.count, 0), 0);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <OpenYearOnHash />
      <ArchiveHeader crumbs={archiveCrumbs} title="Olympiad problem archive" intro={`${total} theory problems from IPhO, APhO and EuPhO, grouped by olympiad and year.`} />
      {competitions.map(({ competition, years }) => (
        <section key={competition.code} aria-labelledby={`h-${competition.code}`} className="flex min-w-0 flex-col gap-8">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id={`h-${competition.code}`} className="scroll-mt-24 text-xl font-medium">{competition.code}</h2>
              <p className="text-sm text-muted-foreground">{competition.name}</p>
            </div>
            <YearChips label={`${competition.code} years`} years={years.map(({ year }) => ({ year, href: `#${yearGroupId(competition, year)}` }))} />
          </div>
          <div className="flex min-w-0 flex-col border-t border-border">
            {years.map(({ year }) => <ArchiveYearGroup key={year} competition={competition} year={year} headingLevel={3} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
