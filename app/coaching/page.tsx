import { CoachingMobileCta } from "@/components/coaching/coaching-mobile-cta";
import { SkipLink } from "@/components/skip-link";
import { CoachingHeader, CoachingFooter, CoachingSections } from "@/components/coaching/coaching-sections";
import { CoachingHero } from "@/components/coaching/coaching-hero";
import { CoachingGoalProvider } from "@/components/coaching/coaching-goal";
import { CoachingReveal } from "@/components/coaching/coaching-reveal";
import { content } from "@/lib/coaching/content";
import { coachingGraph, jsonLdScript } from "@/lib/seo/json-ld";
// Prerendered: nothing on the page depends on the visitor. ?goal= is read in the browser by CoachingGoalProvider.
export default function CoachingPage() {
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(coachingGraph()) }} />
    <SkipLink targetId="coaching-main">{content.ui.skipLink}</SkipLink>
    <CoachingHeader />
    <main id="coaching-main" tabIndex={-1} className="focus:outline-none">
      <CoachingGoalProvider><CoachingHero /></CoachingGoalProvider>
      <CoachingSections />
    </main>
    <CoachingFooter />
    <CoachingReveal />
    <CoachingMobileCta label={content.ui.consultationCta} />
  </>;
}
