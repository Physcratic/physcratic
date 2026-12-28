// Bold and italic from the real Studio editors to the Studio preview and the published readers, for
// tests/inline-emphasis.browser.mjs. No API, no database. "Save" runs the draft through the same strict draft schema the
// save route parses, after a JSON round trip like the request body. "Publish" runs it through the same public projections the
// problem page and the public solution reply use. The worked solution a student opens after an attempt is the real component,
// with its one request answered here from the saved draft. ?view=legacy shows a problem written before bold and italic existed.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { BlocksEditor, ReaderBlocks } from "../components/authoring/editor-fields";
import { RichMathText, type Span } from "../components/authoring/rich-math-text";
import { BOLD_CLOSE, BOLD_OPEN, ITALIC_CLOSE, ITALIC_OPEN } from "../lib/inline-emphasis";
import { ConfirmProvider } from "../components/authoring/confirm-sheet";
import { AuthoredBlocks } from "../components/authored/authored-blocks";
import { PublicSolutionView } from "../components/authored/public-solution-panel";
import { PublicHints } from "../components/authored/public-hints";
import { WorkedSolution } from "../components/authored/worked-solution";
import { authoredDraftSchema, publicAuthoredRevision, type AuthoredDocument } from "../lib/problem-authoring";
import { parsePublicSolution } from "../lib/authored-public-hints";
import { publicSolutionPolicy } from "../lib/authored-solution-policy";
import type { EditorBlock } from "../lib/problem-authoring-editor";

