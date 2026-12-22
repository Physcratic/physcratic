import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedbackLink } from "@/components/feedback-link";
import { PdfReader } from "@/components/pdf/pdf-reader";
import { GuidesCredit } from "@/components/guides/guides-credit";
import { StatusLabel } from "@/components/guides/status-label";
import { availableEditions, editionPageTitle, findAvailableEdition, formatBytes, formatGuideDate, guidesPath } from "@/lib/guides/editions";
import { baseOpenGraph } from "@/lib/site";

type Params = Promise<{ slug: string }>;

/** Only available editions have a page. A coming soon or unknown slug is a 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return availableEditions().map((edition) => ({ slug: edition.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const edition = findAvailableEdition((await params).slug);
  if (!edition) return {};
  const title = editionPageTitle(edition);
  const url = guidesPath(edition.slug);
  return {
    title,
    description: edition.summary,
    alternates: { canonical: url },
    openGraph: {
      ...baseOpenGraph,
      title,
      description: edition.summary,
      url,
      images: [{ url: edition.cover.src, width: edition.cover.width, height: edition.cover.height, alt: edition.cover.alt }],
    },
  };
}

const linkClass =
  "inline-flex min-h-11 items-center rounded-sm text-accent-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default async function EditionPage({ params }: { params: Params }) {
  const edition = findAvailableEdition((await params).slug);
  if (!edition) notFound();
  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">
            <Link href={guidesPath()} className={linkClass}>Physcratic Guides</Link>, Edition {edition.number}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{edition.title}</h1>
        </div>
        <p className="text-muted-foreground">{edition.topics}</p>
        <p className="max-w-prose text-lg">{edition.summary}</p>
        <dl className="grid grid-cols-2 gap-4 rounded-lg border bg-muted/40 p-4 text-sm sm:grid-cols-4">
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Status</dt>
            <dd><StatusLabel status={edition.status} /></dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Version</dt>
            <dd className="font-medium">{edition.version}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Updated</dt>
            <dd className="font-medium"><time dateTime={edition.updated}>{formatGuideDate(edition.updated)}</time></dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Size</dt>
            <dd className="font-medium">{edition.pages} pages, {formatBytes(edition.bytes)}</dd>
          </div>
        </dl>
      </header>

      <PdfReader
        file={edition.pdf}
        label={edition.title}
        chapters={edition.chapters}
        pages={edition.pages}
        syncHash
        downloadIsPrimary
        mobileBar
      />

      {edition.chapters.length > 0 && (
        <section aria-labelledby="chapters" className="flex flex-col gap-4">
          <h2 id="chapters" className="text-xl font-semibold tracking-tight">Chapters</h2>
          <ol className="flex flex-col gap-1">
            {edition.chapters.map((chapter, index) => (
              <li key={`${chapter.page}-${chapter.title}`} className="flex flex-wrap items-center gap-x-2">
                <span className="text-muted-foreground tabular-nums">{index + 1}.</span>
                <a href={`#page=${chapter.page}`} className={linkClass}>{chapter.title}</a>
                <span className="text-sm text-muted-foreground">page {chapter.page}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="audience" className="flex flex-col gap-4">
        <h2 id="audience" className="text-xl font-semibold tracking-tight">Who it is for</h2>
        <p className="max-w-prose">{edition.audience}</p>
        {edition.prerequisites.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">What to know first</h3>
            <ul className="flex list-disc flex-col gap-1 pl-6">
              {edition.prerequisites.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        )}
      </section>

      <GuidesCredit />

      <section aria-labelledby="next" className="flex flex-col gap-2">
        <h2 id="next" className="text-xl font-semibold tracking-tight">Practise and report</h2>
        <ul className="flex flex-col">
          <li><Link href="/problems" className={linkClass}>Practise on Physcratic</Link></li>
          <li>
            <FeedbackLink
              variant="text"
              label="Report an error in this edition"
              errorRef={`guide ${edition.slug} ${edition.version}`}
              className="inline-flex min-h-11 items-center text-accent-foreground"
            />
          </li>
        </ul>
      </section>
    </article>
  );
}
