import { CircleCheck, Clock } from "lucide-react";
import type { GuideEdition } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

/**
 * The status in words with its own icon: a check in a circle for Available, a clock for Coming soon. No box and no
 * colour of its own, so it never relies on colour and never needs a nested radius.
 */
export function StatusLabel({ status, className }: { status: GuideEdition["status"]; className?: string }) {
  const available = status === "available";
  const Icon = available ? CircleCheck : Clock;
  return (
    <span data-status={status} className={cn("inline-flex w-fit items-center gap-2 text-sm font-medium text-foreground", className)}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {available ? "Available" : "Coming soon"}
    </span>
  );
}
