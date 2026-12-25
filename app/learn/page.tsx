import Link from "next/link";
import type { Metadata } from "next";
import { formatDate, learnPath, publishedArticles } from "@/lib/learn/articles";
import type { Article } from "@/lib/learn/types";
import { firstAvailableEdition, guideEditions, guidesPath, volumeLabel } from "@/lib/guides/editions";
import { MobileAction } from "@/components/guides/mobile-action";
import { SeriesProgress } from "@/components/guides/series-progress";
import { VolumeLedger } from "@/components/guides/volume-ledger";
import { asideArea, columnHeading, columns, mainArea, panel, railArea, railSticky } from "@/components/guides/styles";
import { cn } from "@/lib/utils";
import { jsonLdScript, learnHubGraph } from "@/lib/seo/json-ld";
import { baseOpenGraph } from "@/lib/site";

const TITLE = "Free physics guides and olympiad articles";
const DESCRIPTION =
  "Physcratic Physics Guides, free PDF handouts from the basics to IPhO level, then articles on olympiad preparation and on using Physcratic.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: learnPath() },
  openGraph: {
    ...baseOpenGraph,
    title: TITLE,
    description: DESCRIPTION,
    url: learnPath(),
  },
};

const groups = [
  { id: "olympiad-preparation", title: "Olympiad preparation", articles: publishedArticles.filter((article) => article.kind !== "product") },
  { id: "using-physcratic", title: "Using Physcratic", articles: publishedArticles.filter((article) => article.kind === "product") },
].filter((group) => group.articles.length > 0);

/** One article as a compact row: the title link opens the row, then its reading time and date. */
function ArticleRow({ article }: { article: Article }) {
  return (
    <article className="relative flex flex-col gap-1 rounded-2xl p-4 focus-within:ring-2 focus-within:ring-ring hover:bg-muted/60 active:bg-muted motion-safe:transition-colors">
      <h3 className="font-semibold leading-snug">
        <Link
          href={learnPath(article.slug)}
          className="rounded-sm text-accent-foreground underline decoration-1 underline-offset-4 after:absolute after:inset-0 after:rounded-2xl hover:decoration-2 focus-visible:outline-none"
        >
          {article.title}
        </Link>
      </h3>
      <p className="text-sm text-muted-foreground">
        {article.readingMinutes} min read, updated <time dateTime={article.updated}>{formatDate(article.updated)}</time>
      </p>
    </article>
  );
}

/**
 * Three columns from 1280 px: series progress (sticky), the eight volumes as the main focus, and the articles as a
 * compact list. Two columns on a tablet, with the articles under the volumes. One column on a phone, in that order,
 * with Read Volume 1 at the bottom of the screen.
 */
export default function LearnPage() {
  const first = firstAvailableEdition();
  return (
    <div data-wide="" className="flex flex-col gap-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(learnHubGraph({ title: TITLE, description: DESCRIPTION, articles: publishedArticles })) }}
      />
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Learn</h1>
        <p className="max-w-prose text-lg text-muted-foreground">
          Free physics handouts from the basics to IPhO level, then articles on olympiad preparation and on using Physcratic.
        </p>
      </div>
      <div className={columns}>
        <div data-area="rail" className={railArea}>
          <div className={railSticky}>
            <SeriesProgress credit />
          </div>
        </div>
        <section data-area="main" aria-labelledby="physcratic-physics-guides" className={cn(mainArea, "flex flex-col gap-4")}>
          <div className="flex flex-col gap-2">
            <h2 id="physcratic-physics-guides" className="text-2xl font-semibold tracking-tight">Physcratic Physics Guides</h2>
            <p className="max-w-prose text-muted-foreground">
              Free PDF handouts that take you from the basics to IPhO level, in eight numbered volumes.
            </p>
          </div>
          <VolumeLedger editions={guideEditions()} heading="h3" />
        </section>
        <div data-area="aside" className={cn(asideArea, "flex flex-col gap-8")}>
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={group.id} className="flex flex-col gap-2">
              <h2 id={group.id} className={columnHeading}>{group.title}</h2>
              <ul className={cn(panel, "flex flex-col p-2")}>
                {group.articles.map((article, index) => (
                  <li key={article.slug} className={cn(index > 0 && "border-t border-border/60")}>
                    <ArticleRow article={article} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {first && (
        <MobileAction href={guidesPath(first.slug)}>
          Read {volumeLabel(first)}
          <span className="sr-only">, {first.title}</span>
        </MobileAction>
      )}
    </div>
  );
}
