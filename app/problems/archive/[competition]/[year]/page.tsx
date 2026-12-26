import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Layout from "@/components/kokonutui/layout";
import { YearHub } from "@/components/problems/archive-hubs";
import { jsonLdScript, problemListGraph } from "@/lib/seo/json-ld";
import { ARCHIVE_OG_IMAGE, archiveHubs, competitionBySlug, yearHubCopy, yearHubCrumbs, yearHubRows } from "@/lib/seo/archive-hubs";
import { baseOpenGraph } from "@/lib/site";

type Props = { params: Promise<{ competition: string; year: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return archiveHubs().flatMap((hub) => (hub.year === undefined ? [] : [{ competition: hub.competition.slug, year: String(hub.year) }]));
}

async function resolve(params: Props["params"]) {
  const { competition: slug, year: raw } = await params;
  const competition = competitionBySlug(slug);
  const year = Number(raw);
  if (!competition || !/^\d{4}$/.test(raw) || yearHubRows(competition, year).length === 0) return undefined;
  return { competition, year, path: `/problems/archive/${competition.slug}/${year}` };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hub = await resolve(params);
  if (!hub) return {};
  const { title, description } = yearHubCopy(hub.competition, hub.year);
  const path = hub.path;
  return { title, description, alternates: { canonical: path }, openGraph: { ...baseOpenGraph, title: `${title} | Physcratic`, description, url: path, images: [ARCHIVE_OG_IMAGE] } };
}

export default async function YearHubPage({ params }: Props) {
  const hub = await resolve(params);
  if (!hub) notFound();
  const { title, description } = yearHubCopy(hub.competition, hub.year);
  const items = yearHubRows(hub.competition, hub.year).map((row) => row.page);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(problemListGraph({ crumbs: yearHubCrumbs(hub.competition, hub.year), name: title, description, path: hub.path, items })) }}
      />
      <Layout view="problems" stickyHeader legal><YearHub competition={hub.competition} year={hub.year} /></Layout>
    </>
  );
}
