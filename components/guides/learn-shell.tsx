import { LearnHeader } from "@/components/learn-header";
import { SkipLink } from "@/components/skip-link";
import { WhatsNew } from "@/components/changelog/whats-new";
import { FestiveLights } from "@/components/festive";
import { LegalFooter } from "@/components/legal-footer";

/**
 * The Learn and Guides shell. A page that sets data-wide on its root gets the wide container, 1728 px at most, and the
 * header and footer widen with it so every edge lines up. Articles keep the 768 px reading column. When a page shows a
 * bar fixed to the bottom of a phone screen, the footer gets room above it.
 */
export function LearnShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-festive-page="" className="min-h-dvh bg-background text-foreground [--shell:48rem] has-[[data-wide]]:[--shell:108rem] [&:has([data-mobile-bar])]:pb-[calc(61px+env(safe-area-inset-bottom))] sm:[&:has([data-mobile-bar])]:pb-0">
      <SkipLink targetId="main-content">Skip to main content</SkipLink>
      <WhatsNew />
      <LearnHeader />
      <FestiveLights />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[var(--shell)] px-4 py-8 focus:outline-none sm:px-6 xl:px-8"
      >
        {children}
      </main>
      {/* The padding sits outside the footer so its top rule starts and ends at the content edge. */}
      <div className="mx-auto w-full max-w-[var(--shell)] px-4 sm:px-6 xl:px-8">
        <LegalFooter className="py-2" />
      </div>
    </div>
  );
}
