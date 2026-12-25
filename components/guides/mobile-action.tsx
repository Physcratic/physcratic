import Link from "next/link";
import { primaryAction } from "@/components/guides/styles";
import { cn } from "@/lib/utils";

/** The page's main action, fixed to the bottom of a phone screen below 640 px. Wider screens show it in the page. */
export function MobileAction({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <div
      data-mobile-bar=""
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] sm:hidden"
    >
      <Link href={href} data-control="" className={cn(primaryAction, "w-full")}>{children}</Link>
    </div>
  );
}
