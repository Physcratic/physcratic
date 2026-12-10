import type { ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { bareLabel } from "@/lib/part-colors";
import { cn } from "@/lib/utils";
import { DocumentCard } from "./problem-frame";
import { PartChip } from "./solve-ui";

/**
 * One presentation for the worked solution on every kind of problem: Arena, imported archive and community authored.
 * Each kind keeps its own loader and access rules and passes the result here. The look follows the Arena reader.
 */
export const solutionCopy = {
  title: "Worked solution",
  loading: "Loading worked solution…",
  failed: "Could not load the worked solution",
  failedDetail: "Check your connection, then try again.",
  retry: "Retry worked solution",
  empty: "No worked solution has been supplied for this problem.",
  unavailable: "The worked solution is temporarily unavailable.",
} as const;

/** The card the solution tab shows. The description says what kind of solution it is. */
export function SolutionCard({ description, children }: { description: ReactNode; children: ReactNode }) {
  return <DocumentCard title={solutionCopy.title} description={description}><div className="flex min-w-0 flex-col gap-6">{children}</div></DocumentCard>;
}

/** A lettered part label as a neutral chip. Screen readers hear "Part a". */
export function PartLabel({ label }: { label: string }) {
  const bare = bareLabel(label);
  return <PartChip className="max-w-full [overflow-wrap:anywhere]"><span aria-hidden="true">{bare}</span><span className="sr-only">Part {bare}</span></PartChip>;
}

/**
 * One bordered section with its heading. Used for each part of a solution, by the Arena document for its statement, and
 * by the community statement for its parts. `action` sits at the right of the heading row, such as Answer part a.
 * `sectionId` lets a link or a jump find the section.
 */
export function SolutionSection({ id, heading, indent = false, level: Heading = "h3", sectionId, action, children }: { id: string; heading: ReactNode; indent?: boolean; level?: "h2" | "h3"; sectionId?: string; action?: ReactNode; children: ReactNode }) {
  const title = <Heading id={id} className="flex flex-wrap items-center gap-2 text-pretty text-lg font-medium">{heading}</Heading>;
  return <section id={sectionId} aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4 text-foreground sm:p-6", sectionId && "scroll-mt-6")}>
    {action ? <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">{title}{action}</div> : title}
    <div className={cn("flex min-w-0 flex-col gap-4", indent && "pl-4 sm:pl-6")}>{children}</div>
  </section>;
}

export function SolutionLoading() {
  return <div role="status" className="flex flex-col gap-3"><span className="text-sm text-muted-foreground">{solutionCopy.loading}</span><Skeleton className="h-96 w-full" /></div>;
}

export function SolutionRetry({ onRetry }: { onRetry: () => void }) {
  return <Alert variant="destructive"><AlertTitle>{solutionCopy.failed}</AlertTitle><AlertDescription><p>{solutionCopy.failedDetail}</p><Button variant="outline" className="min-h-11" onClick={onRetry}><RotateCcw data-icon="inline-start" />{solutionCopy.retry}</Button></AlertDescription></Alert>;
}

/** A calm notice in the solution's place: nothing supplied, or not available right now. */
function SolutionNotice({ children }: { children: ReactNode }) {
  return <p role="status" className="rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground sm:p-6">{children}</p>;
}

export function SolutionEmpty() {
  return <SolutionNotice>{solutionCopy.empty}</SolutionNotice>;
}

export function SolutionUnavailable() {
  return <SolutionNotice>{solutionCopy.unavailable}</SolutionNotice>;
}
