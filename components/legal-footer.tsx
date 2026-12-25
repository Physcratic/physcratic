import Link from "next/link";
import { cn } from "@/lib/utils";

const linkClass =
  "inline-flex min-h-11 min-w-11 items-center rounded-md text-accent-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The Privacy and Terms links. Server rendered with no script, so the row is in the first paint. */
export function LegalLinks({ terms = true, className }: { terms?: boolean; className?: string }) {
  return (
    <nav aria-label="Legal" data-legal-links className={cn("flex flex-wrap items-center gap-x-4 text-xs text-muted-foreground", className)}>
      <Link href="/privacy" className={linkClass}>Privacy</Link>
      {terms && <Link href="/terms" className={linkClass}>Terms</Link>}
    </nav>
  );
}

/** A minimal footer row for public pages and Settings. */
export function LegalFooter({ terms = true, className }: { terms?: boolean; className?: string }) {
  return (
    <footer data-festive-divider="" className={cn("border-t", className)}>
      <LegalLinks terms={terms} />
    </footer>
  );
}
