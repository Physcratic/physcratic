import { Button } from "@/components/ui/button";
import type { ProblemProgress } from "@/lib/problem-progress-contracts";

export function ProgressAvailability({ progress, retry }: { progress: Pick<ProblemProgress, "sources" | "sourceStates">; retry: () => void }) {
  // Older responses carry only booleans. Missing data must remain a failure,
  // never an inferred disabled feature or an empty successful history.
  const practice = progress.sources.practice ? "available" : progress.sourceStates?.practice === "disabled" ? "disabled" : "unavailable";
  const authored = progress.sources.authored ? "available" : "unavailable";
  if (practice === "available" && authored === "available") return null;
  const failed = practice === "unavailable" || authored === "unavailable";
  return <div role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
    <p>
      {practice === "disabled" && "Practice and Arena account saving is currently off. "}
      {practice === "unavailable" && "Practice and Arena progress could not be loaded. "}
      {authored === "unavailable" && "Community progress could not be loaded. "}
      The lists show available saved results.
    </p>
    {failed && <Button variant="outline" className="min-h-11" onClick={retry}>Retry progress</Button>}
  </div>;
}
