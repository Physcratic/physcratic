import { CircleCheck, Clock, FileSearch } from "lucide-react";
import { statusText, type GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

/**
 * The status in words with its own icon: a check in a circle for Available, a magnifier on a page for In review, a
 * clock for Coming soon. No box and no colour of its own, so it never relies on colour and never needs a nested radius.
 */
export function StatusLabel({ edition, className }: { edition: GuideEdition; className?: string }) {
  const text = statusText(edition);
  const Icon = text === "Available" ? CircleCheck : text === "In review" ? FileSearch : Clock;
  return (
    <span data-status={edition.status} data-status-text={text} className={cn("inline-flex w-fit items-center gap-2 text-sm font-medium text-foreground", className)}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {text}
    </span>
  );
}
