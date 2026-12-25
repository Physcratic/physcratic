import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedbackLink } from "@/components/feedback-link";
import { ArrowUpRight, Download } from "lucide-react";
import { MobileAction } from "@/components/guides/mobile-action";
import { Rail, RailItem } from "@/components/guides/rail";
import { VolumeReader } from "@/components/guides/volume-reader";
import { asideArea, columnHeading, columns, mainArea, panel, primaryAction, quietLink, railArea, railSticky, secondaryAction } from "@/components/guides/styles";
import { cn } from "@/lib/utils";
import { GuidesCredit } from "@/components/guides/guides-credit";
import { StatusLabel } from "@/components/guides/status-label";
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

/** Series link and volume number, the title, then a short line and the status. Full width above the columns. */
function VolumeHeader({ edition, lead }: { edition: AvailableEdition | ComingSoonEdition; lead: string }) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          <Link href={guidesPath()} className={quietLink}>{GUIDES_NAME}</Link>, {volumeLabel(edition)}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{edition.title}</h1>
      </div>
      <p className="max-w-prose text-lg">{lead}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <StatusLabel status={edition.status} />
        {edition.status === "available" && (
          <span className="text-sm text-muted-foreground">{edition.version}, {edition.pages} pages, {formatBytes(edition.bytes)}</span>
        )}
      </div>
    </header>
  );
}

/** Labels sit 4 px above their values. Groups are 16 px apart. */
function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

/** Practise and, for an available volume, report an error. */
function MoreLinks({ edition }: { edition: AvailableEdition | ComingSoonEdition }) {
  return (
    <section aria-labelledby="next" className="flex flex-col gap-2">
      <h2 id="next" className={columnHeading}>{edition.status === "available" ? "Practise and report" : "Other volumes and practice"}</h2>
      <ul className="flex flex-col">
        {edition.status !== "available" && <li><Link href={guidesPath()} className={quietLink}>See all volumes</Link></li>}
        <li><Link href="/problems" className={quietLink}>Practise on Physcratic</Link></li>
        {edition.status === "available" && (
          <li>
            <FeedbackLink
              variant="text"
              label="Report an error in this volume"
              errorRef={`guide ${edition.slug} ${edition.version}`}
              className={cn(quietLink, "hover:text-accent-foreground")}
            />
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * A coming soon volume in the same frame: every volume on the left with this one marked, what it covers in the
 * middle, and the details, the main action (reading the first volume that is out), the credit and practice on the
 * right. No reader, file or form.
 */
function ComingSoonPage({ edition }: { edition: ComingSoonEdition }) {
  const first = firstAvailableEdition();
  const editions = guideEditions();
  return (
    <article data-wide="" data-coming-soon="" className="flex flex-col gap-8">
      <VolumeHeader edition={edition} lead="Part of Physcratic Physics Guides, free PDF handouts from the basics to IPhO level. This volume is not out yet." />
      <div className={columns}>
        <div data-area="rail" className={railArea}>
          <div className={railSticky}>
            <Rail title="Volumes" count={editions.length}>
              <ol data-volume-rail="" className="flex flex-col gap-1">
                {editions.map((volume) => (
                  <RailItem
                    key={volume.slug}
                    number={volume.number}
                    href={guidesPath(volume.slug)}
                    title={volume.title}
                    detail={volume.status === "available" ? "Available" : "Coming soon"}
                    current={volume.slug === edition.slug}
                    currentKind="page"
                  />
                ))}
              </ol>
            </Rail>
          </div>
        </div>
        <section data-area="main" aria-labelledby="covers" className={cn(mainArea, panel, "flex flex-col gap-4 self-start border-dashed bg-muted/40")}>
          <h2 id="covers" className="text-2xl font-semibold tracking-tight">What this volume covers</h2>
          <p className="max-w-prose text-lg">{coverageSentence(edition)}</p>
          <p className="max-w-prose text-muted-foreground">
            When it is out, this page will have the reader and a free PDF download.
          </p>
        </section>
        <div data-area="aside" className={cn(asideArea, "flex flex-col gap-8")}>
          <section aria-labelledby="details" className={cn(panel, "flex flex-col gap-4")}>
            <h2 id="details" className={columnHeading}>Details</h2>
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Status"><StatusLabel status={edition.status} /></Detail>
              <Detail label="Volume">{edition.number} of {editions.length}</Detail>
              <div className="col-span-2 flex flex-col gap-1">
                <dt className="text-sm text-muted-foreground">Topics</dt>
                <dd className="text-sm">{edition.topics}</dd>
              </div>
            </dl>
            {first && (
              <Link href={guidesPath(first.slug)} data-control="" className={cn(primaryAction, "hidden w-full sm:inline-flex")}>
                Read {volumeLabel(first)}
                <span className="sr-only">, {first.title}</span>
              </Link>
            )}
          </section>
          <GuidesCredit />
          <MoreLinks edition={edition} />
        </div>
      </div>
      {first && (
        <MobileAction href={guidesPath(first.slug)}>
          Read {volumeLabel(first)}
          <span className="sr-only">, {first.title}</span>
        </MobileAction>
      )}
    </article>
  );
}

export default async function EditionPage({ params }: { params: Params }) {
  const edition = findEdition((await params).slug);
  if (!edition) notFound();
  if (edition.status !== "available") return <ComingSoonPage edition={edition} />;
  const aside = (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="details" className={cn(panel, "flex flex-col gap-4")}>
        <h2 id="details" className={columnHeading}>Details</h2>
        <dl className="grid grid-cols-2 gap-4">
          <Detail label="Version">{edition.version}</Detail>
          <Detail label="Updated"><time dateTime={edition.updated}>{formatGuideDate(edition.updated)}</time></Detail>
          <Detail label="Pages">{edition.pages}</Detail>
          <Detail label="Size">{formatBytes(edition.bytes)}</Detail>
        </dl>
        <div className="flex flex-col gap-2">
          {/* On a phone Download PDF is in the bar at the bottom of the screen. */}
          <a href={edition.pdf} download data-control="" className={cn(primaryAction, "hidden w-full sm:inline-flex")}>
            <Download aria-hidden="true" />
            Download PDF
          </a>
          <a href={`${edition.pdf}#page=1`} target="_blank" rel="noopener noreferrer" data-control="" className={cn(secondaryAction, "w-full")}>
            <ArrowUpRight aria-hidden="true" />
            Open PDF
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </section>
      <section aria-labelledby="audience" className="flex flex-col gap-2">
        <h2 id="audience" className={columnHeading}>Who it is for</h2>
        <p className="max-w-prose text-sm">{edition.audience}</p>
        {edition.prerequisites.length > 0 && (
          <div className="flex flex-col gap-1 pt-2">
            <h3 className="text-sm font-semibold">What to know first</h3>
            <ul className="flex list-disc flex-col gap-1 pl-6 text-sm">
              {edition.prerequisites.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        )}
      </section>
      <GuidesCredit />
      <MoreLinks edition={edition} />
    </div>
  );
  return (
    <article data-wide="" className="flex flex-col gap-8">
      <VolumeHeader edition={edition} lead={edition.summary} />
      <div className={columns}>
        <VolumeReader file={edition.pdf} label={edition.title} chapters={edition.chapters} pages={edition.pages} aside={aside} />
      </div>
    </article>
  );
}
