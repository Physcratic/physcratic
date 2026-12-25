import Link from "next/link";
import { Download } from "lucide-react";
import { StatusLabel } from "@/components/guides/status-label";
import { quietLink } from "@/components/guides/styles";
import { formatBytes, guidesPath, type GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

type Heading = "h2" | "h3";

/**
 * One volume as a row: the volume number, the title link that opens the whole row, the topics, then the status in
 * words. An available row sits on a soft tint. On the Guides hub it adds a Download PDF link above the row link.
 */
function VolumeRow({ edition, heading: Title, download }: { edition: GuideEdition; heading: Heading; download: boolean }) {
  const available = edition.status === "available";
  const headingId = `volume-${edition.slug}`;
  return (
    <article
      aria-labelledby={headingId}
      data-status-row={edition.status}
      className={cn(
        "relative grid grid-cols-[64px_minmax(0,1fr)] gap-4 rounded-2xl p-4 focus-within:ring-2 focus-within:ring-ring hover:bg-muted/60 active:bg-muted motion-safe:transition-colors",
        available && "bg-muted/40",
      )}
    >
      <p className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Volume</span>
        <span className="text-4xl font-semibold leading-none tabular-nums">{edition.number}</span>
      </p>
      <div className="flex min-w-0 flex-col gap-2">
        <Title id={headingId} className="text-lg font-semibold leading-snug tracking-tight">
          <Link
            href={guidesPath(edition.slug)}
            className="rounded-sm text-accent-foreground underline decoration-1 underline-offset-4 after:absolute after:inset-0 after:rounded-2xl hover:decoration-2 focus-visible:outline-none"
          >
            {edition.title}
          </Link>
        </Title>
        <p className="max-w-prose text-sm text-muted-foreground">{edition.topics}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <StatusLabel status={edition.status} />
          {available && (
            <span className="text-sm text-muted-foreground">
              {edition.version}, {edition.pages} pages, {formatBytes(edition.bytes)}
            </span>
          )}
        </div>
        {available && download && (
          <a href={edition.pdf} download className={cn(quietLink, "relative z-10")}>
            <Download aria-hidden="true" />
            Download PDF
            <span className="sr-only">, {edition.title}</span>
          </a>
        )}
      </div>
    </article>
  );
}

/**
 * Every volume in order inside one panel: 24 px round with 8 px padding, so each 16 px round row keeps 24 minus 8.
 * Thin dividers sit between rows. Row titles are h2 under a page h1 and h3 under a section h2.
 */
export function VolumeLedger({ editions, heading, download = false }: { editions: readonly GuideEdition[]; heading: Heading; download?: boolean }) {
  return (
    <ol aria-label="Volumes in order" data-volume-list="" data-festive-snow="" className="flex flex-col rounded-3xl border bg-card p-2 text-card-foreground">
      {editions.map((edition, index) => (
        <li key={edition.slug} className={cn(index > 0 && "border-t border-border/60")}>
          <VolumeRow edition={edition} heading={heading} download={download} />
        </li>
      ))}
    </ol>
  );
}
