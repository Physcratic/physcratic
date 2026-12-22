import type { GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

/**
 * The status in words. Colour only adds to the text, it never carries it alone. It always sits inside a rounded-lg
 * card or panel with p-4 or more, so by the nested radius rule (outer radius minus padding, at least 0) it is square.
 */
export function StatusLabel({ status }: { status: GuideEdition["status"] }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-none border px-2 py-1 text-sm font-medium",
        status === "available" ? "border-primary bg-primary/10 text-foreground" : "border-border bg-muted text-foreground",
      )}
    >
      {status === "available" ? "Available" : "Coming soon"}
    </span>
  );
}
