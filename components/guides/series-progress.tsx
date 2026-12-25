import Link from "next/link";
import { GUIDES_CREDIT } from "@/lib/guides/credits";
import { availableEditions, guideEditions, guidesPath, nextEdition, volumeLabel } from "@/lib/guides/editions";
import { columnHeading, panel, primaryAction, quietLink } from "@/components/guides/styles";
import { cn } from "@/lib/utils";

/**
 * The left column of /learn and /guides: how many volumes are out, one mark per volume (filled when out, outlined
 * when not, and the count in words), what comes next and the page's one main action, reading the first volume that is
 * out. From 640 px the action is here. On a phone it moves to the bar at the bottom of the screen. Sticky from 768 px.
 */
export function SeriesProgress({ credit = false }: { credit?: boolean }) {
  const editions = guideEditions();
  const available = availableEditions();
  const first = available[0];
  const next = nextEdition();
  const out = new Set(available.map((edition) => edition.slug));
  return (
    <section aria-labelledby="series-progress" data-series-progress="" className={cn(panel, "flex flex-col gap-6")}>
      <div className="flex flex-col gap-4">
        <h2 id="series-progress" className={columnHeading}>Series progress</h2>
        <div className="flex flex-col gap-2">
          <p className="flex items-baseline gap-2">
            <span className="text-4xl font-semibold leading-none tabular-nums">{available.length}</span>
            <span className="text-muted-foreground">of {editions.length} volumes out</span>
          </p>
          <ol aria-hidden="true" className="flex gap-1">
            {editions.map((edition) => (
              <li
                key={edition.slug}
                className={cn("h-2 flex-1 rounded-full border", out.has(edition.slug) ? "border-foreground bg-foreground" : "border-dashed border-muted-foreground")}
              />
            ))}
          </ol>
        </div>
        {next && (
          <p className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">Next</span>
            <span className="font-medium">{volumeLabel(next)}, {next.title}</span>
          </p>
        )}
        {first && (
          <Link href={guidesPath(first.slug)} data-control="" className={cn(primaryAction, "hidden w-full sm:inline-flex")}>
            Read {volumeLabel(first)}
            <span className="sr-only">, {first.title}</span>
          </Link>
        )}
      </div>
      {credit && (
        <div className="flex flex-col gap-1 border-t pt-4">
          <p className="text-sm text-muted-foreground">Written by IPhO medallists of team Physcratic.</p>
          <Link href={GUIDES_CREDIT.link.href} className={quietLink}>{GUIDES_CREDIT.link.label}</Link>
        </div>
      )}
    </section>
  );
}
