import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ForumPage } from "@/components/forums/forum-page";
import { PersistentForum } from "@/components/forums/forum-persistent";
import { forumsLocalConfig, forumsLocalRequest } from "@/lib/forums-gate";

export default async function ForumModerationPage() {
  const local = forumsLocalConfig();
  if (!local || !forumsLocalRequest(await headers(), local.host)) notFound();
  return <ForumPage><PersistentForum page="moderation" writes={local.writes} /></ForumPage>;
}
