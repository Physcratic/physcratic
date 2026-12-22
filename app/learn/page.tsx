import Link from "next/link";
import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { formatDate, learnPath, publishedArticles } from "@/lib/learn/articles";
import type { Article } from "@/lib/learn/types";
import { guideEditions } from "@/lib/guides/editions";
import { SeriesIntro } from "@/components/guides/series-intro";
import { VolumeList } from "@/components/guides/volume-list";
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

function ArticleCard({ article }: { article: Article }) {
  return (
    <Card className="relative focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40 motion-safe:transition-colors">
      <CardHeader className="gap-2 space-y-0">
        <h3 className="text-lg font-semibold leading-snug tracking-tight">
          <Link
            href={learnPath(article.slug)}
            className="text-accent-foreground underline underline-offset-4 after:absolute after:inset-0 focus-visible:outline-none"
          >
            {article.title}
          </Link>
        </h3>
        <CardDescription className="max-w-prose">
          {article.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>Updated <time dateTime={article.updated}>{formatDate(article.updated)}</time></span>
        <span>{article.readingMinutes} min read</span>
      </CardContent>
    </Card>
  );
}

export default function LearnPage() {
  return (
    <div className="flex flex-col gap-8">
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
      <section aria-labelledby="physcratic-physics-guides" className="flex flex-col gap-4">
        <SeriesIntro level={2} credit seeAll />
        <VolumeList editions={guideEditions()} heading="h3" />
      </section>
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={group.id} className="flex flex-col gap-4">
          <h2 id={group.id} className="text-2xl font-semibold tracking-tight">{group.title}</h2>
          <ul className="grid gap-4">
            {group.articles.map((article) => (
              <li key={article.slug}>
                <ArticleCard article={article} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
