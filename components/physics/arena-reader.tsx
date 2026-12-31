"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import useSWRImmutable from "swr/immutable";
import { RotateCcw } from "lucide-react";
import { arenaProblemSchema, type ArenaCatalogEntry } from "@/lib/arena-schema";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DocumentCard, ProblemDocumentTabs, ProblemFrame } from "./problem-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { ProblemHeading } from "./problem-heading";
import { getEstimatedProblemElo } from "@/lib/problem-archive";
import { ArenaDocument } from "./arena-document";
import { SolutionCard, SolutionLoading, SolutionRetry } from "./solution-frame";
import { AnswerWorkspace } from "./answer-workspace";
import { ArchiveAnswerPanel } from "./archive-answer-panel";
import { PartHints, hintButtonId } from "./arena-hints";
import { bareLabel } from "@/lib/part-colors";
import arenaIndex from "@/lib/arena/index.json";
import { solveTokens } from "./solve-ui";
import { PointsLine } from "@/components/practice-points/points-line";
import { useProblemPoints, useSolveMoment } from "@/hooks/use-practice-points";
import { SolveResult } from "@/components/practice-points/solve-result";
import { authClient } from "@/lib/auth-client";
import { practicePointsCopy } from "@/lib/practice-points-contracts";
import { SignedInReaderCompletion } from "@/components/personal-completions/reader-completion";

import {ProblemStatsPanel} from '@/components/community/problem-stats';
import {ReportControl} from '@/components/community/report-controls';
import {Discussions} from '@/components/community/discussions';
async function loadProblem(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("The Arena problem could not be loaded.");
  return arenaProblemSchema.parse(await response.json());
}

