"use client";

import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

/** Private responses and form state must not survive a change of account. */
export function ContestAccountBoundary({ children, expectedUserId }: { children: ReactNode; expectedUserId?: string }) {
  const { data, isPending, error, refetch } = authClient.useSession();
  if (isPending) return <p role="status">Checking your account…</p>;
  if (error) return <div role="alert" className="space-y-3">
    <p>Your account could not be checked. Try again.</p>
    <Button variant="outline" onClick={() => void refetch()}>Retry account</Button>
  </div>;
  if (expectedUserId && (data?.user.id !== expectedUserId || !data.user.emailVerified)) return <div role="alert">
    Your account changed. <Button variant="outline" onClick={() => location.reload()}>Reload Problem Studio</Button>
  </div>;
  return <SWRConfig key={data?.user.id ?? "guest"} value={{ provider: () => new Map() }}>
    {children}
  </SWRConfig>;
}
