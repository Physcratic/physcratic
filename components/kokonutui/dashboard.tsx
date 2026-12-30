import type { ReactNode } from "react";
import Content from "./content";
import Layout from "./layout";
import { practicePointsEnabled } from "@/lib/practice-points-flag";
import { favouriteHistoryEnabled } from "@/lib/favourite-history-route";

/** The Lobby. */
export default function Dashboard({
  topic,
  discovery,
  children,
}: {
  topic?: string;
  discovery?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Layout view="overview" topic={topic} stickyHeader={!!discovery} legal={!!discovery}>
      <Content
        key={topic}
        topic={topic}
        discovery={discovery}
        favouritesEnabled={favouriteHistoryEnabled()}
        pointsEnabled={practicePointsEnabled()}
      />
      {children}
    </Layout>
  );
}
