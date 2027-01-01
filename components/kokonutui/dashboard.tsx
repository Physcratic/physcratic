import type { ReactNode } from "react";
import Content from "./content";
import Layout from "./layout";
import { practicePointsEnabled } from "@/lib/practice-points-flag";
import { favouriteHistoryEnabled } from "@/lib/favourite-history-route";

/** Home. `discovery` is the public header of the guest home page. */
export default function Dashboard({
  discovery,
  children,
}: {
  discovery?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Layout view="overview" stickyHeader={!!discovery} legal={!!discovery} welcomeTour={!discovery}>
      <Content
        discovery={discovery}
        favouritesEnabled={favouriteHistoryEnabled()}
        pointsEnabled={practicePointsEnabled()}
      />
      {children}
    </Layout>
  );
}
