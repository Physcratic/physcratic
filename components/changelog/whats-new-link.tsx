"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Megaphone } from "lucide-react";
import { useLatestSeen } from "./use-latest-seen";

/** The link to /changelog. A dot sits beside the words until this browser has seen the latest release. */
export function WhatsNewLink({ className, icon = true, onClick }: { className?: string; icon?: boolean; onClick?: () => void }) {
  const seen = useLatestSeen();
  const current = usePathname() === "/changelog";
  return (
    <Link href="/changelog" onClick={onClick} aria-current={current ? "page" : undefined} className={className}>
      {icon && <Megaphone className="size-[18px]" strokeWidth={1.7} aria-hidden="true" />}
      <span>
        What&apos;s new
        {!seen && <span className="sr-only">, not read yet</span>}
      </span>
      {!seen && <span data-changelog-dot="" aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent-foreground" />}
    </Link>
  );
}
