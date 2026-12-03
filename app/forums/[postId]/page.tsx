import { notFound } from "next/navigation";
import { ForumBack, ForumPage, ForumThreadView } from "@/components/forums/forum-page";
import { loadForum } from "@/lib/forums-gate";

export default async function ForumThreadPage({ params }: { params: Promise<{ postId: string }> }) {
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

  const { postId } = await params;
  const thread = forum.data.forumThread(postId);
  if (!thread) notFound();
  return <ForumPage><ForumThreadView thread={thread} /></ForumPage>;
}
