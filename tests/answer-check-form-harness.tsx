import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { AnswerCheckForm, type AnswerPart } from "../components/physics/answer-check-form";
import type { ArchivePartResult } from "../lib/archive-grading-contracts";

const part = (id: string, kind: AnswerPart["kind"]): AnswerPart => ({ id, sourcePart: id, label: `Part ${id}`, kind, unit: "", symbols: ["x"], symbolConditions: [], help: "" });
// ?units=long gives the two number boxes long units, one with spaces and one without, for the narrow screen check.
const longUnits = new URLSearchParams(location.search).get("units") === "long";
const parts = [
  { ...part("a", "numeric"), unit: longUnits ? "kilogram metres squared per second per kelvin per mole" : "" },
  { ...part("b", "numeric"), unit: longUnits ? "kilogrammetressquaredpersecondperkelvinpermole" : "" },
  part("c", "special"),
];
type Probe = { checks: Record<string, string>[]; next: ArchivePartResult[]; setBusy: (busy: boolean) => void };
const probe: Probe = { checks: [], next: [], setBusy: () => {} };
(window as unknown as { __probe: Probe }).__probe = probe;

/** A plain consumer: it keeps the answers, records each check and shows the results it was told to return. */
function Harness() {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<ArchivePartResult[] | null>(null);
  const [correct, setCorrect] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  probe.setBusy = setBusy;
  return <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4"><h1 className="text-2xl">Answer check form test</h1>
    <AnswerCheckForm parts={parts} answers={answers} onAnswerChange={(id, value) => { setAnswers({ ...answers, [id]: value }); setResults(null); }}
      check={(typed) => {
        probe.checks.push({ ...typed });
        setResults(probe.next);
        setCorrect(Object.fromEntries(probe.next.filter((item) => item.status === "correct").map((item) => [item.partId, typed[item.partId] ?? ""])));
      }}
      results={results} correctAnswers={correct} correctMessages={{}} busy={busy} error="" />
  </main>;
}
createRoot(document.getElementById("root")!).render(<React.StrictMode><Harness /></React.StrictMode>);
