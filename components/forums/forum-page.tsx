import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Layout from "@/components/kokonutui/layout";
import { cn } from "@/lib/utils";
import { forumCategories, type ForumFeedPost, type ForumFilters, type ForumReply, type ForumThread } from "@/lib/forums";
import { ForumByline, ForumCounts } from "./forum-display";
import { ForumText } from "./forum-text";

export function ForumPage({ children }: { children: ReactNode }) {
  return (
    <Layout view="overview" section="forums">
      <div className="mx-auto min-w-0 max-w-3xl">{children}</div>
    </Layout>
  );
}

const filterClass = "inline-flex min-h-11 items-center rounded-md px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function filterHref({ category, sort }: ForumFilters) {
  const params = new URLSearchParams();
  if (category !== "all") params.set("category", category);
  if (sort !== "new") params.set("sort", sort);
  return params.size ? "/forums?" + params : "/forums";
}

export function ForumFiltersNav({ filters }: { filters: ForumFilters }) {
  const categories = [["all", "All posts"], ...Object.entries(forumCategories)] as const;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
      <nav aria-label="Forum categories" className="flex flex-wrap gap-1">
        {categories.map(([key, label]) => {
          const category = key as ForumFilters["category"];
          const selected = category === filters.category;
          return (
            <Link key={key} href={filterHref({ ...filters, category })} aria-current={selected ? "true" : undefined}
              className={cn(filterClass, selected ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              {label}
            </Link>
          );
        })}
      </nav>
      <nav aria-label="Sort posts" className="flex gap-1 rounded-md bg-muted/60 p-0.5">
        {(["new", "top"] as const).map(sort => (
          <Link key={sort} href={filterHref({ ...filters, sort })} aria-current={sort === filters.sort ? "true" : undefined}
            className={cn(filterClass, sort === filters.sort ? "bg-background font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {sort === "new" ? "New" : "Top"}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function ForumFeed({ posts }: { posts: readonly ForumFeedPost[] }) {
  if (!posts.length) return <p className="py-7 text-sm text-muted-foreground">No posts in this category.</p>;

  return (
    <ul className="divide-y" aria-label="Forum posts">
      {posts.map(post => (
        <li key={post.id}>
          <article className="space-y-2 py-4 sm:py-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="rounded-md bg-muted px-2 py-1 text-sm font-medium text-muted-foreground">{forumCategories[post.category]}</p>
              <ForumByline attribution={post.attribution} createdAt={post.createdAt} />
            </div>
            <h2 className="text-lg font-semibold leading-snug tracking-tight [overflow-wrap:anywhere] sm:text-xl">
              <Link href={`/forums/${post.id}`} className="inline-flex min-h-11 items-center rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {post.title}
              </Link>
            </h2>
            <p className="text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{post.preview}</p>
            <ForumCounts votes={post.votes} replies={post.replyCount} />
          </article>
        </li>
      ))}
    </ul>
  );
}

export function ForumBack() {
  return (
    <Link href="/forums" className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <ArrowLeft aria-hidden="true" className="size-4" /> Back to Forums
    </Link>
  );
}

function ReplyList({ replies, nested = false }: { replies: readonly ForumReply[]; nested?: boolean }) {
  return (
    <ul className={cn("min-w-0 space-y-4", nested && "mt-4 border-l border-ring/40 pl-2 sm:pl-4")} aria-label={nested ? "Nested replies" : "Replies"}>
      {replies.map(reply => (
        <li key={reply.id} data-reply-depth={reply.depth} className="min-w-0">
          {reply.kind === "deleted" ? (
            <p className="text-sm italic text-muted-foreground">This reply was deleted.</p>
          ) : (
            <div className="min-w-0 space-y-2">
              <ForumByline attribution={reply.attribution} createdAt={reply.createdAt} />
              <ForumText value={reply.body} />
              <ForumCounts votes={reply.votes} />
            </div>
          )}
          {reply.replies.length > 0 && <ReplyList replies={reply.replies} nested />}
        </li>
      ))}
    </ul>
  );
}

export function ForumThreadView({ thread }: { thread: ForumThread }) {
  const replyCount = (replies: readonly ForumReply[]): number =>
    replies.reduce((count, reply) => count + 1 + replyCount(reply.replies), 0);
  const shownReplies = replyCount(thread.replies);

  return (
    <div className="space-y-5">
      <ForumBack />
      <article className="space-y-4">
        <header className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">{forumCategories[thread.category]}</p>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{thread.title}</h1>
          <ForumByline attribution={thread.attribution} createdAt={thread.createdAt} />
        </header>
        <ForumText value={thread.body} />
        <ForumCounts votes={thread.votes} replies={thread.replyCount} />
      </article>
      <section aria-labelledby="forum-discussion" className="space-y-4 border-t pt-5">
        <div className="space-y-1">
          <h2 id="forum-discussion" className="text-lg font-semibold">Discussion</h2>
          <p className="text-sm text-muted-foreground">Replies and voting are unavailable in this preview.</p>
          {thread.replyCount > shownReplies && (
            <p className="text-sm text-muted-foreground">Showing {shownReplies} sample replies.</p>
          )}
        </div>
        {thread.replies.length ? <ReplyList replies={thread.replies} /> : <p className="text-sm">No replies yet.</p>}
      </section>
    </div>
  );
}
