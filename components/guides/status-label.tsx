import { Check, Clock } from "lucide-react";
import type { GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

/**
 * The status in words, with an icon. Colour only adds to them, it never carries the status alone. It sits inside
 * rounded-lg panels with p-4 or more, so by the nested radius rule (outer radius minus padding, at least 0) it is square.
 */
export function StatusLabel({ status }: { status: GuideEdition["status"] }) {
  const available = status === "available";
  const Icon = available ? Check : Clock;
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex w-fit items-center gap-2 rounded-none border px-2 py-1 text-sm font-medium text-foreground",
        available ? "border-primary bg-primary/10" : "border-dashed border-border bg-muted",
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {available ? "Available" : "Coming soon"}
    </span>
  );
}
