"use client";
import { useEffect, useState } from "react";
import { StatementBlocks } from "./public-content";
import { buttonVariants } from "@/components/ui/button";
import { AuthoredPdf } from "./statement-pdfs";
import { publicSolutionPath, type PublicSolution } from "@/lib/authored-public-solution-contracts";
import { parsePublicSolution } from "@/lib/authored-public-hints";
import { PartLabel, SolutionCard, SolutionEmpty, SolutionLoading, SolutionRetry, SolutionSection, SolutionUnavailable } from "@/components/physics/solution-frame";

/*
 * The community worked solution in the presentation every kind of problem shares.
 * The loader keeps the rules of public-worked-solution.tsx exactly: the same public path with no credentials, the same
 * 15 second limit, a 404 or 409 marks the publication stale, and the response must match the problem, the revision and
 * the private media proxy paths or it is not shown. public-worked-solution.tsx is pinned by the owner's release package,
 * so it stays as it is and this file carries the shared look.
 */

// The spoiler line only goes with a solution that is actually shown. Every other state gets the neutral line.
const spoilers = "Contains spoilers. The community author's worked solution, as published.";
const description = "Community-authored problem.";

type Block = PublicSolution["parts"][number]["solution"][number];
// A block a student can read. An empty text or equation block left after deleting typed working is not.
const blockHasContent = (b: Block) => b.kind === "image" || Boolean(b.kind === "math" ? b.latex.trim() : b.spans.some(s => (s.kind === "text" ? s.text : s.latex).trim()));

function hasContent(solution: PublicSolution) {
  return solution.parts.some(p => p.solution.some(blockHasContent)) || solution.media.some(m => m.purpose === "solution-pdf");
}

export function PublicSolutionView({ solution }: { solution: PublicSolution }) {
  const urls = Object.fromEntries(solution.media.map(m => [m.id, publicSolutionPath(solution.problemId, solution.revisionId, m.id)]));
  const shown = hasContent(solution);
  return <SolutionCard description={shown ? spoilers : description}>
    {!shown && <SolutionEmpty />}
    {solution.parts.map((part, i) => part.solution.some(blockHasContent) ? <SolutionSection key={part.partId} id={`public-solution-${part.partId}`} heading={<PartLabel label={part.label || String(i + 1)} />}>
      <StatementBlocks problemId={solution.problemId} revisionId={solution.revisionId} blocks={part.solution} mediaUrls={urls} />
    </SolutionSection> : null)}
    {solution.media.filter(m => m.purpose === "solution-pdf").map((m, i) => <SolutionSection key={m.id} id={`public-solution-pdf-${m.id}`} heading={i === 0 ? "Official solution (PDF)" : `Official solution, PDF ${i + 1}`}>
      <a href={urls[m.id]} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "min-h-11 w-full whitespace-normal sm:w-fit sm:self-start" })}>{i === 0 ? "Open the official solution (PDF)" : `Open the official solution, PDF ${i + 1}`}</a>
      <AuthoredPdf url={urls[m.id]} label={`Solution PDF ${i + 1}`} />
    </SolutionSection>)}
  </SolutionCard>;
}

/** Shown in place of the solution while the public solutions flag is off. */
export function PublicSolutionUnavailable() {
  return <SolutionCard description={description}><SolutionUnavailable /></SolutionCard>;
}

export function PublicSolutionPanel({ problemId, revisionId, onStale, initialSolution }: { problemId: string; revisionId: string; onStale: () => void; initialSolution?: PublicSolution | null }) {
  const [solution, setSolution] = useState<PublicSolution | null>(initialSolution?.problemId === problemId && initialSolution.revisionId === revisionId ? initialSolution : null);
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController(); let alive = true;
    async function load() {
      try {
        const response = await fetch(publicSolutionPath(problemId, revisionId), { credentials: "omit", cache: "no-store", signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]) });
        if (!alive) return;
        if (response.status === 409 || response.status === 404) { setSolution(null); onStale(); return; }
        if (!response.ok) throw Error("Unavailable");
        const data = parsePublicSolution(await response.json());
        if (data.problemId !== problemId || data.revisionId !== revisionId || data.media.some(m => m.url !== publicSolutionPath(problemId, revisionId, m.id))) throw Error("Wrong selection");
        if (alive) { setSolution(data); setFailed(false); }
      } catch { if (alive && !abort.signal.aborted) { setSolution(null); setFailed(true); } }
    }
    void load();
    return () => { alive = false; abort.abort(); };
  }, [problemId, revisionId, onStale, retry]);
  if (failed) return <SolutionCard description={description}><SolutionRetry onRetry={() => { setFailed(false); setRetry(n => n + 1); }} /></SolutionCard>;
  return solution ? <PublicSolutionView solution={solution} /> : <SolutionCard description={description}><SolutionLoading /></SolutionCard>;
}
