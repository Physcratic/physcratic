import type { ReactNode } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrumbTrail } from "@/components/problems/problem-links";
import { ARCHIVE_COMPETITIONS, competitionHubPath, competitionYears, type ArchiveCompetition } from "@/lib/seo/archive-hubs";
import type { Crumb } from "@/lib/seo/json-ld";
import { cn } from "@/lib/utils";

/** One segment per olympiad, plus All for the whole archive. They are links, so they work without JavaScript. */
function CompetitionSwitcher({ current, onYearPage }: { current?: ArchiveCompetition; onYearPage: boolean }) {
  const segments = [
    { code: "All", path: "/problems/archive", label: "All olympiads", active: !current },
    ...ARCHIVE_COMPETITIONS.filter((c) => competitionYears(c).length > 0).map((c) => ({
      code: c.code, path: competitionHubPath(c), label: `${c.code}: ${c.name}`, active: c.code === current?.code,
    })),
  ];
  return (
    <nav aria-label="Olympiads" className="max-w-full">
      <ul className="flex w-fit max-w-full gap-1 rounded-lg border border-input p-1">
        {segments.map(({ code, path, label, active }) => (
          <li key={code}>
            <Link
              href={path}
              aria-label={label}
              // On a year page the olympiad is the current section, not the current page.
              aria-current={active ? (onYearPage ? "true" : "page") : undefined}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center rounded-[calc(var(--radius)-0.25rem)] px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "bg-foreground text-background" : "text-foreground hover:bg-muted",
              )}
            >
              {code}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The top of the archive, of each olympiad's page and of each year's page. `children` is the row of years, where the page has one. */
export function ArchiveHeader({ crumbs, title, intro, competition, onYearPage = false, children }: {
  crumbs: readonly Crumb[];
  title: string;
  intro: string;
  competition?: ArchiveCompetition;
  onYearPage?: boolean;
  children?: ReactNode;
}) {
  return (
    <div data-archive-header className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-2 [&_ol]:gap-x-1 sm:[&_ol]:gap-x-2">
        <CrumbTrail crumbs={crumbs} />
        <h1 className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">{title}</h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{intro}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <CompetitionSwitcher current={competition} onYearPage={onYearPage} />
        <Button asChild variant="outline">
          <Link href="/problems"><Search aria-hidden="true" />Search and filter the problem library</Link>
        </Button>
      </div>
      {children}
    </div>
  );
}
