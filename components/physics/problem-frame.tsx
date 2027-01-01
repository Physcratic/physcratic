import { useId, type ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SolutionWarning } from "@/components/practice-points/solution-warning";

/**
 * The frame both problem pages share. The main column holds the document tabs, and the answer column sits beside it
 * from xl up (23rem) and below it on a narrow screen, so the answer area always comes after the statement.
 * With no answer column the document takes the full width.
 */
export function ProblemFrame({ document, answer }: { document: ReactNode; answer: ReactNode }) {
  return <div className={answer == null ? "grid min-w-0 items-start gap-6" : "grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]"}>{document}{answer}</div>;
}

type DocumentTabsProps = {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  statementLabel: ReactNode;
  /** The Worked solution tab appears only when a solution is given. */
  solutionLabel?: ReactNode;
  solutionTour?: string;
  listLabel?: string;
  statement: ReactNode;
  solution?: ReactNode;
  /** One line beside the tabs about opening the solution. Shown only while the statement is open. */
  solutionNote?: string;
  /** Asks before the solution tab opens when that would cost practice points. The page renders its sheet. */
  solutionWarning?: SolutionWarning;
};

/** The Statement and Worked solution tabs. The statement stays mounted, so what a person typed beside it is kept. */
export function ProblemDocumentTabs({ id, value, onValueChange, statementLabel, solutionLabel, solutionTour, listLabel, statement, solution, solutionNote, solutionWarning }: DocumentTabsProps) {
  const noteId = useId();
  // Found by attribute, not a ref, because this file also renders on the server. Radix owns the tab's id.
  const solutionTab = () => document.querySelector<HTMLElement>(`[data-solution-tab="${CSS.escape(noteId)}"]`);
  const change = (next: string) => {
    if (next === "solution" && solutionWarning) solutionWarning.guard(() => onValueChange(next), solutionTab());
    else onValueChange(next);
  };
  const hasSolution = solutionLabel !== undefined;
  return <Tabs id={id} tabIndex={id ? -1 : undefined} value={hasSolution ? value : "statement"} onValueChange={change}
    // While it would ask, focus alone never opens the solution, so returning focus to the tab after Keep trying does not ask again.
    activationMode={solutionWarning?.warn ? "manual" : "automatic"} className="flex min-w-0 scroll-mt-24 flex-col gap-4">
    {/* A lone Statement tab is not a choice, so the row appears only when there is a solution to switch to. */}
    {hasSolution && <TabsList aria-label={listLabel} className="h-auto w-fit max-w-full flex-wrap">
      <TabsTrigger className="min-h-11" value="statement">{statementLabel}</TabsTrigger>
      <TabsTrigger data-solution-tab={noteId} className="min-h-11" value="solution" data-tour={solutionTour} aria-describedby={solutionNote && value !== "solution" ? noteId : undefined}>{solutionLabel}</TabsTrigger>
    </TabsList>}
    {hasSolution && solutionNote && value !== "solution" && <p id={noteId} className="text-sm text-muted-foreground">{solutionNote}</p>}
    <TabsContent value="statement" forceMount className="min-w-0 data-[state=inactive]:hidden"><div className="flex min-w-0 flex-col gap-6">{statement}</div></TabsContent>
    {hasSolution && <TabsContent value="solution" className="min-w-0 data-[state=inactive]:hidden"><div className="flex min-w-0 flex-col gap-6">{solution}</div></TabsContent>}
  </Tabs>;
}

/** One document in the frame: a flat card with a heading and optional context. */
export function DocumentCard({ title, description, children }: { title: string; description: ReactNode; children: ReactNode }) {
  return <Card className="min-w-0 shadow-none"><CardHeader><CardTitle><h2>{title}</h2></CardTitle>{description != null && <CardDescription>{description}</CardDescription>}</CardHeader><CardContent className="min-w-0">{children}</CardContent></Card>;
}
