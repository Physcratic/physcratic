import { publicSolutionsEnabled, publicSolutionPolicy } from "@/lib/authored-solution-policy";
import { publicSolutionPath } from "@/lib/authored-public-solution-contracts";
import { parsePublicSolution } from "@/lib/authored-public-hints";
import { PublicSolutionView } from "@/components/authored/public-solution-panel";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { authoredPath, authoredSeoEnabled } from "@/lib/authored-discovery";
import type { AuthoredDiscoveryResult } from "@/lib/authored-discovery-server";
import { jsonLdScript } from "@/lib/seo/json-ld";
import { baseOpenGraph, siteUrl } from "@/lib/site";
import { z } from "zod";
import { StudentPageClient } from "@/components/authored/student-page-client";
import { authoredAttributionEnabled } from "@/lib/authored-attribution-route";
import { publicStudentRevision, type PublicRevision } from "@/lib/authored-student";
import { personalCompletionsEnabled } from "@/lib/personal-completions-route";
import { practicePointsEnabled } from "@/lib/practice-points-flag";
import {communityModerationUiEnabled} from '@/lib/community/moderation-route';
import {communityProblemStatsEnabled} from '@/lib/community/problem-stats-route';
import {communityDiscussionReady as communityCommentsEnabled} from '@/lib/community/comments-route';
const privateMetadata: Metadata = {
  // Keep this interactive account/permission surface out of search engines.
  // Discovery is public in the library; no private or withdrawn title metadata,
  // sitemap entry, static generation or cached historical statement is emitted.
  title: "Authored problem",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * The published statement, read on the server through the same public read the API uses (published problems only,
 * private parts and solutions never included), so it is in the HTML before any script runs. Any failure returns
 * null and the page loads the statement in the browser as before. The page stays noindex.
 */
async function publishedRevision(id: string): Promise<PublicRevision | null> {
  try {
    const { problemAuthoringApi } = await import("@/lib/problem-authoring-server");
    const response = await problemAuthoringApi("public", new Request(`http://localhost/api/authored-problems/${id}`), id);
    if (!response.ok) return null;
    return publicStudentRevision(await response.json(), id);
  } catch {
    return null;
  }
}
type Props = { params: Promise<{ id: string }> };

// Next gives metadata and the page the same request headers object, including during
// error rendering. The weak key is request identity only, and is never derived from header values.
const requestReads = new WeakMap<object, { id: string; result: Promise<AuthoredDiscoveryResult> }>();

async function currentPublication(id: string) {
  const request = await headers();
  let read = requestReads.get(request);
  if (!read || read.id !== id) {
    const result = import("@/lib/authored-discovery-server")
      .then(async ({ readAuthoredDiscovery }) => readAuthoredDiscovery((await import("@/lib/db")).pool, id))
      .catch((): AuthoredDiscoveryResult => ({ kind: "unavailable" }));
    read = { id, result };
    requestReads.set(request, read);
  }
  const result = await read.result;
  if (result.kind === "absent") notFound();
  // Set the document failure before streaming any reader or problem-specific metadata.
  if (result.kind === "unavailable") throw new Error("The problem is temporarily unavailable.");
  return result;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!authoredSeoEnabled()) return privateMetadata;
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const { revision, seo } = await currentPublication(parsed.data.toLowerCase());
  if (!seo) return privateMetadata;
  const url = `${siteUrl()}${authoredPath(revision.problemId)}`;
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: { ...baseOpenGraph, title: seo.title, description: seo.description, url },
  };
}

export default async function AuthoredProblemPage({ params }: Props) {
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const problemId = parsed.data.toLowerCase();
  const discovery = authoredSeoEnabled() ? await currentPublication(problemId) : null;
  const initialRevision = discovery ? discovery.revision : await publishedRevision(problemId);
  const seo = discovery?.seo;
  let initialSolution = null;
  if (publicSolutionsEnabled() && initialRevision?.solutionPolicy === publicSolutionPolicy) {
    try {
      const { publicSolutionRoute } = await import("@/lib/authored-public-solution-route");
      const response = await publicSolutionRoute(new Request(`http://localhost${publicSolutionPath(initialRevision.problemId, initialRevision.id)}`), initialRevision.problemId);
      if (response.ok) initialSolution = parsePublicSolution(await response.json());
    } catch { /* The client retains retry and stale-publication recovery. */ }
  }
  return <>
    {seo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript({
      "@context": "https://schema.org",
      "@type": "LearningResource",
      name: seo.title,
      description: seo.description,
      url: `${siteUrl()}${authoredPath(problemId)}`,
      learningResourceType: "Problem",
      educationalUse: "practice",
      isAccessibleForFree: true,
      about: seo.topics.map(name => ({ "@type": "Thing", name })),
    }) }} />}
    <StudentPageClient
      problemId={problemId}
      initialRevision={initialRevision}
      initialSolution={initialSolution}
      publicSolutionsEnabled={publicSolutionsEnabled()}
      attributionEnabled={authoredAttributionEnabled()}
      moderationEnabled={communityModerationUiEnabled()}
      commentsEnabled={communityCommentsEnabled()}
      statsEnabled={communityProblemStatsEnabled()}
      completionsEnabled={personalCompletionsEnabled()}
      pointsEnabled={practicePointsEnabled()}
    />
    {initialSolution && <noscript><PublicSolutionView solution={initialSolution} /></noscript>}
  </>;
}
