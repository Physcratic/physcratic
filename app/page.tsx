import type { Metadata } from "next";
import { HomeLanding } from "@/components/home/landing";
import { homeGraph, jsonLdScript } from "@/lib/seo/json-ld";
import { SITE, baseOpenGraph } from "@/lib/site";

// The landing page, prerendered at build time and the same for every visitor. Requests that carry a session cookie
// never reach it: next.config.ts rewrites them to app/member-home, which looks the session up on every request.
// tests/home-session.live.mts checks that a signed-in response is never served to a signed-out fetch.
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: { absolute: SITE.defaultTitle },
  description: SITE.description,
  alternates: { canonical: "/" },
  openGraph: { ...baseOpenGraph, title: SITE.defaultTitle, description: SITE.description, url: "/" },
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(homeGraph()) }} />
      <HomeLanding />
    </>
  );
}