const problemId = "00000000-0000-4000-8000-000000000001";
const revisionId = "00000000-0000-4000-8000-000000000002";
const sectionId = "00000000-0000-4000-8000-000000000003";
const partId = "00000000-0000-4000-8000-000000000004";
const block = (n: number, text = ""): Extract<EditorBlock, { kind: "text" }> => ({ id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`, kind: "text", spans: [{ kind: "text", text }] });

type Saved = ReturnType<typeof authoredDraftSchema.parse>;
declare global {
  interface Window { __saved: Saved | null }
}

function save(statement: EditorBlock[], hints: EditorBlock[], solution: EditorBlock[]): Saved {
  const content: AuthoredDocument = {
    title: "Emphasis Check", topicTags: [], methodTags: [], estimatedDifficulty: null, context: statement,
    sections: [{ id: sectionId, title: "", blocks: [], parts: [{ id: partId, label: "a", blocks: [], answerMode: "manual" }] }],
    provenance: { kind: "original", source: "", rightsDeclaration: "" }, attachments: [],
  };
  const body = JSON.stringify({ problemId, version: 1, content, privateParts: [{ partId, key: { kind: "manual" }, hints, solution }] });
  return authoredDraftSchema.parse(JSON.parse(body));
}

// The worked solution request answered from the saved draft, in the shape the view route replies with. Every other request
// still goes to the test server.
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.endsWith(`/api/authored-problems/${problemId}/solutions/${partId}/view`) || !window.__saved) return realFetch(input, init);
  return new Response(JSON.stringify({
    problemId, revisionId, partId, media: [], solution: window.__saved.privateParts[0].solution,
    reveal: { id: "00000000-0000-4000-8000-000000000005", createdAt: "2026-12-28T00:00:00.000Z", replayed: false, policy: "explicit-solution-v1" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
};

function Published({ saved }: { saved: Saved }) {
  const revision = publicAuthoredRevision(JSON.parse(JSON.stringify({ id: revisionId, problemId, number: 1, schemaVersion: 1, content: saved.content, publishedAt: "2026-12-28T00:00:00.000Z" })));
  const solution = parsePublicSolution(JSON.parse(JSON.stringify({
    problemId, revisionId, policy: publicSolutionPolicy, media: [],
    parts: saved.privateParts.map((p) => ({ partId: p.partId, label: "a", hints: p.hints, solution: p.solution })),
  })));
  const [shown, setShown] = useState<Record<string, number>>({});
  return (
    <>
      <section aria-label="Published statement" data-view="published-statement">
        <AuthoredBlocks blocks={revision.content.context} problemId={problemId} revisionId={revisionId} />
      </section>
      <div data-view="published-hints">
        <PublicHints solution={solution} shown={shown} onShownChange={(p, n) => setShown((s) => ({ ...s, [p]: n }))} />
      </div>
      <div data-view="published-solution"><PublicSolutionView solution={solution} /></div>
      <div data-view="revealed-solution">
        <WorkedSolution problemId={problemId} revisionId={revisionId} partId={partId} partLabel="a" onStale={() => {}} onAuth={() => {}} />
      </div>
    </>
  );
}

// Hints are written in a plain text box, which cannot make words bold. This hint has bold and italic as stored, so the test
// can check the box keeps them while the author types, and that the hint readers show them.
const storedHint = `Plain ${BOLD_OPEN}bold words${BOLD_CLOSE} and ${ITALIC_OPEN}slanted words${ITALIC_CLOSE} then ${BOLD_OPEN}${ITALIC_OPEN}both${ITALIC_CLOSE}${BOLD_CLOSE} here, a*b*c`;
const spansOf = (blocks: EditorBlock[]): Span[] => (blocks[0]?.kind === "text" ? blocks[0].spans : []);

function Studio() {
  const [statement, setStatement] = useState<EditorBlock[]>([block(1)]);
  const [hints, setHints] = useState<EditorBlock[]>([block(2, storedHint)]);
  const [solution, setSolution] = useState<EditorBlock[]>([block(3)]);
  const [saved, setSaved] = useState<Saved | null>(null);
  // A new key draws the editors again from the saved draft, as opening it later would.
  const [opened, setOpened] = useState(0);
  window.__saved = saved;
  return (
    <ConfirmProvider>
      <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4">
        <h1 className="text-2xl font-semibold">Emphasis check</h1>
        <div key={opened} className="flex flex-col gap-8">
          <section data-editor="statement" className="space-y-3">
            <p id="q-label" className="text-base font-semibold">What&apos;s the question?</p>
            <RichMathText id="q" labelId="q-label" spans={spansOf(statement)} onChange={(spans) => setStatement([{ ...block(1), spans }])} placeholder="" />
          </section>
          <section data-editor="hints"><BlocksEditor scope="solution" label="Hints" tone="hint" blocks={hints} onChange={setHints} /></section>
          <section data-editor="solution" className="space-y-3">
            <p id="s-label" className="text-base font-semibold">Worked solution</p>
            <RichMathText id="s" labelId="s-label" spans={spansOf(solution)} onChange={(spans) => setSolution([{ ...block(3), spans }])} placeholder="" />
          </section>
        </div>
        <div className="flex gap-4">
          <button type="button" className="min-h-11 rounded-md border-2 px-4" onClick={() => setSaved(save(statement, hints, solution))}>Save</button>
          <button
            type="button"
            className="min-h-11 rounded-md border-2 px-4"
            onClick={() => {
              if (!saved) return;
              setStatement(saved.content.context);
              setHints(saved.privateParts[0].hints);
              setSolution(saved.privateParts[0].solution);
              setOpened((n) => n + 1);
            }}
          >
            Open saved draft
          </button>
        </div>
        {saved && (
          <>
            <section aria-label="Student preview" data-view="preview" className="space-y-4 rounded-lg border p-4">
              <ReaderBlocks blocks={saved.content.context} />
              <ReaderBlocks blocks={saved.privateParts[0].hints} />
              <ReaderBlocks blocks={saved.privateParts[0].solution} />
            </section>
            <Published saved={saved} />
          </>
        )}
      </main>
    </ConfirmProvider>
  );
}

// Text saved before bold and italic existed. Asterisks, underscores and a $ stay exactly as typed.
const legacyText = "A mass m*g hangs at 2*L*3 from _the_ pivot, **not** moving. Cost $5 and 3 * 4 = 12.";
function Legacy() {
  const saved = save([block(1, legacyText)], [block(2, "Use *torque* here.")], [block(3, "So x = L/6, done __twice__.")]);
  window.__saved = saved;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4">
      <h1 className="text-2xl font-semibold">Older problem</h1>
      <section aria-label="Student preview" data-view="preview" className="space-y-4 rounded-lg border p-4">
        <ReaderBlocks blocks={saved.content.context} />
        <ReaderBlocks blocks={saved.privateParts[0].hints} />
        <ReaderBlocks blocks={saved.privateParts[0].solution} />
      </section>
      <Published saved={saved} />
    </main>
  );
}

const view = new URLSearchParams(location.search).get("view");
createRoot(document.getElementById("root")!).render(view === "legacy" ? <Legacy /> : <Studio />);
