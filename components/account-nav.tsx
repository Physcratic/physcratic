"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, RotateCw } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

/**
 * `narrow` is for the top bar, which has little room between 640 and 1023px. There a message (the session check failed, or
 * sign out failed) wraps on two lines, Retry account is a 44 by 44 icon button with that name, and the wrapper carries
 * data-account-message so the bar can step its breadcrumb aside. From 1024px it renders as it does without `narrow`.
 */
export function AccountNav({ narrow = false }: { narrow?: boolean } = {}) {
  const { data, isPending, error, refetch } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      const result = await authClient.signOut();
      if (result.error) { setFailed(true); return; }
      router.push("/dashboard");
      router.refresh();
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  const unavailable = !isPending && Boolean(error);
  const wrap = narrow ? " max-w-20 leading-tight lg:max-w-none lg:leading-5" : "";
  const retry = narrow
    ? <Button size="sm" variant="outline" className="min-w-11 px-0 lg:px-3" aria-label="Retry account" onClick={() => refetch()}><RotateCw aria-hidden="true" className="lg:hidden" /><span className="hidden lg:inline">Retry account</span></Button>
    : <Button size="sm" variant="outline" onClick={() => refetch()}>Retry account</Button>;
  const body = isPending ? <span role="status" className="text-sm text-muted-foreground">Account…</span>
    : error ? retry
      : !data?.user ? <Button asChild variant="outline" size="sm"><Link href="/sign-in">Sign in</Link></Button>
        : <><Button size="icon" variant="ghost" onClick={signOut} disabled={busy} aria-label={failed ? "Retry sign out" : "Sign out"} title={failed ? "Sign out failed. Try again." : `Sign out ${data.user.name}`}><LogOut /></Button>{failed && <span role="alert" className={`text-sm text-destructive${wrap}`}>Sign out failed. Try again.</span>}</>;
  // The live region stays mounted from the first render, empty, so screen readers announce the text when it fills in.
  const message = narrow && (unavailable || (failed && Boolean(data?.user)));
  return <div className="flex items-center gap-2" data-account-message={message ? "" : undefined}><span role="status" className={unavailable ? `text-sm text-muted-foreground${wrap}` : "sr-only"}>{unavailable ? "Account didn’t load." : ""}</span>{body}</div>;
}
