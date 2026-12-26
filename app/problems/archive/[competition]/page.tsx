import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Layout from "@/components/kokonutui/layout";
import { CompetitionHub } from "@/components/problems/archive-hubs";
import { jsonLdScript, problemListGraph } from "@/lib/seo/json-ld";
import { ARCHIVE_OG_IMAGE, archiveHubs, competitionBySlug, competitionHubCopy, competitionHubCrumbs, competitionYears, yearHubPath } from "@/lib/seo/archive-hubs";
import { baseOpenGraph } from "@/lib/site";

type Props = { params: Promise<{ competition: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return archiveHubs().filter((hub) => hub.year === undefined).map((hub) => ({ competition: hub.competition.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const competition = competitionBySlug((await params).competition);
  if (!competition) return {};
  const { title, description } = competitionHubCopy(competition);
  const path = `/problems/archive/${competition.slug}`;
  return { title, description, alternates: { canonical: path }, openGraph: { ...baseOpenGraph, title: `${title} | Physcratic`, description, url: path, images: [ARCHIVE_OG_IMAGE] } };
}

export default async function CompetitionHubPage({ params }: Props) {
  const competition = competitionBySlug((await params).competition);
  if (!competition || competitionYears(competition).length === 0) notFound();
  const { title, description } = competitionHubCopy(competition);
  const path = `/problems/archive/${competition.slug}`;
  const items = competitionYears(competition).map(({ year }) => ({ title: `${competition.code} ${year} problems`, path: yearHubPath(competition, year) }));
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(problemListGraph({ crumbs: competitionHubCrumbs(competition), name: title, description, path, items })) }}
      />
      <Layout view="problems" stickyHeader legal><CompetitionHub competition={competition} /></Layout>
    </>
  );
}
