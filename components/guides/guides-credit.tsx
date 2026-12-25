import Link from "next/link";
import { GUIDES_CREDIT } from "@/lib/guides/credits";
import { columnHeading, quietLink } from "@/components/guides/styles";

/** The series credit, the same on the hub and on every volume page. */
export function GuidesCredit() {
  return (
    <section aria-labelledby="guides-credit" data-guides-credit="" className="flex flex-col gap-2">
      <h2 id="guides-credit" className={columnHeading}>Credits</h2>
      <p className="max-w-prose text-sm">{GUIDES_CREDIT.text}</p>
      <Link href={GUIDES_CREDIT.link.href} className={quietLink}>{GUIDES_CREDIT.link.label}</Link>
    </section>
  );
}
