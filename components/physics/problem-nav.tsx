"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { problemBackHref, problemBackLabel, showProblemCrumbs } from "@/lib/problem-back";
import { arenaReturnHref, markArenaReturn } from "@/lib/arena-return";

/**
 * The one way back from a problem page. The page is built once and has no session, so the server HTML links to the
 * public library. A signed-in person gets the dashboard list as soon as the session is known. A problem opened from the
 * Arena list goes back to that list URL, with its page and filters. An archive problem passes its own archive list and
 * keeps it for everyone.
 */
export function ProblemBackLink({ archiveHref }: { archiveHref?: string }) {
  const { data } = authClient.useSession();
  // The Arena list page this problem was opened from. Read after hydration, because the server HTML has no tab storage.
  const [returnHref, setReturnHref] = useState<string>();
  useEffect(() => { if (!archiveHref) setReturnHref(arenaReturnHref()); }, [archiveHref]);
  const href = problemBackHref({ signedIn: Boolean(data?.user), archiveHref, returnHref });
  return (
    <Link href={href} onClick={returnHref && href === returnHref ? markArenaReturn : undefined} className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-md text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <ArrowLeft aria-hidden="true" className="size-4" />
      {problemBackLabel}
    </Link>
  );
}

/**
 * Shows its children to guests and to crawlers, which get them in the server HTML. A signed-in person does not see them
 * once the session is known. The structured data is separate and is on the page for everyone.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { data } = authClient.useSession();
  return showProblemCrumbs(Boolean(data?.user)) ? <>{children}</> : null;
}
