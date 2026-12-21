import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { ForumBack, ForumPage, ForumThreadView } from "@/components/forums/forum-page";
import { PersistentForum } from "@/components/forums/forum-persistent";
import { forumsPersistentConfig, forumsLocalRequest, loadForum } from "@/lib/forums-gate";

export default async function ForumThreadPage({ params }: { params: Promise<{ postId: string }> }) {
  const { postId } = await params;
  const persistent = forumsPersistentConfig();
  if (persistent) {
    if (!forumsLocalRequest(await headers(), persistent.host) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(postId)) notFound();
    return <ForumPage><PersistentForum key={postId} page={{ postId }} writes={persistent.writes} /></ForumPage>;
  }
  const forum = await loadForum(() => import("@/lib/forums-fixtures"));
  if (forum.state === "disabled") notFound();

  if (forum.state === "unavailable") {
    return (
      <ForumPage>
        <ForumBack />
        <h1 className="text-2xl font-semibold">Thread unavailable</h1>
        <p role="alert" className="mt-2 text-sm">Try reloading the page.</p>
      </ForumPage>
    );
  }

  const thread = forum.data.forumThread(postId);
  if (!thread) notFound();
  return <ForumPage><ForumThreadView thread={thread} /></ForumPage>;
}
