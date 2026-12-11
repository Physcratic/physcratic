"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

export function AccountNav() {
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
  const body = isPending ? <span role="status" className="text-sm text-muted-foreground">Account…</span>
    : error ? <Button size="sm" variant="outline" onClick={() => refetch()}>Retry account</Button>
      : !data?.user ? <Button asChild variant="outline" size="sm"><Link href="/sign-in">Sign in</Link></Button>
        : <><Button size="icon" variant="ghost" onClick={signOut} disabled={busy} aria-label={failed ? "Retry sign out" : "Sign out"} title={failed ? "Sign out failed. Try again." : `Sign out ${data.user.name}`}><LogOut /></Button>{failed && <span role="alert" className="text-sm text-destructive">Sign out failed. Try again.</span>}</>;
  // The live region stays mounted from the first render, empty, so screen readers announce the text when it fills in.
  return <div className="flex items-center gap-2"><span role="status" className={unavailable ? "text-sm text-muted-foreground" : "sr-only"}>{unavailable ? "Account didn’t load." : ""}</span>{body}</div>;
}
