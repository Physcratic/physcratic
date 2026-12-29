import { Award } from "lucide-react";
import { practicePointsLine } from "@/lib/practice-points-contracts";
import { newBadgeMessage } from "@/lib/practice-badges";
import type { ProblemPoints } from "@/hooks/use-practice-points";

/**
 * What a first solve pays, or what this one paid. Nothing shows until the score is known.
 * With `badge` the new badge line follows it. The Arena and community problem pages turn that off and show it under the answer.
 */
export function PointsLine({ points, badge = true }: { points: ProblemPoints; badge?: boolean }) {
  const text = points.data && practicePointsLine(points.data);
  return <>
    <p role="status" className="text-sm text-muted-foreground empty:hidden">{text}</p>
    {badge && <BadgeLine points={points} />}
  </>;
}

/** One plain line under the answer when this solve earned a practice badge. No animation, and it never repeats a badge. */
export function BadgeLine({ points }: { points: ProblemPoints }) {
  const text = newBadgeMessage(points.newBadges);
  return <p role="status" className="flex items-start gap-2 rounded-xl border p-4 text-sm font-medium text-foreground empty:hidden">
    {text && <><Award aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" />{text}</>}
  </p>;
}
