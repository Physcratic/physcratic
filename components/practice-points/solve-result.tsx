"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { ArrowRight, Award, Check, CircleCheck, Flame, Target, X } from "lucide-react";
import { LoadingLines } from "@/components/loading-lines";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/components/ui/use-mobile";
import type { SolveMoment } from "@/hooks/use-practice-points";
import { useProblemHistory } from "@/hooks/use-problem-history";
import arenaIndex from "@/lib/arena/index.json";
import type { PracticeProblem, PracticeSummary } from "@/lib/practice-points-contracts";
import { awardWords, goalWords, milestoneTitle } from "@/lib/practice-points-moment";
import { nextByRating } from "@/lib/practice-points-next";
import { getEstimatedProblemElo } from "@/lib/problem-archive";
import { newBadgeMessage, type PracticeBadgeId } from "@/lib/practice-badges";
import { cn } from "@/lib/utils";

const arenaRatings = arenaIndex.problems.map(item => ({ id: item.id, rating: getEstimatedProblemElo(item.id), title: item.title }));

type Props = {
  moment: SolveMoment | null;
  close: () => void;
  award: PracticeProblem["award"];
  summary: PracticeSummary | undefined;
  /** The rating of the problem just solved, or null when it shows none. Without one there is no Next problem. */
  rating: number | null;
  /** The Arena problem just solved, so it is never suggested. */
  currentId?: string;
  /** Opens the worked solution on this page. Left out when the page has none to show. */
  onReadSolution?: () => void;
  /** Badges earned during this visit. They show once: in the result when it opens, otherwise as one line under the answer. */
  badges: readonly PracticeBadgeId[];
};

/**
 * The moment after a save completes a problem, or a save makes today a streak milestone. Inline at the end of the
 * answer column, a bottom sheet on a phone. A first solved part of the day with no milestone gets one status line.
 */
export function SolveResult(props: Props) {
  const mobile = useIsMobile();
  const { moment } = props;
  const message = newBadgeMessage(props.badges);
  const card = moment !== null && !(moment.kind === "part" && moment.milestone === null);
  // Badge news the result has already said is not repeated under the answer once the result closes.
  const [carried, setCarried] = useState<string | null>(null);
  useEffect(() => { if (card && message) setCarried(message); }, [card, message]);
  const line = message && !card && message !== carried
    ? <p role="status" className="flex items-start gap-2 rounded-xl border p-4 text-sm font-medium text-foreground"><Award aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" />{message}</p>
    : null;
  if (!card) return <>
    {moment && <p role="status" className="flex items-center gap-2 text-sm"><Check aria-hidden="true" className="size-4 shrink-0 text-success-ink" />Today counts for your streak.</p>}
    {line}
  </>;
  return mobile ? <ResultSheet key={moment.id} {...props} moment={moment} badge={message} /> : <ResultInline key={moment.id} {...props} moment={moment} badge={message} />;
}

function ResultInline(props: Card) {
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    const frame = requestAnimationFrame(() => heading.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <section aria-labelledby={id} data-solve-result="" className="solve-moment flex min-w-0 flex-col gap-6 rounded-xl border bg-card p-6">
      <Body {...props} headingId={id} heading={heading} layout="inline" />
    </section>
  );
}

function ResultSheet(props: Card) {
  const heading = useRef<HTMLHeadingElement>(null);
  const reading = useRef(false);
  const { onReadSolution } = props;
  // Reading the solution moves focus to it, so the sheet does not hand focus back to the answer.
  const read = onReadSolution && (() => { reading.current = true; onReadSolution(); });
  // The sheet is portalled, so this marks where it belongs. Closing hands focus back to the answer column it came from.
  const anchor = useRef<HTMLSpanElement>(null);
  // Closing runs here first, so the sheet can hand focus back before the result is cleared.
  const [open, setOpen] = useState(true);
  return (<>
    <span ref={anchor} hidden />
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" aria-describedby={undefined} data-solve-result=""
        onOpenAutoFocus={event => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (!reading.current) anchor.current?.closest<HTMLElement>("[data-answer-workspace]")?.focus();
          props.close();
        }}
        className={cn(
          "solve-moment flex max-h-[85dvh] flex-col gap-6 overflow-y-auto rounded-t-xl bg-card p-4 pb-6 pt-8",
          "data-[state=open]:animate-none data-[state=closed]:animate-none",
          "[&>button:last-child]:right-2 [&>button:last-child]:top-2 [&>button:last-child]:flex [&>button:last-child]:size-11 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:opacity-100",
        )}>
        <Body {...props} close={() => setOpen(false)} onReadSolution={read} heading={heading} layout="sheet" />
      </SheetContent>
    </Sheet>
  </>);
}

type Card = Props & { moment: SolveMoment; badge: string | null };

