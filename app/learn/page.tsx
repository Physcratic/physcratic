import Link from "next/link";
import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { formatDate, learnPath, publishedArticles } from "@/lib/learn/articles";
import type { Article } from "@/lib/learn/types";
import { guidesPath, nextEdition } from "@/lib/guides/editions";
import { jsonLdScript, learnHubGraph } from "@/lib/seo/json-ld";
import { baseOpenGraph } from "@/lib/site";

const TITLE = "Olympiad preparation and using Physcratic";
const DESCRIPTION =
  "Articles on preparing for IPhO, APhO and EuPhO with sources, and how to use Physcratic and write a problem. Physcratic Guides handouts are on the way.";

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

const linkClass =
  "rounded-sm text-accent-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const groups = [
  { id: "olympiad-preparation", title: "Olympiad preparation", articles: publishedArticles.filter((article) => article.kind !== "product") },
  { id: "using-physcratic", title: "Using Physcratic", articles: publishedArticles.filter((article) => article.kind === "product") },
].filter((group) => group.articles.length > 0);

function ArticleCard({ article }: { article: Article }) {
  return (
    <Card className="relative transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50">
      <CardHeader>
        <h3 className="text-xl font-semibold leading-snug tracking-tight">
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
  const next = nextEdition();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(learnHubGraph({ title: TITLE, description: DESCRIPTION, articles: publishedArticles })) }}
      />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Learn</h1>
      <p className="mt-4 max-w-prose text-lg text-muted-foreground">
        Learn how to use Physcratic, publish a problem or plan your physics
        olympiad study.
      </p>
      <p className="mt-4 max-w-prose text-sm text-muted-foreground">
        For olympiad dates and entry rules, confirm details with your national
        organiser and the current host site. Physcratic does not run these olympiads.
      </p>
      <section aria-labelledby="physcratic-guides" className="mt-8 flex flex-col gap-2 rounded-lg border bg-primary/5 p-4 sm:p-6">
        <h2 id="physcratic-guides" className="text-xl font-semibold tracking-tight">Physcratic Guides</h2>
        <p className="max-w-prose text-muted-foreground">
          Free PDF handouts from the basics to IPhO level, coming in numbered editions.
          {next ? ` Edition ${next.number}, ${next.title}, comes next.` : ""}
        </p>
        <Link href={guidesPath()} className={`${linkClass} inline-flex min-h-11 w-fit items-center`}>
          See all editions
        </Link>
      </section>
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={group.id} className="mt-8 flex flex-col gap-4">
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
    </>
  );
}
