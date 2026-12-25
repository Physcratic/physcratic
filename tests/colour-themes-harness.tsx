// The real Appearance section on its own, for tests/colour-themes.browser.mjs, with the three places Effects shows: a tour card, its
// target ring (the same classes as components/tour/guided-tour.tsx) and the real Solved note.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { AppearanceSettings } from "../components/community/appearance-settings";
import { SolvedBanner } from "../components/physics/part-progress";
import { SnowLayer } from "../components/snow-layer";
import { FestiveLights, FestiveSnowman } from "../components/festive";
import { AnswerCheckForm, type AnswerPart } from "../components/physics/answer-check-form";
import type { ArchivePartResult } from "../lib/archive-grading-contracts";
import { tourCardEffect, tourTargetEffect } from "../components/tour/tour-effects";

// ?page=problem is a page with no calm mark, with the real answer form. Typing 1 is correct and anything else is not.
const problem = new URLSearchParams(location.search).get("page") === "problem";
const parts = ["a", "b"].map((id) => ({ id, sourcePart: id, label: `Part ${id}`, kind: "numeric", unit: "", symbols: [], symbolConditions: [], help: "" }) as AnswerPart);
function Answers() {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<ArchivePartResult[] | null>(null);
  return <AnswerCheckForm parts={parts} answers={answers} onAnswerChange={(id, value) => { setAnswers({ ...answers, [id]: value }); setResults(null); }}
    check={(typed) => setResults(parts.map(({ id }) => ({ partId: id, status: typed[id] === "1" ? "correct" : "incorrect", message: "Checked." }) as ArchivePartResult))}
    results={results} correctAnswers={Object.fromEntries((results ?? []).filter((r) => r.status === "correct").map((r) => [r.partId, answers[r.partId]]))} correctMessages={{}} busy={false} error="" />;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <header data-festive-band="" className="border-b p-4"><button type="button" className="rounded-md border px-3 py-2">Band button</button> <span className="text-muted-foreground">Band text</span></header>
      <FestiveLights />
      {!problem && <span hidden data-calm-page="" />}
      <main className="mx-auto max-w-3xl space-y-6 p-4"><h1 className="sr-only">Colour themes test</h1><AppearanceSettings />
        <div className="relative"><p className="p-2">Tour target</p><div aria-hidden="true" data-test-ring="" className={`pointer-events-none absolute inset-0 rounded-md ring-2 ring-primary ring-offset-2 ring-offset-background ${tourTargetEffect}`} /></div>
        <div role="dialog" aria-label="Tour card" data-test-card="" className={`space-y-3 rounded-xl border-2 border-primary p-4 text-card-foreground ${tourCardEffect}`}>
          <p className="text-lg font-semibold">The main question</p><p className="text-base">Write the question here.</p>
          <span className="text-sm text-muted-foreground">1 of 12</span>
        </div>
        <div data-test-place="" className="relative rounded-lg border bg-card p-6" data-festive-snow=""><FestiveSnowman className="right-2 bottom-0 h-14 w-[51px]" /><h2 data-festive-title="">Title</h2></div>
        {problem ? <Answers /> : <SnowLayer />}
        <div data-test-banner=""><SolvedBanner /></div>
      </main>
    </ThemeProvider>
  </React.StrictMode>,
);
