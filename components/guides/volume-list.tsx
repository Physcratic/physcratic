import Link from "next/link";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusLabel } from "@/components/guides/status-label";
import { formatBytes, guidesPath, type GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

type Heading = "h2" | "h3";

/**
 * One volume. The whole card opens the volume's page through the title link, which is coloured and underlined. An
 * available volume has a solid border and, on the Guides hub, a Download PDF button above the card link. A coming soon
 * volume has a dashed border. Its status is always in words too.
 */
function VolumeCard({ edition, heading: Title, download }: { edition: GuideEdition; heading: Heading; download: boolean }) {
  const available = edition.status === "available";
  const headingId = `volume-${edition.slug}`;
  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        "relative flex h-full gap-4 rounded-lg border bg-card p-4 text-card-foreground focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40 motion-safe:transition-colors sm:p-6",
        !available && "border-dashed",
      )}
    >
      <p className="flex w-16 shrink-0 flex-col gap-1">
        <span className="text-sm text-muted-foreground">Volume</span>
        <span className="text-4xl font-semibold leading-none tabular-nums">{edition.number}</span>
      </p>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Title id={headingId} className="text-lg font-semibold leading-snug tracking-tight">
            <Link
              href={guidesPath(edition.slug)}
              className="text-accent-foreground underline underline-offset-4 after:absolute after:inset-0 focus-visible:outline-none"
            >
              {edition.title}
            </Link>
          </Title>
          <p className="text-sm text-muted-foreground">{edition.topics}</p>
        </div>
        <div className="mt-auto flex flex-col gap-2">
          <StatusLabel status={edition.status} />
          {available && (
            <p className="text-sm text-muted-foreground">
              {edition.version}, {edition.pages} pages, {formatBytes(edition.bytes)}
            </p>
          )}
        </div>
        {available && download && (
          <Button asChild variant="outline" className="relative z-10 w-full rounded-none" data-control="">
            <a href={edition.pdf} download>
              <Download aria-hidden="true" />
              Download PDF
              <span className="sr-only">, {edition.title}</span>
            </a>
          </Button>
        )}
      </div>
    </article>
  );
}

/** Every volume in order, two columns from 640 px. Card titles are h2 under a page h1 and h3 under a section h2. */
export function VolumeList({ editions, heading, download = false }: { editions: readonly GuideEdition[]; heading: Heading; download?: boolean }) {
  return (
    <ol aria-label="Volumes in order" data-volume-list="" className="grid gap-4 sm:grid-cols-2">
      {editions.map((edition) => (
        <li key={edition.slug}>
          <VolumeCard edition={edition} heading={heading} download={download} />
        </li>
      ))}
    </ol>
  );
}
