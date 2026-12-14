// The real Studio text box, the hints editor, the Studio preview and the community readers, all on one page and fed from the
// same in-memory content, for tests/centred-equations.browser.mjs. No API, no database.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { RichMathText, type Span } from "../components/authoring/rich-math-text";
import { BlocksEditor, ReaderBlocks } from "../components/authoring/editor-fields";
import { ConfirmProvider } from "../components/authoring/confirm-sheet";
import { AuthoredBlocks } from "../components/authored/authored-blocks";
import { PublicSolutionView } from "../components/authored/public-solution-panel";
import { PublicHints } from "../components/authored/public-hints";
import type { EditorBlock } from "../lib/problem-authoring-editor";
import { publicSolutionPolicy } from "../lib/authored-solution-policy";

const id = () => crypto.randomUUID();
const t = (text: string): Span => ({ kind: "text", text });
const m = (latex: string): Span => ({ kind: "math", latex });
const long = Array(40).fill("x^2+v^2").join("+");

declare global {
  interface Window { __spans: Span[]; __hints: EditorBlock[] }
}

function Editor() {
  // A lone equation between two sentences, and an equation inside a sentence.
  const [spans, setSpans] = useState<Span[]>([t("Taking moments about the pivot,\n"), m("Mg\\frac{L}{6}=mgx"), t("\nso the distance is "), m("x=\\frac L6"), t(".")]);
  const [hints, setHints] = useState<EditorBlock[]>([{ id: id(), kind: "text", spans: [t("Balance the torques:\n"), m("\\tau_1=\\tau_2")] }]);
  window.__spans = spans;
  window.__hints = hints;
  const blocks: EditorBlock[] = [{ id: "00000000-0000-4000-8000-0000000000aa", kind: "text", spans }];
  return (
    <ConfirmProvider>
      <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4">
        <h1 className="text-2xl font-semibold">Centred equations</h1>
        <h2 className="text-xl font-semibold">Studio</h2>
        <section className="space-y-4">
          <p id="q-label" className="text-base font-semibold">Worked solution</p>
          <RichMathText id="q" labelId="q-label" spans={spans} onChange={setSpans} placeholder="" />
        </section>
        <section className="space-y-4">
          <BlocksEditor scope="solution" label="Hints" tone="hint" blocks={hints} onChange={setHints} />
        </section>
        <section aria-label="Student preview" data-view="preview" className="rounded-lg border p-4">
          <ReaderBlocks blocks={blocks} />
        </section>
        <section aria-label="Reader" data-view="reader" className="rounded-lg border p-4">
          <AuthoredBlocks blocks={blocks} problemId={id()} revisionId={id()} />
        </section>
      </main>
    </ConfirmProvider>
  );
}

function readerContent() {
  const statement = [
    { id: id(), kind: "text" as const, spans: [t("A uniform plank of length L rests on a pivot at L/3, so the lever arm is\n"), m("\\frac L2-\\frac L3=\\frac L6"), t("\nfrom the centre.")] },
    { id: id(), kind: "text" as const, spans: [t("A long expansion follows.\n"), m(long)] },
    { id: id(), kind: "text" as const, spans: [t("The energy is "), m("E=\\frac12 mv^2"), t(" in a sentence.")] },
    // A text block that is only a lone equation, then an equation block, each with a block of text after it. Their gap comes
    // from the block spacing, not the paragraph spacing inside one block.
    { id: id(), kind: "text" as const, spans: [m("F=ma")] },
    { id: id(), kind: "text" as const, spans: [t("Newton's second law, then the momentum.")] },
    { id: id(), kind: "math" as const, latex: "p=mv" },
    { id: id(), kind: "text" as const, spans: [t("The two agree when the mass is constant.")] },
  ];
  const partId = id();
  const solution = {
    problemId: id(), revisionId: id(), policy: publicSolutionPolicy, media: [],
    parts: [{ partId, label: "a", hints: [statement[0]], solution: [statement[0], statement[1]] }],
  };
  return { statement, solution };
}
// Made once, so the ids stay the same between renders.
const content = readerContent();

function Reader() {
  const { statement, solution } = content;
  const [shown, setShown] = useState<Record<string, number>>({});
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4">
      <h1 className="text-2xl font-semibold">Plank on a pivot</h1>
      <section aria-label="Statement" data-view="statement">
        <AuthoredBlocks blocks={statement} problemId={solution.problemId} revisionId={solution.revisionId} />
      </section>
      <PublicHints solution={solution} shown={shown} onShownChange={(p, n) => setShown((s) => ({ ...s, [p]: n }))} />
      <div data-view="solution"><PublicSolutionView solution={solution} /></div>
    </main>
  );
}

const view = new URLSearchParams(location.search).get("view");
createRoot(document.getElementById("root")!).render(view === "reader" ? <Reader /> : <Editor />);
