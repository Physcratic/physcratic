import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ForumComposer } from "@/components/forums/forum-composer";
import { ForumFeed, ForumFiltersNav, ForumPage } from "@/components/forums/forum-page";
import { PersistentForum } from "@/components/forums/forum-persistent";
import { forumFilters, type ForumFilters } from "@/lib/forums";
import { forumsEnabled, forumsPersistentConfig, forumsLocalRequest, loadForum } from "@/lib/forums-gate";

async function Posts({ filters }: { filters: ForumFilters }) {
  const forum = await loadForum(() => import("@/lib/forums-fixtures"));
  if (forum.state === "disabled") notFound();
  if (forum.state === "unavailable") return <p role="alert" className="py-6">Posts are unavailable. Try reloading the page.</p>;
  return <ForumFeed posts={forum.data.forumFeed(filters)} />;
}

export default async function ForumsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!forumsEnabled()) notFound();
  const filters = forumFilters(await searchParams);
  const persistent = forumsPersistentConfig();
  if (persistent) {
    if (!forumsLocalRequest(await headers(), persistent.host)) notFound();
    return <ForumPage><PersistentForum page="feed" key={`${filters.category}:${filters.sort}`} filters={filters}
      writes={persistent.writes} navigation={<ForumFiltersNav filters={filters} />} /></ForumPage>;
  }

  return (
    <ForumPage>
      <div className="space-y-3 pb-4">
        <h1 className="text-3xl font-semibold tracking-tight">Forums</h1>
        <p className="text-sm leading-6 text-muted-foreground">Browse sample discussions. Posting, replies and voting are unavailable.</p>
        <ForumComposer />
      </div>
      <ForumFiltersNav filters={filters} />
      <Suspense key={`${filters.category}:${filters.sort}`} fallback={<p role="status" className="py-6 text-sm">Loading posts…</p>}>
        <Posts filters={filters} />
      </Suspense>
    </ForumPage>
  );
}
