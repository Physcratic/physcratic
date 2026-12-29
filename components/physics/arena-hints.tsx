"use client";

import { useEffect, useState } from "react";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MathText } from "./arena-document";

/** The id of a part's hint button, so See hint can move focus to it. */
export const hintButtonId = (part: string) => `arena-hint-${part}`;

/**
 * The hints for one lettered part of an Arena problem, shown one at a time inside that part's answer card, between
 * its label and its box. Nothing is shown until asked for. Without `hints` (still loading) a placeholder holds the
 * button's place, so nothing moves when they arrive.
 */
export function PartHints({ part, hints, note, onShown }: {
  part: string;
  hints?: string[];
  /** One line above the button while the part still has hints. */
  note?: string;
  /** Called with the number of open hints, again when the callback changes, such as after sign-in. */
  onShown?: (part: string, count: number) => void;
}) {
  const [shown, setShown] = useState(0);
  useEffect(() => { if (shown > 0) onShown?.(part, shown); }, [part, shown, onShown]);
  if (!hints) return <div className="flex min-w-0 flex-col gap-2"><span role="status" className="sr-only">Loading hints for part ({part})…</span><Skeleton className="h-11 w-56 max-w-full" /></div>;
  const total = hints.length;
  const count = Math.min(shown, total);
  return (
    <section aria-label={`Hints for part (${part})`} className="flex min-w-0 flex-col gap-2">
      {count > 0 && (
        <ol role="list" aria-live="polite" className="flex min-w-0 list-none flex-col gap-2">
          {hints.slice(0, count).map((hint, index) => (
            <li key={index} className="rounded-lg border border-border bg-muted/50 p-3 text-sm leading-relaxed text-foreground">
              <span className="font-medium">Hint {index + 1}. </span>
              <MathText text={hint} />
            </li>
          ))}
        </ol>
      )}
      {note && count < total && <p id={`${hintButtonId(part)}-note`} className="text-sm text-muted-foreground">{note}</p>}
      {count < total && (
        <Button id={hintButtonId(part)} type="button" variant="outline" aria-describedby={note && `${hintButtonId(part)}-note`} className="h-auto min-h-11 w-fit max-w-full whitespace-normal bg-background text-left" onClick={() => setShown(count + 1)}>
          <Lightbulb data-icon="inline-start" className="text-amber" />
          Show hint {count + 1} of {total}<span className="sr-only"> for part ({part})</span>
        </Button>
      )}
    </section>
  );
}