/** `statement` is the statement rendered on the server, so it is in the HTML before any script runs. */
/** `problem` comes without its hint text. `hintParts` holds only the letters of the parts that have hints. */
export type ArenaReaderProps = { problem: Omit<ArenaCatalogEntry, "hints">; statement?: ReactNode; hintParts?: string[]; statsEnabled?: boolean; commentsEnabled?: boolean; moderationEnabled?: boolean; completionsEnabled?: boolean; pointsEnabled?: boolean };
export function ArenaReader({ problem,statement,hintParts,statsEnabled=false,commentsEnabled=false,moderationEnabled=false,completionsEnabled=false,pointsEnabled=false }: ArenaReaderProps) {
  const [view, setView] = useState("statement");
  const session = authClient.useSession();
  const student = pointsEnabled && !session.isPending && !session.error && session.data?.user.emailVerified ? session.data.user.id : undefined;
  const points = useProblemPoints(`arena:${problem.id}`, student);
  const solve = useSolveMoment(student, `arena:${problem.id}`);
  // From the after-solve result: the solution tab, with focus on the document so the next key press is there.
  const readSolution = useCallback(() => {
    setView("solution");
    requestAnimationFrame(() => { const target = document.getElementById("arena-document"); target?.scrollIntoView({ block: "start" }); target?.focus({ preventScroll: true }); });
  }, []);
  const { note } = points;
  const hintShown = useCallback((part: string, count: number) => note({ opened: "hint", part, count }), [note]);
  // The tab opens the solution, and so does signing in with it open.
  useEffect(() => { if (view === "solution") note({ opened: "solution" }); }, [view, note]);
  const { data, isLoading, error, mutate } = useSWRImmutable(problem.path, loadProblem);
  // Existing order only: the next entry in the Arena index. Left out for the last problem.
  const position = arenaIndex.problems.findIndex((item) => item.id === problem.id);
  const nextProblem = position >= 0 ? arenaIndex.problems[position + 1] : undefined;
  const loading = <div role="status" className="flex flex-col gap-3"><span className="text-sm text-muted-foreground">Loading typeset problem…</span><Skeleton className="h-96 w-full" /></div>;
  const statementCard = <DocumentCard title="Problem statement" description={problem.original ? "Original Physcratic problem" : null}>{statement ?? (data ? <ArenaDocument content={data.statement} /> : error ? <Alert variant="destructive"><AlertTitle>Could not load this problem</AlertTitle><AlertDescription><Button variant="outline" className="min-h-11" onClick={() => mutate()}><RotateCcw data-icon="inline-start" />Retry</Button></AlertDescription></Alert> : loading)}</DocumentCard>;
  // Each part's hints sit in its own answer card, between the label and the box. The panel asks only for the first box of each lettered part.
  const hints = data?.hints;
  const hintLetters = hints ? Object.keys(hints).filter((part) => hints[part].length > 0) : !data && !error ? hintParts ?? [] : [];
  const hintNote = points.earning ? practicePointsCopy.hint : undefined;
  const beforeBox = (part: { sourcePart: string }) => {
    const letter = bareLabel(part.sourcePart);
    if (!hintLetters.includes(letter)) return null;
    return <PartHints key={`${problem.id}-${letter}`} part={letter} hints={hints?.[letter]} note={hintNote} onShown={hintShown} />;
  };
  // See hint moves focus to the next hint button of the first part to revisit, or of the first part that still has one.
  const seeHint = (sourcePart?: string) => {
    const letter = sourcePart ? bareLabel(sourcePart) : undefined;
    const target = (letter && document.getElementById(hintButtonId(letter))) || hintLetters.map((part) => document.getElementById(hintButtonId(part))).find(Boolean);
    target?.focus();
  };
  // The worked solution uses the presentation every kind of problem shares.
  const solutionCard = <SolutionCard description={problem.original ? null : "Contains spoilers. Transcribed from the supplied worked solution, including its assumptions and qualifications."}>{data ? <ArenaDocument content={data.solution} /> : error ? <SolutionRetry onRetry={() => mutate()} /> : <SolutionLoading />}</SolutionCard>;
  return <section className={`mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-6 ${solveTokens}`} aria-labelledby="arena-problem-title">
    <ProblemHeading id="arena-problem-title" title={problem.title} source="Physcratic Arena" estimate={String(getEstimatedProblemElo(problem.id))} tags={[problem.topic, ...problem.tags]}>
      {pointsEnabled && <PointsLine points={points} badge={false} />}
      <p className="text-pretty leading-relaxed text-muted-foreground">{problem.summary}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Published by Physcratic</p>
        {completionsEnabled && <SignedInReaderCompletion problemKey={`arena:${problem.id}`} />}
      </div>
    </ProblemHeading>
    {moderationEnabled&&<ReportControl subject={{kind:'problem',key:`arena:${problem.id}`}}/>}
    {statsEnabled&&<ProblemStatsPanel problemKey={`arena:${problem.id}`}/>}
    {isLoading && !statement && loading}
    {error && !statement && <Alert variant="destructive"><AlertTitle>Could not load this problem</AlertTitle><AlertDescription><Button variant="outline" className="min-h-11" onClick={() => mutate()}><RotateCcw data-icon="inline-start" />Retry</Button></AlertDescription></Alert>}
    {(data || statement) && <ProblemFrame
      document={<ProblemDocumentTabs id="arena-document" key={problem.id} value={view} onValueChange={setView}
        statementLabel="Problem statement" solutionLabel="Worked solution" solutionTour="solution-tab" solutionNote={points.earning ? practicePointsCopy.solution : undefined}
        statement={statementCard} solution={solutionCard} />}
      answer={<AnswerWorkspace><ArchiveAnswerPanel key={problem.id} problemId={problem.id} stepNumbers={false} beforeBox={beforeBox} onSeeHint={hintLetters.length ? seeHint : undefined} />{pointsEnabled && <SolveResult {...solve} rating={getEstimatedProblemElo(problem.id)} currentId={problem.id} onReadSolution={readSolution} badges={points.newBadges} />}</AnswerWorkspace>} />}
    {nextProblem && <nav aria-label="Arena continuation" className="flex flex-col items-start gap-2 border-t pt-4"><Button asChild variant="outline" className="min-h-11"><Link href={`/dashboard/problems/${nextProblem.id}`}>Next in Arena</Link></Button><p className="text-sm text-muted-foreground">Follows Arena catalogue order.</p></nav>}
    {commentsEnabled&&<Discussions moderationEnabled={moderationEnabled} problemKey={`arena:${problem.id}`}/>}
  </section>;
}
