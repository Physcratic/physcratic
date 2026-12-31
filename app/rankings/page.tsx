import type { Metadata } from "next";
import Layout from "@/components/kokonutui/layout";
import { RankingsView } from "@/components/physics/rankings-view";
import { baseOpenGraph } from "@/lib/site";

const TITLE = "Rankings";
const DESCRIPTION = "Contest ratings of Physcratic contestants, from published contests.";

// Not indexed while the page only says Coming soon. It is not in the sitemap either (lib/seo/public-routes.ts).
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/rankings" },
  robots: { index: false, follow: true },
  openGraph: { ...baseOpenGraph, title: `${TITLE} | Physcratic`, description: DESCRIPTION, url: "/rankings" },
};

export default function RankingsPage() {
  return (
    <Layout view="rankings">
      <RankingsView />
    </Layout>
  );
}
