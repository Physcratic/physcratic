import type { ReactNode } from "react";
import { LegalFooter } from "@/components/legal-footer";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <LegalFooter terms={false} className="mx-auto max-w-6xl px-5 py-2 sm:px-8" />
    </>
  );
}
