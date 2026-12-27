import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signedInOnAuthPage } from "@/lib/auth-page-session";
import { googleSignInSettings } from "@/lib/auth-google";
import { safeReturnTo } from "@/components/account/return-path";
import { communityProfilesEnabled } from "@/lib/community/profile-route";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create account", robots: { index: false, follow: false } };
export default async function SignUp({ searchParams }: { searchParams: Promise<{ returnTo?: string; google?: string }> }) {
  const query = await searchParams;
  const returnTo = safeReturnTo(query.returnTo);
  const requestHeaders = await headers();
  // The auth module, and the database behind it, is loaded only when there is a session cookie to check.
  const signedIn = await signedInOnAuthPage(requestHeaders.get("cookie"), async () => {
    const { auth } = await import("@/lib/auth");
    return auth.api.getSession({ headers: requestHeaders });
  });
  if (signedIn) redirect(returnTo);
  return <AuthForm mode="sign-up" returnTo={returnTo} googleEnabled={Boolean(googleSignInSettings())} googleStatus={query.google} publicProfileSignup={communityProfilesEnabled()} />;
}
