import { ArrowUp, MessageSquare } from "lucide-react";
import { MedalBadge } from "@/components/community/medal-badge";
import type { ForumAttribution } from "@/lib/forums";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function ForumByline({ attribution, createdAt }: { attribution: ForumAttribution; createdAt: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
      <span className="font-medium [overflow-wrap:anywhere]">
        {attribution.kind === "public" ? attribution.displayName : "Community member"}
      </span>
      {attribution.kind === "public" && attribution.medals.map(medal => <MedalBadge key={medal.id} medal={medal} />)}
      <time dateTime={createdAt} className="text-muted-foreground">{dateFormat.format(new Date(createdAt))}</time>
    </div>
  );
}

export function ForumCounts({ votes, replies }: { votes: number; replies?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <ArrowUp aria-hidden="true" className="size-4" />
        {votes} {votes === 1 ? "upvote" : "upvotes"}
      </span>
      {replies !== undefined && (
        <span className="inline-flex items-center gap-1.5">
          <MessageSquare aria-hidden="true" className="size-4" />
          {replies} {replies === 1 ? "reply" : "replies"}
        </span>
      )}
    </div>
  );
}
