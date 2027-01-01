import type { ReactNode } from "react";
import type { View } from "@/lib/physics";
import { SkipLink } from "@/components/skip-link";
import Sidebar from "./sidebar";
import TopNav from "./top-nav";
import { communityProfilesEnabled } from "@/lib/community/profile-route";
import { ProfileSetupPrompt } from "@/components/community/profile-setup-prompt";
import { GuidedTour } from "@/components/tour/guided-tour";
import { WhatsNew } from "@/components/changelog/whats-new";
import { FestiveLights } from "@/components/festive";
import { LegalFooter } from "@/components/legal-footer";

export default function Layout({
  children,
  view,
  topic,
  stickyHeader = false,
  legal = false,
  welcomeTour = true,
}: {
  children: ReactNode;
  view: View;
  topic?: string;
  /** Public browse pages keep the mobile menu inside a visible header while scrolling. */
  stickyHeader?: boolean;
  /** Public pages show the Privacy and Terms row under the content. The content is at least a screen tall, so the row starts
   *  below the fold and content that loads late cannot move it on screen. */
  legal?: boolean;
  /** The Welcome tour may start by itself on Home. Off on the public home page, where only Help starts it. */
  welcomeTour?: boolean;
}) {
  return (
    <div className="flex min-h-dvh font-sans">
      <SkipLink targetId="main-content">Skip to content</SkipLink>
      <GuidedTour tourId="welcome" autoStart={welcomeTour} />
      <WhatsNew />
      <Sidebar view={view} topic={topic} />
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <TopNav view={view} topic={topic} sticky={stickyHeader} />
        <FestiveLights />
        {/* The Christmas lights hang 24px below the bar, so every width starts its content at least 32px below it, in every theme. */}
        <main data-festive-page={view === "overview" ? "" : undefined} id="main-content" tabIndex={-1} className={`flex-1 px-5 pb-5 pt-8 focus:outline-none sm:p-8 xl:p-10${stickyHeader ? " scroll-mt-[72px]" : ""}${legal ? " min-h-dvh" : ""}`}>
          <div className="mx-auto w-full max-w-7xl">{communityProfilesEnabled() && <ProfileSetupPrompt />}{children}</div>
        </main>
        {legal && <LegalFooter className="px-5 py-2 sm:px-8 xl:px-10" />}
      </div>
    </div>
  );
}