function Body({ moment, close, award, summary, rating, currentId, onReadSolution, badge, headingId, heading, layout }: Card & {
  headingId?: string; heading: RefObject<HTMLHeadingElement | null>; layout: "inline" | "sheet";
}) {
  const solved = moment.kind === "solved";
  const title = moment.milestone !== null ? milestoneTitle(moment.milestone) : "Problem solved";
  const words = solved && award ? awardWords(award) : null;
  const headingClass = "text-lg font-medium focus:outline-none";
  const sheet = layout === "sheet";
  return (
    <>
      <div className={cn("flex min-w-0 items-center gap-2", !sheet && "justify-between")}>
        <div className="flex min-w-0 items-center gap-2">
          {moment.milestone === null && <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-success-ink" />}
          {sheet
            ? <SheetTitle ref={heading} tabIndex={-1} className={headingClass}>{title}</SheetTitle>
            : <h2 ref={heading} id={headingId} tabIndex={-1} className={headingClass}>{title}</h2>}
        </div>
        {!sheet && <Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Close" onClick={close}><X aria-hidden="true" /></Button>}
      </div>
      {moment.milestone !== null && (
        <div className="flex flex-col items-start gap-4">
          <span aria-hidden="true" className="solve-moment-mark flex size-16 items-center justify-center rounded-full border border-success-ink bg-success-tint text-success-ink"><Award className="size-8" /></span>
          <p className="text-sm text-muted-foreground">{solved ? "Problem solved. " : "A part is solved. "}One solved part a day keeps it going.</p>
        </div>
      )}
      {words && (
        <div className="flex flex-col gap-1">
          {words.points && <p className="text-2xl font-medium tabular-nums">{words.points}</p>}
          <p className="text-sm text-muted-foreground">{words.detail}</p>
        </div>
      )}
      {summary && <Stats summary={summary} streak={moment.milestone === null} />}
      {badge && <p role="status" className="flex items-start gap-2 text-sm font-medium"><Award aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-ink" />{badge}</p>}
      {solved ? <NextProblem rating={rating} currentId={currentId} onReadSolution={onReadSolution} close={close} sheet={sheet} />
        : <div className="flex"><Button className={cn("min-h-11", sheet && "w-full")} onClick={close}>Back to the problem</Button></div>}
    </>
  );
}

function Stats({ summary, streak }: { summary: PracticeSummary; streak: boolean }) {
  const goal = goalWords(summary);
  return (
    <dl className="grid grid-cols-2 gap-4">
      {streak && (
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="flex items-center gap-2 font-medium"><Flame aria-hidden="true" className="size-4 shrink-0 text-progress-ink" />{summary.streak} day streak</dt>
          <dd className="text-sm text-muted-foreground">{summary.week.find(day => day.day === summary.today.day)?.state === "solved" ? "Today counts" : "Solve a part to count today"}</dd>
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <dt className="flex items-center gap-2 font-medium"><Target aria-hidden="true" className={cn("size-4 shrink-0", summary.today.points >= summary.today.goal && "text-success-ink")} />{goal.title}</dt>
        <dd className="text-sm tabular-nums text-muted-foreground">{goal.detail}</dd>
      </div>
    </dl>
  );
}

function NextProblem({ rating, currentId, onReadSolution, close, sheet }: {
  rating: number | null; currentId?: string; onReadSolution?: () => void; close: () => void; sheet: boolean;
}) {
  // The student's own saved progress, read now and only to skip what they have solved. If it cannot be read, rating alone decides.
  const history = useProblemHistory(rating !== null);
  const next = useMemo(() => {
    if (rating === null || history.isLoading) return null;
    const skip = new Set(history.progress?.progress.filter(entry => entry.kind === "arena" && entry.status === "solved").map(entry => entry.problemId));
    if (currentId) skip.add(currentId);
    const found = nextByRating(arenaRatings, rating, skip);
    return found ? arenaRatings.find(item => item.id === found.id)! : null;
  }, [rating, currentId, history.isLoading, history.progress]);
  const button = cn("min-h-11", sheet && "w-full");
  return (
    <div className="flex flex-col gap-4">
      {rating !== null && history.isLoading && <LoadingLines label="Finding a next problem…" lines={2} />}
      {next && (
        <div className="flex min-w-0 flex-col gap-1 rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Next problem</p>
          <p className="break-words font-medium">{next.title}</p>
          <p className="text-sm text-muted-foreground">Arena, rating {next.rating.toLocaleString("en-US")}. Similar rating to the one you just solved.</p>
        </div>
      )}
      <div className={sheet ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>
        {next && <Button asChild className={button}><Link href={`/dashboard/problems/${next.id}`}>Start next problem<ArrowRight data-icon="inline-end" aria-hidden="true" /></Link></Button>}
        {onReadSolution && <Button variant="outline" className={button} onClick={() => { close(); onReadSolution(); }}>Read the worked solution</Button>}
        <Button asChild variant="ghost" className={button}><Link href="/dashboard">Back to Lobby</Link></Button>
      </div>
    </div>
  );
}
