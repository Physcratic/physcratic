"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { columnHeading, secondaryAction } from "@/components/guides/styles";
import { cn } from "@/lib/utils";

/**
 * A jump list in the left column. From 768 px it is always open under its heading. On a phone the heading is a
 * button that shows and hides the list, so the main content comes first, or the list is left out when the page has
 * another way to jump.
 */
export function Rail({ title, count, phone = "disclosure", children }: { title: string; count: number; phone?: "disclosure" | "hidden"; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <nav aria-labelledby={`${id}-title`} className={cn("flex-col gap-2 md:flex", phone === "hidden" ? "hidden" : "flex")}>
      <h2 id={`${id}-title`} className={columnHeading}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          onClick={() => setOpen((value) => !value)}
          className={cn(secondaryAction, "w-full justify-between md:hidden")}
        >
          <span>{title} ({count})</span>
          <ChevronDown aria-hidden="true" className={cn("motion-safe:transition-transform", open && "rotate-180")} />
        </button>
        <span className="hidden md:inline">{title}</span>
      </h2>
      <div id={`${id}-list`} className={cn(open ? "block" : "hidden", "md:block")}>{children}</div>
    </nav>
  );
}

/**
 * One row of a jump list: the number, the title link, which opens the whole row, and a detail, either on the right
 * (a page number) or under the title (a status). The current row has a bar, bold text and a tint, and aria-current.
 */
export function RailItem({ number, href, title, detail, detailLabel, detailInline = false, current, currentKind }: {
  number: number; href: string; title: string; detail?: string; detailLabel?: string; detailInline?: boolean; current: boolean; currentKind: "page" | "location";
}) {
  return (
    <li
      data-current={current ? "" : undefined}
      className={cn(
        "relative grid min-h-11 items-baseline gap-x-2 gap-y-1 rounded-sm px-4 py-2 text-sm focus-within:ring-2 focus-within:ring-ring hover:bg-muted active:bg-muted/70 motion-safe:transition-colors",
        detailInline ? "grid-cols-[24px_minmax(0,1fr)_auto]" : "grid-cols-[24px_minmax(0,1fr)]",
        current && "bg-muted font-semibold before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-foreground",
      )}
    >
      <span aria-hidden="true" className="tabular-nums text-muted-foreground">{number}</span>
      {/* The span is the grid item, so the link stays inline text. Its ::after opens the whole row. */}
      <span className="min-w-0">
        <a
          href={href}
          aria-current={current ? currentKind : undefined}
          className="text-accent-foreground underline decoration-1 underline-offset-4 after:absolute after:inset-0 after:rounded-sm hover:decoration-2 focus-visible:outline-none"
        >
          {title}
          {detailLabel && <span className="sr-only">, {detailLabel}</span>}
        </a>
      </span>
      {detail && (
        <span aria-hidden={detailLabel ? true : undefined} className={cn("font-normal text-muted-foreground", detailInline ? "tabular-nums" : "col-start-2")}>
          {detail}
        </span>
      )}
    </li>
  );
}
