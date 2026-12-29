"use client";

import Link from "next/link";
import { BookOpen, ChevronRight, GraduationCap, Search } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FeedbackLink } from "@/components/feedback-link";
import { AccountNav } from "@/components/account-nav";
import { coachingEntryHandlers } from "@/lib/coaching/analytics";
import { viewTitles, type View } from "@/lib/physics";
import { SEARCH_FIELD_ID } from "@/lib/problem-library-route";
import { TourHelpButton } from "@/components/tour/tour-help";

/** On the library itself the box is already there, so its filters and page stay as they are. */
function openSearch(router: ReturnType<typeof useRouter>) {
  const field = document.getElementById(SEARCH_FIELD_ID);
  if (field) field.focus();
  else router.push("/dashboard?view=problems&search=1");
}

export default function TopNav({
  view,
  topic,
  sticky = false,
}: {
  view: View;
  topic?: string;
  sticky?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    function handleSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch(router);
      }
    }
    window.addEventListener("keydown", handleSearch);
    return () => window.removeEventListener("keydown", handleSearch);
  }, [router]);

  return (
    <header className={`group/bar ${sticky ? "sticky top-0" : "relative"} z-40 flex h-[72px] shrink-0 items-center justify-between border-b bg-background pl-4 pr-[68px] sm:px-8 ${sticky ? "sm:pl-28" : "sm:pl-16"} lg:pl-8 xl:px-10`} data-festive-band="">
      <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden" aria-label="Physcratic home">
        <BrandMark size={32} className="shrink-0 rounded-md" />
        <span className="truncate text-xl font-semibold tracking-[-0.05em]">Physcratic</span>
      </Link>
      {/* While an account message shows, at any width, it takes the breadcrumb's room. The page heading still names the page. */}
      <nav
        aria-label="Breadcrumb"
        className="hidden min-w-0 items-center gap-2 text-sm sm:flex group-has-[[data-account-message]]/bar:hidden"
      >
        <Link
          href="/"
          className="hidden min-h-11 items-center text-muted-foreground transition-colors hover:text-foreground lg:inline-flex"
        >
          Workspace
        </Link>
        {/* Below 1024px the bar has room for the page name only, so Workspace and the arrow show from 1024px. */}
        <ChevronRight className="hidden size-3.5 text-muted-foreground lg:block" />
        <span className="truncate font-medium" aria-current="page">
          {topic || viewTitles[view]}
        </span>
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-4">
        <div className="hidden sm:contents">
        {/* The name is the visible text, so a voice user can say what they see. The shortcut hint is outside the button. */}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="min-w-11 px-2 text-sm sm:px-3"
            onClick={() => openSearch(router)}
            aria-label="Search problems"
          >
            <Search data-icon="inline-start" />
            <span className="hidden font-normal xl:inline">
              Search problems
            </span>
          </Button>
          <kbd aria-hidden="true" className="hidden rounded border px-1.5 py-0.5 font-sans text-sm text-muted-foreground xl:inline">
            ⌘ K
          </kbd>
        </div>
        <Button asChild variant="ghost" size="sm" className="min-w-11 px-2 text-sm sm:px-3">
          <Link href="/learn" aria-label="Learn">
            <BookOpen aria-hidden="true" />
            <span className="hidden font-normal xl:inline">Learn</span>
          </Link>
        </Button>
        </div>
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-12 min-w-12 w-auto flex-col gap-0.5 px-2 py-1 text-xs font-medium leading-none sm:h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm border-accent-foreground text-accent-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <Link
            href="/coaching"
            aria-label="Coaching"
            data-tour="nav-coaching"
            {...coachingEntryHandlers("topbar")}
          >
            <GraduationCap aria-hidden="true" />
            <span>Coaching</span>
          </Link>
        </Button>
        <TourHelpButton tourId="welcome" />
        <div className="hidden sm:contents">
          <FeedbackLink variant="nav" />
          <span className="h-5 border-l" />
          <AccountNav narrow />
        </div>
      </div>
    </header>
  );
}
