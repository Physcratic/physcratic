import Link from "next/link";
import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuidesCredit } from "@/components/guides/guides-credit";
import { StatusLabel } from "@/components/guides/status-label";
import { GUIDES_DESCRIPTION, GUIDES_TITLE, formatBytes, guideEditions, guidesPath, type GuideEdition } from "@/lib/guides/editions";
import { baseOpenGraph } from "@/lib/site";

export const metadata: Metadata = {
  title: GUIDES_TITLE,
  description: GUIDES_DESCRIPTION,
  alternates: { canonical: guidesPath() },
  openGraph: {
    ...baseOpenGraph,
    title: GUIDES_TITLE,
    description: GUIDES_DESCRIPTION,
    url: guidesPath(),
  },
};

function EditionCard({ edition }: { edition: GuideEdition }) {
  const headingId = `edition-${edition.slug}`;
  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-4 rounded-lg border bg-card p-4 text-card-foreground sm:p-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Edition {edition.number}</p>
        <h2 id={headingId} className="text-xl font-semibold leading-snug tracking-tight">
          {edition.status === "available" ? (
            <Link href={guidesPath(edition.slug)} className="inline-flex min-h-11 items-center rounded-sm text-accent-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {edition.title}
            </Link>
          ) : (
            edition.title
          )}
        </h2>
        <p className="text-sm text-muted-foreground">{edition.topics}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <StatusLabel status={edition.status} />
        {edition.status === "available" && (
          <p className="text-sm text-muted-foreground">
            {edition.version}, {edition.pages} pages, {formatBytes(edition.bytes)}
          </p>
        )}
      </div>
      {/* Inside a rounded-lg p-4 card the nested radius (outer minus padding) is 0. */}
      {edition.status === "available" && (
        <Button asChild className="w-full rounded-none sm:w-fit" data-control="">
          <a href={edition.pdf} download>
            <Download aria-hidden="true" />
            Download PDF
            <span className="sr-only">, {edition.title}</span>
          </a>
        </Button>
      )}
    </article>
  );
}

export default function GuidesPage() {
  const editions = guideEditions();
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Physcratic Guides</h1>
      <p className="mt-4 max-w-prose text-lg text-muted-foreground">
        Free PDF handouts written in LaTeX, from the basics to IPhO level, released one edition at a time.
      </p>
      <ol aria-label="Editions in order" className="mt-8 flex flex-col gap-4">
        {editions.map((edition) => (
          <li key={edition.slug}>
            <EditionCard edition={edition} />
          </li>
        ))}
      </ol>
      <div className="mt-8">
        <GuidesCredit />
      </div>
    </>
  );
}
