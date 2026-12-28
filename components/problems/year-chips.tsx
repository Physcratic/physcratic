"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * The years of one olympiad as chips. On a phone the row scrolls inside its own box, and from 640px it wraps. Every chip is a real link in
 * the HTML. On a year page the current chip is brought into view, by moving the row only, so the page itself never moves.
 */
export function YearChips({ label, years, current }: { label: string; years: readonly { year: number; href: string }[]; current?: number }) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (!row.current || !chip) return;
    const box = row.current.getBoundingClientRect();
    const own = chip.getBoundingClientRect();
    row.current.scrollLeft += own.left + own.width / 2 - (box.left + box.width / 2);
  }, [current]);
  return (
    <nav aria-label={label} className="min-w-0">
      {/* The negative margin and equal padding leave room for the focus ring, which a scrolling box would cut off. */}
      <ul ref={row} className="-m-1 flex gap-2 overflow-x-auto p-1 pb-2 [scrollbar-width:thin] sm:flex-wrap sm:overflow-visible sm:pb-1">
        {years.map(({ year, href }) => (
          <li key={year} className="shrink-0">
            <Link
              href={href}
              aria-current={year === current ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border border-input px-4 text-sm font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                year === current ? "border-foreground bg-foreground text-background" : "bg-background text-foreground hover:bg-muted",
              )}
            >
              {year}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
