import { headers } from "next/headers";
import Dashboard from "@/components/kokonutui/dashboard";
import { resolveHomeAudience } from "@/lib/seo/home-audience";
import type { Metadata } from "next";
import Home, { metadata as homeMetadata } from "../page";
import { alt, contentType, size } from "../opengraph-image";

// The same metadata as "/". Its image comes from app/opengraph-image.tsx, which Next attaches only to the page in
// that folder, so it is named here.
const image = { url: "/opengraph-image", ...size, type: contentType, alt };
export const metadata: Metadata = {
  ...homeMetadata,
  openGraph: { ...homeMetadata.openGraph, images: [image] },
  twitter: { card: "summary_large_image", images: [image] },
};

// "/" for a request with a session cookie, through the rewrite in next.config.ts. A direct visit is redirected to
// "/". The page depends on the session, so it is rendered on every request and never cached. Next sends
// "Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate" for a dynamic page.
export const dynamic = "force-dynamic";

export default async function MemberHome() {
  const requestHeaders = await headers();
  const audience = await resolveHomeAudience(requestHeaders.get("cookie"), async () => {
    const { auth } = await import("@/lib/auth");
    return auth.api.getSession({ headers: requestHeaders });
  });
  // Signed-in users get the Lobby, exactly as /dashboard shows it. An expired or tampered cookie gets the landing page.
  if (audience === "member") return <Dashboard view="overview" />;
  return <Home />;
}
