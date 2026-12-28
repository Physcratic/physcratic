import type { ReactNode } from "react";
import type { View } from "@/lib/physics";
import Content from "./content";
import Layout from "./layout";
import { personalCompletionsEnabled } from "@/lib/personal-completions-route";
import { practicePointsEnabled } from "@/lib/practice-points-flag";
import { favouriteHistoryEnabled } from "@/lib/favourite-history-route";

export default function Dashboard({
  view,
  topic,
  query,
  discovery,
  guidedReading = false,
  children,
}: {
  view: View;
  topic?: string;
  query?: string;
  discovery?: ReactNode;
  /** The URL opens a guided problem in the library (lib/library-reading.ts), so the page title starts as a paragraph. */
  guidedReading?: boolean;
  children?: ReactNode;
}) {
  return (
    <Layout view={view} topic={topic} stickyHeader={!!discovery} legal={!!discovery}>
      <Content
        key={`${view}-${topic}-${query}`}
        view={view}
        topic={topic}
        query={query}
        discovery={discovery}
        initialReading={guidedReading}
        completionsEnabled={personalCompletionsEnabled()}
        favouritesEnabled={favouriteHistoryEnabled()}
        pointsEnabled={practicePointsEnabled()}
      />
      {children}
    </Layout>
  );
}
