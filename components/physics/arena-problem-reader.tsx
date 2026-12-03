"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import useSWRImmutable from "swr/immutable";
import { RotateCcw } from "lucide-react";
import { arenaProblemSchema, type ArenaCatalogEntry } from "@/lib/arena-schema";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { DocumentCard, ProblemDocumentTabs, ProblemFrame } from "./problem-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { ProblemHeading } from "./problem-heading";
import { getEstimatedProblemElo } from "@/lib/problem-archive";
import { ArenaDocument } from "./arena-document";
import { SolutionCard, SolutionLoading, SolutionRetry } from "./solution-frame";
import { AnswerWorkspace } from "./answer-workspace";
import { ArchiveAnswerPanel } from "./archive-answer-panel";
import { ArenaHints } from "./arena-hints";
import arenaIndex from "@/lib/arena/index.json";
import { SolveSteps, StepNumber, solveTokens } from "./solve-ui";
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
type ArenaReaderProps = { problem: ArenaCatalogEntry; statement?: ReactNode; statsEnabled?: boolean; commentsEnabled?: boolean; moderationEnabled?: boolean; completionsEnabled?: boolean };
export function ArenaProblemReader(props: ArenaReaderProps) {
  return <ArenaReader key={props.problem.id} {...props} />;
}
function ArenaReader({ problem,statement,statsEnabled=false,commentsEnabled=false,moderationEnabled=false,completionsEnabled=false }: ArenaReaderProps) {
  const [view, setView] = useState("statement");
  const { data, isLoading, error, mutate } = useSWRImmutable(problem.path, loadProblem);
  // Existing order only: the next entry in the Arena index. Left out for the last problem.
  const position = arenaIndex.problems.findIndex((item) => item.id === problem.id);
  const nextProblem = position >= 0 ? arenaIndex.problems[position + 1] : undefined;
  const loading = <div role="status" className="flex flex-col gap-3"><span className="text-sm text-muted-foreground">Loading typeset problem…</span><Skeleton className="h-96 w-full" /></div>;
  const statementCard = <DocumentCard title="Problem statement" description={problem.original ? "Original Physcratic problem" : "Transcribed text and LaTeX, with original diagrams."}>{statement ?? (data ? <ArenaDocument content={data.statement} /> : error ? <Alert variant="destructive"><AlertTitle>Could not load this problem</AlertTitle><AlertDescription><Button variant="outline" className="min-h-11" onClick={() => mutate()}><RotateCcw data-icon="inline-start" />Retry</Button></AlertDescription></Alert> : loading)}</DocumentCard>;
  // The worked solution uses the presentation every kind of problem shares.
  const solutionCard = <SolutionCard description={problem.original ? "Contains spoilers. Original Physcratic worked solution." : "Contains spoilers. Transcribed from the supplied worked solution, including its assumptions and qualifications."}>{data ? <ArenaDocument content={data.solution} /> : error ? <SolutionRetry onRetry={() => mutate()} /> : <SolutionLoading />}</SolutionCard>;
  return <section className={`mx-auto flex w-full max-w-[1440px] min-w-0 flex-col gap-6 ${solveTokens}`} aria-labelledby="arena-problem-title">
    <ProblemHeading id="arena-problem-title" title={problem.title} source="Physcratic Arena" estimate={String(getEstimatedProblemElo(problem.id))} tags={[problem.topic, ...problem.tags]}>
      <p className="text-pretty leading-relaxed text-muted-foreground">{problem.summary}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Published by Physcratic</p>
        {completionsEnabled && <SignedInReaderCompletion problemKey={`arena:${problem.id}`} />}
      </div>
    </ProblemHeading>
    {moderationEnabled&&<ReportControl subject={{kind:'problem',key:`arena:${problem.id}`}}/>}
    {statsEnabled&&<ProblemStatsPanel problemKey={`arena:${problem.id}`}/>}
    <SolveSteps hrefs={{1:"#arena-document",2:"#step-answer",3:"#step-check",4:"#arena-document"}} onNavigate={step => { if (step === 1) setView("statement"); if (step === 4) setView("solution"); }} />
    {isLoading && !statement && loading}
    {error && !statement && <Alert variant="destructive"><AlertTitle>Could not load this problem</AlertTitle><AlertDescription><Button variant="outline" className="min-h-11" onClick={() => mutate()}><RotateCcw data-icon="inline-start" />Retry</Button></AlertDescription></Alert>}
    {(data || statement) && <ProblemFrame
      document={<ProblemDocumentTabs id="arena-document" key={problem.id} value={view} onValueChange={setView}
        statementLabel={<><StepNumber>1</StepNumber>Problem statement</>} solutionLabel={<><StepNumber>4</StepNumber>Worked solution</>} solutionTour="solution-tab"
        statement={statementCard} solution={solutionCard} />}
      answer={<AnswerWorkspace><Card className="min-w-0 shadow-none"><CardContent className="pt-6"><ArchiveAnswerPanel key={problem.id} problemId={problem.id} onSeeHint={data?.hints ? () => document.getElementById("arena-hints")?.focus() : undefined} /></CardContent></Card>{data?.hints && <ArenaHints hints={data.hints} />}<nav aria-label="Problem documents" className="flex flex-wrap gap-3"><Button asChild variant="outline" className="min-h-11"><a href="#arena-document" onClick={() => setView("statement")}>Back to statement</a></Button><Button asChild variant="outline" className="min-h-11"><a href="#arena-document" onClick={() => setView("solution")}>View worked solution</a></Button></nav></AnswerWorkspace>} />}
    {nextProblem && <nav aria-label="Arena continuation" className="flex flex-col items-start gap-2 border-t pt-4"><Button asChild variant="outline" className="min-h-11"><Link href={`/dashboard/problems/${nextProblem.id}`}>Next in Arena</Link></Button><p className="text-sm text-muted-foreground">Follows Arena catalogue order.</p></nav>}
    {commentsEnabled&&<Discussions moderationEnabled={moderationEnabled} problemKey={`arena:${problem.id}`}/>}
  </section>;
}
