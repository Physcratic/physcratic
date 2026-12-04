"use client";

import Image from "next/image";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function GoogleSignInButton({ creating, busy, disabled, onClick }: {
  creating?: boolean;
  busy: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return <Button type="button" variant="outline" disabled={disabled || busy} onClick={onClick}
    className="google-sign-in min-h-11 w-full gap-2.5 border-[#747775] bg-white px-3 text-[#1f1f1f] hover:border-[#1f1f1f] hover:bg-[#f1f3f4] hover:text-[#1f1f1f] dark:border-[#747775] dark:bg-white dark:hover:bg-[#f1f3f4]">
    {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : (
      <Image src="/auth/google-g.svg" alt="" width={20} height={20} unoptimized className="shrink-0" />
    )}
    {creating ? "Sign up with Google" : "Sign in with Google"}
  </Button>;
}

export function googleFeedback(code: string | string[] | undefined) {
  switch (code) {
    case "cancelled": return "Google sign-in was cancelled. You can try again.";
    case "expired": return "This Google sign-in link has expired or was already used. Start again here.";
    case "sign-up-required": return "Create an account first to use Google sign-in.";
    case "signup-details": return "We couldn’t create your account. Check your details and try a different username if you chose one.";
    case "existing-account": return "Sign in with your existing Physcratic details, then link Google in Settings. If you still need to verify your email, use the verification link we sent you.";
    case "conflict": return "We couldn’t link this Google account. Use the Google account with the same email as your Physcratic account and check that it’s available to link.";
    case "restricted": return "This account is restricted. Contact support to request a review.";
    case "unverified": return "Google hasn’t verified this email address. Choose another Google account or continue by email.";
    case "use-email": return "Create your account by email first. After verifying your address, you can link Google in Settings.";
    case "reauth": return "Sign out and sign in again, then return to Settings to link Google.";
    case "rate-limited": return "Too many attempts. Wait a minute and try again.";
    case "unavailable": return "Google sign-in is unavailable. You can continue by email.";
    case "error": return "Google sign-in couldn’t be completed. Try again or continue by email.";
    default: return "";
  }
}
