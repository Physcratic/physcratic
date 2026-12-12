"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { authClient } from "@/lib/auth-client";
import { ForumWorkspace } from "./forum-workspace";

export function PersistentForum(props: Omit<ComponentProps<typeof ForumWorkspace>, "accountMatch">) {
  const { data, error, isPending } = authClient.useSession();
  const session = !isPending && !error && data?.user.emailVerified ? data.session.id : null;
  // Always remount account-scoped state, including in-flight requests, on a
  // guest transition or session change. A new login to A never reuses old A.
  return <SessionForum key={session ?? "guest"} session={session} {...props} />;
}

function SessionForum({ session, ...props }: Omit<ComponentProps<typeof ForumWorkspace>, "accountMatch"> & { session: string | null }) {
  const [accountMatch, setAccountMatch] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!session) return;
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/forums/session", {
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]), cache: "no-store",
          headers: { "X-Forum-Session": session },
        });
        const body: unknown = await response.json();
        if (!response.ok || !body || typeof body !== "object" || !("accountMatch" in body) ||
          typeof body.accountMatch !== "string" || !/^[\w-]{43}$/.test(body.accountMatch)) throw new Error();
        if (!abort.signal.aborted) setAccountMatch(body.accountMatch);
      } catch {
        if (!abort.signal.aborted) setUnavailable(true);
      }
    })();
    return () => abort.abort();
  }, [session]);
  return <>
    {unavailable && <p role="alert">Your forum account is unavailable. Reload to try again.</p>}
    <ForumWorkspace key={accountMatch ?? "public"} {...props} accountMatch={accountMatch} />
  </>;
}
