import { LearnShell } from "@/components/guides/learn-shell";

/** The Learn shell, wide on every Guides page. */
export default function GuidesLayout({ children }: { children: React.ReactNode }) {
  return <LearnShell>{children}</LearnShell>;
}
