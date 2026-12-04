import type { PublicMedal } from "@/lib/community/achievements";

export const forumCategories = {
  physics: "Physics",
  olympiad: "Olympiad preparation",
  general: "General",
} as const;

export type ForumCategory = keyof typeof forumCategories;
export type ForumFilters = { category: ForumCategory | "all"; sort: "new" | "top" };
export const forumTitleLimit = 160;
export const forumBodyLimit = 4000;

export function forumFilters(query: Record<string, string | string[] | undefined>): ForumFilters {
  const category = query.category;
  return {
    category: category === "physics" || category === "olympiad" || category === "general" ? category : "all",
    sort: query.sort === "top" ? "top" : "new",
  };
}

export type ForumAttribution =
  | { kind: "public"; displayName: string; medals: readonly PublicMedal[] }
  | { kind: "neutral" };

export type ForumPost = {
  id: string;
  title: string;
  category: ForumCategory;
  attribution: ForumAttribution;
  createdAt: string;
  votes: number;
  replyCount: number;
};

type ReplyBase = { id: string; depth: number; replies: ForumReply[] };

export type ForumReply = ReplyBase & (
  | { kind: "deleted" }
  | { kind: "visible"; attribution: ForumAttribution; body: string; createdAt: string; votes: number }
);

export type ForumFeedPost = ForumPost & { preview: string };
export type ForumThread = ForumPost & { body: string; replies: ForumReply[] };

export class ForumMutationUnconfirmed extends Error {}
