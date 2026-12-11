import React from "react";
import { createRoot } from "react-dom/client";
import { ProblemRoom } from "../components/physics/problem-room";
import { ProblemReader } from "../components/physics/problem-reader";
import { ArenaProblemReader } from "../components/physics/arena-problem-reader";
import { ImportedProblemReader } from "../components/physics/imported-problem-reader";
import { problems } from "../lib/physics";
import arena from "../lib/arena/index.json";
import { catalogProblems } from "../lib/corpus-catalog";
import { hasOlympiadAnswerFields } from "../lib/olympiad/catalog";
import imported from "../public/corpus/english-problems/ipho-2026-t1.json";
import type { ImportedProblem } from "../lib/imported-corpus-schema";
import type { ArenaCatalogEntry } from "../lib/arena-schema";
const kind = new URLSearchParams(location.search).get("kind");
// "imported" is the document under a catalogue id with no key yet and "checked" is it under an id with automatic checks.
// The id is all that decides the answer column, so the parallel key files can key any one problem without breaking this.
const unchecked = { ...catalogProblems.find(p => p.id === "ipho-2026-t1")!, id: catalogProblems.find(p => !hasOlympiadAnswerFields(p.id))!.id };
createRoot(document.getElementById("root")!).render(<ProblemRoom>
  {kind === "arena" ? <ArenaProblemReader problem={arena.problems[0] as ArenaCatalogEntry} statement={<p>Find the displacement of a moving particle.</p>} /> : kind === "imported" ? <ImportedProblemReader asPage problem={unchecked} initialData={imported as ImportedProblem} onBack={() => {}} /> : kind === "checked" ? <ImportedProblemReader asPage problem={{ ...catalogProblems.find(p => p.id === "ipho-2026-t1")!, id: "eupho-2018-t1" }} initialData={imported as ImportedProblem} onBack={() => {}} /> : <ProblemReader problem={problems[0]} />}
</ProblemRoom>);
