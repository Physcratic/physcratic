import React, { type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Desktop solving rail. Mobile uses normal document flow without a nested scroll area. */
export function AnswerWorkspace({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <aside id={id} aria-label="Answer workspace" data-answer-workspace tabIndex={0} className={cn("flex min-w-0 flex-col gap-4 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring xl:sticky xl:top-5 xl:max-h-[calc(100dvh-2.5rem)] xl:overflow-y-auto xl:overscroll-contain", className)}>
    {children}
  </aside>;
}

/**
 * The two links under the answer boxes that go back to the document tabs. Arena and the archive share them.
 * `href` is the id of the tabs, and `onShow` switches to the tab named.
 */
export function DocumentNav({ href, onShow }: { href: string; onShow: (view: "statement" | "solution") => void }) {
  return <nav aria-label="Problem documents" className="flex flex-wrap gap-2">
    <Button asChild variant="outline" className="min-h-11"><a href={href} onClick={() => onShow("statement")}>Back to statement</a></Button>
    <Button asChild variant="outline" className="min-h-11"><a href={href} onClick={() => onShow("solution")}>View worked solution</a></Button>
  </nav>;
}
