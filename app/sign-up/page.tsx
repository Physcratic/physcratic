import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { googleSignInSettings } from "@/lib/auth-google";
import { safeReturnTo } from "@/components/account/return-path";
import { communityProfilesEnabled } from "@/lib/community/profile-route";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create account", robots: { index: false, follow: false } };
export default async function SignUp({ searchParams }: { searchParams: Promise<{ returnTo?: string; google?: string }> }) {
  const query = await searchParams;
  const returnTo = safeReturnTo(query.returnTo);
  if ((await auth.api.getSession({ headers: await headers() }))?.user) redirect(returnTo);
  return <AuthForm mode="sign-up" returnTo={returnTo} googleEnabled={Boolean(googleSignInSettings())} googleStatus={query.google} publicProfileSignup={communityProfilesEnabled()} />;
}
