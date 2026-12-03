import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Forums",
  robots: { index: false, follow: false },
};

// Evaluate direct-route access for the serving environment on every request.
export const dynamic = "force-dynamic";

export default function ForumsLayout({ children }: { children: ReactNode }) {
  return children;
}
