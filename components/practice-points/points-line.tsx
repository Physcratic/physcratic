import { practicePointsLine } from "@/lib/practice-points-contracts";
import type { ProblemPoints } from "@/hooks/use-practice-points";

/** What a first solve pays, or what this one paid. Nothing shows until the score is known. */
export function PointsLine({ points }: { points: ProblemPoints }) {
  const text = points.data && practicePointsLine(points.data);
  return <p role="status" className="text-sm text-muted-foreground empty:hidden">{text}</p>;
}
