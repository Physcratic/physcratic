import Link from "next/link";
import { CrumbTrail } from "@/components/problems/problem-links";
import {
  ARCHIVE_COMPETITIONS,
  competitionHubCrumbs,
  competitionHubPath,
  competitionYears,
  yearHubCrumbs,
  yearHubPath,
  yearHubRows,
  type ArchiveCompetition,
} from "@/lib/seo/archive-hubs";

/** Coloured and underlined, with a 44 px target. */
const hubLink =
  "inline-flex min-h-11 items-center rounded-md text-accent-foreground underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function OtherOlympiads({ current }: { current: ArchiveCompetition }) {
  const others = ARCHIVE_COMPETITIONS.filter((c) => c.code !== current.code && competitionYears(c).length > 0);
  return (
    <nav aria-label="Other olympiads" className="flex flex-wrap items-center gap-x-4 border-t border-border pt-4 text-sm text-muted-foreground">
      <span>Other olympiads</span>
      {others.map((c) => (
        <Link key={c.slug} href={competitionHubPath(c)} className={hubLink}>
          {c.code} problems
        </Link>
      ))}
      <Link href="/problems/archive" className={hubLink}>Whole archive</Link>
    </nav>
  );
}

export function CompetitionHub({ competition }: { competition: ArchiveCompetition }) {
  const years = competitionYears(competition);
  const total = years.reduce((sum, y) => sum + y.count, 0);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <CrumbTrail crumbs={competitionHubCrumbs(competition)} />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">{competition.code} problems</h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {competition.name}, {total} problems from {years.length} years.
        </p>
      </div>
      <section aria-labelledby="hub-years" className="flex flex-col gap-4">
        <h2 id="hub-years" className="text-xl font-medium">Years</h2>
        <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {years.map(({ year, count, checkers }) => (
            <li key={year} className="flex flex-col">
              <Link href={yearHubPath(competition, year)} className={`${hubLink} w-fit text-base font-medium`}>
                {competition.code} {year}
              </Link>
              <span className="text-sm text-muted-foreground">
                {count} {count === 1 ? "problem" : "problems"}
                {checkers > 0 ? `, ${checkers === count ? "all" : checkers} with answer checker` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <OtherOlympiads current={competition} />
    </div>
  );
}

export function YearHub({ competition, year }: { competition: ArchiveCompetition; year: number }) {
  const rows = yearHubRows(competition, year);
  const years = competitionYears(competition).map((y) => y.year);
  const index = years.indexOf(year);
  const newer = index > 0 ? years[index - 1] : undefined;
  const older = index < years.length - 1 ? years[index + 1] : undefined;
  const cell = "flex min-h-11 flex-wrap items-center gap-x-1 sm:table-cell sm:px-4 sm:py-2 sm:align-middle";
  const label = "text-muted-foreground sm:sr-only";
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <CrumbTrail crumbs={yearHubCrumbs(competition, year)} />
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">{competition.code} {year} problems</h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{competition.name} {year}</p>
      </div>
      <table className="block w-full text-sm sm:table">
        <caption className="sr-only">{competition.code} {year} problems with paper, topic, difficulty and answer checker</caption>
        <thead className="sr-only sm:not-sr-only sm:table-header-group">
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="px-4 pb-2 pl-0 font-medium">Problem</th>
            <th scope="col" className="px-4 pb-2 font-medium">Paper</th>
            <th scope="col" className="px-4 pb-2 font-medium">Topic</th>
            <th scope="col" className="px-4 pb-2 font-medium">Difficulty</th>
            <th scope="col" className="px-4 pb-2 pr-0 font-medium">Answer checker</th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">
          {rows.map(({ page, paper, difficulty, band, checker }) => (
            <tr key={page.id} className="block border-b border-border py-2 sm:table-row sm:py-0">
              <th scope="row" className={`${cell} text-left font-normal sm:pl-0`}>
                <Link href={page.path} className={`${hubLink} text-base font-medium`}>
                  {page.code} {page.title}
                </Link>
              </th>
              <td className={cell}><span className={label}>Paper </span>{paper}</td>
              <td className={cell}>
                <span className={label}>Topic </span>
                <Link href={`/problems/topics/${page.topicSlug}`} className={hubLink}>{page.topic}</Link>
              </td>
              <td className={`${cell} tabular-nums`}><span className={label}>Difficulty </span>{difficulty.toLocaleString("en-US")} {band}</td>
              <td className={`${cell} sm:pr-0`}><span className={label}>Answer checker </span>{checker ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <nav aria-label={`${competition.code} years`} className="flex flex-wrap items-center gap-x-6 text-sm">
        {newer && <Link href={yearHubPath(competition, newer)} className={hubLink}>{competition.code} {newer}</Link>}
        {older && <Link href={yearHubPath(competition, older)} className={hubLink}>{competition.code} {older}</Link>}
        <Link href={competitionHubPath(competition)} className={hubLink}>All {competition.code} years</Link>
      </nav>
      <OtherOlympiads current={competition} />
    </div>
  );
}
