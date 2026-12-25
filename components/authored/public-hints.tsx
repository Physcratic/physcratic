"use client";
import { useRef } from "react";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { publicSolutionPath, type PublicSolution } from "@/lib/authored-public-solution-contracts";
import { partsWithHints } from "@/lib/authored-public-hints";
import { AuthoredBlocks } from "./authored-blocks";

/** The same spoiler line the worked solution carries. */
export const hintsCopy = {
  title: "Hints",
  description: "Contains spoilers. The community author's hints, as published.",
} as const;

/*
 * The author's hints on a community problem, in the Arena hints pattern (components/physics/arena-hints.tsx): one card
 * in the answer column, a section per part, each hint shown one at a time on request and never open by default.
 * Hints not yet asked for are not rendered at all. With practice points on, the page sends a private note that lowers
 * the points for that part. The hint never waits for it.
 */
export function PublicHints({ solution, shown, onShownChange, note }: {
  solution: PublicSolution;
  /** How many hints of each part are open. Kept by the page, so a hint stays open when the answer column changes after sign-in. */
  shown: Readonly<Record<string, number>>;
  onShownChange: (partId: string, count: number) => void;
  /** One line above the button of a part that still has hints. */
  note?: string;
}) {
  const last = useRef<Record<string, HTMLLIElement | null>>({});
  const parts = partsWithHints(solution);
  if (!parts.length) return null;
  const urls = Object.fromEntries(solution.media.map(m => [m.id, publicSolutionPath(solution.problemId, solution.revisionId, m.id)]));
  return (
    <Card id="community-hints" tabIndex={-1} className="min-w-0 scroll-mt-24 shadow-none">
      <CardHeader>
        <CardTitle><h2>{hintsCopy.title}</h2></CardTitle>
        <CardDescription>{hintsCopy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-5">
        {parts.map(part => {
          const total = part.hints.length, count = Math.min(shown[part.partId] ?? 0, total), list = `community-hints-${part.partId}`;
          const reveal = () => {
            const next = count + 1;
            onShownChange(part.partId, next);
            // The button goes away with the last hint, so focus moves to that hint instead of being lost.
            if (next === total) requestAnimationFrame(() => last.current[part.partId]?.focus());
          };
          return (
            <section key={part.partId} aria-label={`Hints for part (${part.label})`} className="flex min-w-0 flex-col gap-3">
              <h3 className="text-base font-medium [overflow-wrap:anywhere]">Part ({part.label})</h3>
              <ol id={list} role="list" aria-live="polite" className="flex min-w-0 list-none flex-col gap-3">
                {part.hints.slice(0, count).map((blocks, index) => (
                  <li key={index} ref={index === total - 1 ? el => { last.current[part.partId] = el; } : undefined} tabIndex={index === total - 1 ? -1 : undefined} aria-labelledby={`${list}-${index}`}
                    className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-muted/50 p-4 text-base leading-relaxed text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    <p id={`${list}-${index}`} className="font-medium">Hint {index + 1}</p>
                    <AuthoredBlocks problemId={solution.problemId} revisionId={solution.revisionId} blocks={blocks} mediaUrls={urls} />
                  </li>
                ))}
              </ol>
              {note && count < total && <p id={`${list}-note`} className="text-sm text-muted-foreground">{note}</p>}
              {count < total && (
                <Button type="button" variant="outline" aria-expanded={false} aria-controls={list} aria-describedby={note && `${list}-note`} className="h-auto min-h-11 w-fit max-w-full whitespace-normal bg-background text-left" onClick={reveal}>
                  <Lightbulb data-icon="inline-start" className="text-amber" />
                  {`Show hint ${count + 1} of ${total} for part (${part.label})`}
                </Button>
              )}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
