import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedbackLink } from "@/components/feedback-link";
import { PdfReader } from "@/components/pdf/pdf-reader";
import { GuidesCredit } from "@/components/guides/guides-credit";
import { StatusLabel } from "@/components/guides/status-label";
import { guidesLinkClass as linkClass } from "@/components/guides/series-intro";
import {
  GUIDES_NAME,
  coverageSentence,
  editionDescription,
  editionIndexable,
  editionPageTitle,
  findEdition,
  firstAvailableEdition,
  formatBytes,
  formatGuideDate,
  guideEditions,
  guidesPath,
  volumeLabel,
  type AvailableEdition,
  type ComingSoonEdition,
} from "@/lib/guides/editions";
import { baseOpenGraph } from "@/lib/site";

type Params = Promise<{ slug: string }>;

/**
 * Every volume has a page, generated at build. An available volume shows the reader and its download. A coming soon
 * volume shows a preview with no file, marked noindex. An unknown slug is a 404.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return guideEditions().map((edition) => ({ slug: edition.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const edition = findEdition((await params).slug);
  if (!edition) return {};
  const title = editionPageTitle(edition);
  const description = editionDescription(edition);
  const url = guidesPath(edition.slug);
  return {
    title,
    description,
    alternates: { canonical: url },
    ...(editionIndexable(edition) ? {} : { robots: { index: false, follow: true } }),
    openGraph: {
      ...baseOpenGraph,
      title,
      description,
      url,
      ...(edition.status === "available"
        ? { images: [{ url: edition.cover.src, width: edition.cover.width, height: edition.cover.height, alt: edition.cover.alt }] }
        : {}),
    },
  };
}

/** Series link and volume number, then the title. The same on both kinds of page. */
function VolumeHeading({ edition }: { edition: AvailableEdition | ComingSoonEdition }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">
        <Link href={guidesPath()} className={linkClass}>{GUIDES_NAME}</Link>, {volumeLabel(edition)}
      </p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{edition.title}</h1>
    </div>
  );
}

/** A coming soon volume: what it covers, its status and the way back to the series. No reader, file or form. */
function ComingSoonPage({ edition }: { edition: ComingSoonEdition }) {
  const first = firstAvailableEdition();
  return (
    <article className="flex flex-col gap-8" data-coming-soon="">
      <header className="flex flex-col gap-4">
        <VolumeHeading edition={edition} />
        <StatusLabel status={edition.status} />
        <p className="text-muted-foreground">{edition.topics}</p>
      </header>

      <section aria-labelledby="covers" className="flex flex-col gap-4 rounded-lg border border-dashed bg-muted/40 p-4 sm:p-6">
        <h2 id="covers" className="text-xl font-semibold tracking-tight">What this volume covers</h2>
        <p className="max-w-prose text-lg">{coverageSentence(edition)}</p>
        <p className="max-w-prose text-muted-foreground">
          It is not out yet. When it is, this page will have the reader and a free PDF download.
        </p>
      </section>

      <GuidesCredit />

      <section aria-labelledby="next" className="flex flex-col gap-2">
        <h2 id="next" className="text-xl font-semibold tracking-tight">Other volumes and practice</h2>
        <ul className="flex flex-col">
          {first && (
            <li>
              <Link href={guidesPath(first.slug)} className={linkClass}>
                Read {volumeLabel(first)}, {first.title}
              </Link>
            </li>
          )}
          <li><Link href={guidesPath()} className={linkClass}>See all volumes</Link></li>
          <li><Link href="/problems" className={linkClass}>Practise on Physcratic</Link></li>
        </ul>
      </section>
    </article>
  );
}

export default async function EditionPage({ params }: { params: Params }) {
  const edition = findEdition((await params).slug);
  if (!edition) notFound();
  if (edition.status !== "available") return <ComingSoonPage edition={edition} />;
  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <VolumeHeading edition={edition} />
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
              label="Report an error in this volume"
              errorRef={`guide ${edition.slug} ${edition.version}`}
              className="inline-flex min-h-11 items-center text-accent-foreground"
            />
          </li>
        </ul>
      </section>
    </article>
  );
}
