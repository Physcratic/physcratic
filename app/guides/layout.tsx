import { LearnHeader } from "@/components/learn-header";
import { SkipLink } from "@/components/skip-link";
import { LegalFooter } from "@/components/legal-footer";

/** The Learn shell. When a page shows the reader's bottom bar on a phone, the footer gets room above it. */
export default function GuidesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background text-foreground [&:has([data-mobile-bar])]:pb-[calc(61px+env(safe-area-inset-bottom))] sm:[&:has([data-mobile-bar])]:pb-0">
      <SkipLink targetId="main-content">Skip to main content</SkipLink>
      <LearnHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="focus:outline-none mx-auto w-full max-w-3xl px-4 py-8 sm:px-6"
      >
        {children}
      </main>
      <LegalFooter className="mx-auto w-full max-w-3xl px-4 py-2 sm:px-6" />
    </div>
  );
}
