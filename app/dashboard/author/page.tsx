import { studioReturnPath, type StudioQuery } from "@/lib/studio-entry";
import { authorCreditEnabled } from "@/lib/author-credit-route";
import { publicSolutionsEnabled } from "@/lib/authored-solution-policy";
import { SkipLink } from "@/components/skip-link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { StudioContestTools } from "@/components/authoring/studio-contest-tools";
import { AuthoringWorkspace } from "@/components/authoring/workspace";

export const metadata: Metadata = {
  title: "Problem Studio",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function AuthorPage({ searchParams }: { searchParams: Promise<StudioQuery> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const query = await searchParams;
  const returnPath = studioReturnPath(query);
  const signInPath = `/sign-in?returnTo=${encodeURIComponent(returnPath)}`;
  if (!session?.user) redirect(signInPath);
  if (session.user.emailVerified !== true)
    return (
      <main className="mx-auto max-w-xl space-y-5 px-5 py-20">
        <h1 className="text-3xl font-semibold">
          Verify your email to start authoring
        </h1>
        <p>
          Use the verification link sent to your email, then sign in again.
          Problem Studio is available to verified authors.
        </p>
        <Link
          className="inline-block py-3 underline"
          href={signInPath}
        >
          Sign in and request verification
        </Link>
      </main>
    );
  const startNew = (query.new === "1" || query.new === "parts") && !query.draft;
  return (
    <>
      <SkipLink targetId="author-main">Skip to Studio content</SkipLink>
      {query.tool === "contest" && !query.draft ? <StudioContestTools key={session.user.id} userId={session.user.id} /> : <AuthoringWorkspace
        key={`${session.user.id}-${startNew ? query.new : "workspace"}`}
        initialParts={query.new === "parts" ? 3 : 1}
        startNew={startNew}
        publicSolutionsEnabled={publicSolutionsEnabled()}
        authorCreditEnabled={authorCreditEnabled()}
        userId={session.user.id}
      />}
    </>
  );
}
