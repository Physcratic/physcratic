import type { GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

/** The status in words. Colour only adds to the text, it never carries it alone. */
export function StatusLabel({ status }: { status: GuideEdition["status"] }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-1 text-sm font-medium",
        status === "available" ? "border-primary bg-primary/10 text-foreground" : "border-border bg-muted text-foreground",
      )}
    >
      {status === "available" ? "Available" : "Coming soon"}
    </span>
  );
}
