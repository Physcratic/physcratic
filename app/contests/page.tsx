import type { Metadata } from "next";
import Layout from "@/components/kokonutui/layout";
import { Contests } from "@/components/physics/contests";
import { baseOpenGraph } from "@/lib/site";

const TITLE = "Physics contests";
const DESCRIPTION = "Upcoming and past Physcratic contests.";

// Not indexed while the page only says Coming soon. It is not in the sitemap either (lib/seo/public-routes.ts).
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/contests" },
  robots: { index: false, follow: true },
  openGraph: { ...baseOpenGraph, title: `${TITLE} | Physcratic`, description: DESCRIPTION, url: "/contests" },
};

export default function ContestsPage() {
  return (
    <Layout view="contests">
      <div className="flex flex-col gap-7">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">Contests</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">Upcoming and past contests.</p>
        </div>
        <Contests />
      </div>
    </Layout>
  );
}
