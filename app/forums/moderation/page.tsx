import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ForumPage } from "@/components/forums/forum-page";
import { PersistentForum } from "@/components/forums/forum-persistent";
import { forumsPersistentConfig, forumsLocalRequest } from "@/lib/forums-gate";

export default async function ForumModerationPage() {
  const persistent = forumsPersistentConfig();
  if (!persistent || !forumsLocalRequest(await headers(), persistent.host)) notFound();
  return <ForumPage><PersistentForum page="moderation" writes={persistent.writes} /></ForumPage>;
}
