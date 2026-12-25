"use client";

import { useState } from "react";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MathText } from "./arena-document";

/**
 * Three hints for each lettered part of an Arena problem, shown one at a time. Nothing is shown until asked for.
 * Before the hints load, `parts` (the part letters only, from the server) draws the same headings with a placeholder
 * where each button goes, so the headings are in the server HTML and no hint text is.
 */
export function ArenaHints({ hints, parts: pendingParts = [] }: { hints?: Record<string, string[]>; parts?: string[] }) {
  const [shown, setShown] = useState<Record<string, number>>({});
  const parts = hints ? Object.keys(hints).sort() : pendingParts;
  if (!parts.length) return null;
  return (
    <Card id="arena-hints" tabIndex={-1} className="min-w-0 scroll-mt-24 shadow-none">
      <CardHeader>
        <CardTitle><h2>Hints</h2></CardTitle>
        <CardDescription>Each part has three hints. Each one says a little more than the last.</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-5">
        {!hints && <span role="status" className="sr-only">Loading hints…</span>}
        {parts.map((part) => {
          if (!hints) return (
            <section key={part} aria-label={`Hints for part (${part})`} className="flex min-w-0 flex-col gap-3">
              <h3 className="text-base font-medium">Part ({part})</h3>
              <Skeleton className="h-11 w-56" />
            </section>
          );
          const total = hints[part].length;
          const count = Math.min(shown[part] ?? 0, total);
          return (
            <section key={part} aria-label={`Hints for part (${part})`} className="flex min-w-0 flex-col gap-3">
              <h3 className="text-base font-medium">Part ({part})</h3>
              <ol role="list" aria-live="polite" className="flex min-w-0 list-none flex-col gap-3">
                {hints[part].slice(0, count).map((hint, index) => (
                  <li key={index} className="rounded-lg border border-border bg-muted/50 p-4 text-base leading-relaxed text-foreground">
                    <span className="font-medium">Hint {index + 1}. </span>
                    <MathText text={hint} />
                  </li>
                ))}
              </ol>
              {count < total && (
                <Button type="button" variant="outline" className="min-h-11 w-fit bg-background" onClick={() => setShown((current) => ({ ...current, [part]: count + 1 }))}>
                  <Lightbulb data-icon="inline-start" className="text-amber" />
                  Show hint {count + 1} of {total} for part ({part})
                </Button>
              )}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
