import type { ReactNode } from "react";
import type { View } from "@/lib/physics";
import { competitionRelease } from "@/lib/competition-release";
import Content from "./content";
import Layout from "./layout";
import { personalCompletionsEnabled } from "@/lib/personal-completions-route";
import { favouriteHistoryEnabled } from "@/lib/favourite-history-route";

export default function Dashboard({
  view,
  topic,
  query,
  discovery,
  children,
}: {
  view: View;
  topic?: string;
  query?: string;
  discovery?: ReactNode;
  children?: ReactNode;
}) {
  const release = competitionRelease();
  return (
    <Layout view={view} topic={topic} stickyHeader={!!discovery} legal={!!discovery}>
      <Content
        key={`${view}-${topic}-${query}`}
        view={view}
        topic={topic}
        query={query}
        discovery={discovery}
        contestsEnabled={release.discovery}
        rankingsEnabled={release.rankings}
        completionsEnabled={personalCompletionsEnabled()}
        favouritesEnabled={favouriteHistoryEnabled()}
      />
      {children}
    </Layout>
  );
}
