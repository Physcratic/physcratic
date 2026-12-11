import React from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ProblemRoom } from "../components/physics/problem-room";
import { ArenaProblemReader } from "../components/physics/arena-problem-reader";
import { ImportedProblemReader } from "../components/physics/imported-problem-reader";
import { PublicSolutionPanel, PublicSolutionUnavailable } from "../components/authored/public-solution-panel";
import { ProblemDocumentTabs } from "../components/physics/problem-frame";
import { catalogProblems } from "../lib/corpus-catalog";
import arenaIndex from "../lib/arena/index.json";
import type { ArenaCatalogEntry } from "../lib/arena-schema";

// The real readers with their own loaders. The test server decides what each loader receives.
declare global { interface Window { __frame: { kind: "arena" | "imported" | "community"; state: string; id: string; problemId: string; revisionId: string } } }
const f = window.__frame;
const fixture = (path: string) => `/fixture${path}?state=${f.state}`;
function Community() {
  const [tab, setTab] = React.useState("solution");
  const solution = f.state === "unavailable" ? <PublicSolutionUnavailable /> : <PublicSolutionPanel problemId={f.problemId} revisionId={f.revisionId} onStale={() => {}} />;
  return <><h1 className="text-2xl font-semibold">Community fixture</h1><ProblemDocumentTabs value={tab} onValueChange={setTab} statementLabel="Problem statement" solutionLabel="Worked solution" statement={<p>Fixture statement</p>} solution={solution} /></>;
}
function body() {
  if (f.kind === "arena") {
    const entry = arenaIndex.problems.find(p => p.id === f.id) as ArenaCatalogEntry;
    return <ArenaProblemReader problem={{ ...entry, path: fixture(entry.path) }} statement={<p>Fixture statement</p>} />;
  }
  if (f.kind === "imported") {
    const problem = catalogProblems.find(p => p.id === f.id)!;
    // No catalogue problem is Russian-source today, so the English version failure is reached by marking one as Russian.
    return <ImportedProblemReader problem={{ ...problem, importPath: fixture(problem.importPath!), ...(f.state === "english" ? { importLanguage: "ru" as const } : {}) }} asPage />;
  }
  return <Community />;
}
createRoot(document.getElementById("root")!).render(<AppRouterContext.Provider value={{ push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} } as never}><ProblemRoom>{body()}</ProblemRoom></AppRouterContext.Provider>);
