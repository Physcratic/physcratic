import Link from "next/link";
import { GUIDES_CREDIT } from "@/lib/guides/credits";

/** The series credit, the same on the hub and on every edition page. */
export function GuidesCredit() {
  return (
    <section aria-labelledby="guides-credit" data-guides-credit="" className="flex flex-col gap-2">
      <h2 id="guides-credit" className="text-xl font-semibold tracking-tight">Credits</h2>
      <p className="max-w-prose">{GUIDES_CREDIT.text}</p>
      <Link
        href={GUIDES_CREDIT.link.href}
        className="inline-flex min-h-11 w-fit items-center rounded-sm text-accent-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {GUIDES_CREDIT.link.label}
      </Link>
    </section>
  );
}
