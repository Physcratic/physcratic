// The real Simple editor and the real Studio tour, with the draft kept in memory, for tests/studio-tour.browser.mjs.
// No API, no database. ?pdf=1 opens PDF mode. ?missing=1 adds a step that points at nothing, which the tour must skip.
import React, { useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import { AuthorMediaProvider } from "../components/authoring/media-controls";
import { SimpleEditor } from "../components/authoring/simple-editor";
import { ConfirmProvider } from "../components/authoring/confirm-sheet";
import { ensureSimpleShape } from "../components/authoring/simple-model";
import { GuidedTour } from "../components/tour/guided-tour";
import { tours } from "../components/tour/tours";
import { startTour } from "../components/tour/tour-storage";
import { newProblem, type EditorDraft } from "../lib/problem-authoring-editor";

const params = new URLSearchParams(location.search);
const problemId = "00000000-0000-4000-8000-000000000002";
try { sessionStorage.setItem(`physcratic.studio.files.v1:tour-author:${problemId}`, params.get("pdf") ? "files" : "text"); } catch { /* The view falls back to its default. */ }
if (params.get("missing")) {
  const at = tours.studio.steps.findIndex((s) => s.id === "try") + 1;
  tours.studio.steps.splice(at, 0, { id: "nowhere", targets: ["studio-nowhere"], title: "Nowhere", text: "This points at nothing.", reveal: "answer" });
}
function Harness() {
  const [draft, setDraft] = useState<EditorDraft>(() => {
    const d: EditorDraft = { problemId, version: 1, state: "draft", slug: "", ...structuredClone(newProblem()) };
    ensureSimpleShape(d);
    return d;
  });
  const edit = useCallback((fn: (d: EditorDraft) => void) => setDraft((d) => { const next = structuredClone(d); fn(next); return next; }), []);
  return (
    <ConfirmProvider><AuthorMediaProvider problemId={draft.problemId} disabled={false} pending={() => {}}>
      <main className="mx-auto max-w-5xl p-4">
        <h1 className="sr-only">Studio tour test</h1>
        <SimpleEditor draft={draft} userId="tour-author" edit={edit} locked={false} provisional={false} otherIssues={[]} onPublish={() => {}} publishing={false} />
        <GuidedTour tourId="studio" />
      </main>
    </AuthorMediaProvider></ConfirmProvider>
  );
}
(window as unknown as { __startTour: () => void }).__startTour = () => startTour("studio");
createRoot(document.getElementById("root")!).render(<React.StrictMode><Harness /></React.StrictMode>);
