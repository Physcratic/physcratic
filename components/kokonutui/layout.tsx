import type { ReactNode } from "react";
import type { View } from "@/lib/physics";
import { SkipLink } from "@/components/skip-link";
import Sidebar from "./sidebar";
import TopNav from "./top-nav";
import { communityProfilesEnabled } from "@/lib/community/profile-route";
import { ProfileSetupPrompt } from "@/components/community/profile-setup-prompt";
import { forumsEnabled } from "@/lib/forums-gate";
import { GuidedTour } from "@/components/tour/guided-tour";
import { LegalFooter } from "@/components/legal-footer";

export default function Layout({
  children,
  view,
  topic,
  stickyHeader = false,
  section,
  legal = false,
}: {
  children: ReactNode;
  view: View;
  topic?: string;
  section?: "forums";
  /** Public browse pages keep the mobile menu inside a visible header while scrolling. */
  stickyHeader?: boolean;
  /** Public pages show the Privacy and Terms row under the content. The content is at least a screen tall, so the row starts
   *  below the fold and content that loads late cannot move it on screen. */
  legal?: boolean;
}) {
  return (
    <div className="flex min-h-dvh font-sans">
      <SkipLink targetId="main-content">Skip to content</SkipLink>
      <GuidedTour tourId="welcome" />
      <Sidebar view={view} topic={topic} forums={forumsEnabled() ? (section === "forums" ? "active" : "available") : undefined} />
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <TopNav view={view} topic={topic} sectionTitle={section === "forums" ? "Forums" : undefined} sticky={stickyHeader} />
        <main id="main-content" tabIndex={-1} className={`flex-1 p-5 focus:outline-none sm:p-8 xl:p-10${stickyHeader ? " scroll-mt-[72px]" : ""}${legal ? " min-h-dvh" : ""}`}>
          <div className="mx-auto w-full max-w-7xl">{communityProfilesEnabled() && <ProfileSetupPrompt />}{children}</div>
        </main>
        {legal && <LegalFooter className="px-5 py-2 sm:px-8 xl:px-10" />}
      </div>
    </div>
  );
}
