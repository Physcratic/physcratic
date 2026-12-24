// The real Simple editor with its draft kept in memory, for tests/simple-options.browser.mjs. No API, no database.
import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AuthorMediaProvider } from "../components/authoring/media-controls";
import { SimpleEditor } from "../components/authoring/simple-editor";
import { ConfirmProvider } from "../components/authoring/confirm-sheet";
import { addPart, addSubPart, allParts, applyAnswer, ensureSimpleShape, otherIssueMessages, readAnswer, setDifficulty, setQuestion, setRights, setSolution, withLeadInKeys } from "../components/authoring/simple-model";
import { authoredDraftSchema, publishableDraftSchema } from "../lib/problem-authoring";
import { normalizeStatementImages } from "../lib/author-media";
import { draftPayload, newProblem, type EditorDraft } from "../lib/problem-authoring-editor";

const params = new URLSearchParams(location.search);
function start(): EditorDraft {
  const d: EditorDraft = { problemId: "00000000-0000-4000-8000-000000000001", version: 1, state: (params.get("state") as EditorDraft["state"]) ?? "draft", slug: "", ...structuredClone(newProblem()) };
  ensureSimpleShape(d);
  // ?fixture=saved: an older draft with a second section, a method tag and rights in the author's own words.
  if (params.get("fixture") === "saved") {
    const text = (t: string) => ({ id: crypto.randomUUID(), kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });
    d.content.title = "Older problem";
    d.content.sections[0].title = "Setup";
    d.content.sections.push({ id: crypto.randomUUID(), title: "Second", blocks: [text("Shared text")], parts: [{ id: crypto.randomUUID(), label: "b", blocks: [text("Next")], answerMode: "manual" }] });
    // &image=undescribed adds an image with no description to the second section.
    if (params.get("image") === "undescribed") {
      const mediaId = crypto.randomUUID();
      d.content.attachments = [{ id: mediaId, purpose: "statement-image" }];
      d.content.sections[1].blocks.push({ id: crypto.randomUUID(), kind: "image", mediaId, alt: "", caption: "" });
    }
    d.content.methodTags = ["energy-methods"];
    d.content.provenance = { kind: "authorized", source: "Email, 2 November", rightsDeclaration: "The school gave written permission." };
  }
  // &ready=1: everything Simple asks for outside More options is filled in, so only the problem-level issue under test is left.
  if (params.get("ready")) {
    d.content.title = "Older problem";
    setDifficulty(d, "2100");
    for (const { part } of allParts(d)) {
      setQuestion(d, part.id, [{ kind: "text", text: "Find the acceleration." }]);
      applyAnswer(d, part.id, readAnswer("9.8"), "9.8");
      setSolution(d, part.id, [{ kind: "text", text: "Use gravity along the slope." }]);
    }
  }
  // &leadin=1: part a is only a lead-in sentence, and a(i) and a(ii) each have a question, an answer and a worked solution.
  if (params.get("leadin")) {
    const a = allParts(d)[0].part.id;
    d.content.title = "Two Springs";
    setDifficulty(d, "1200");
    setRights(d, true);
    setQuestion(d, a, [{ kind: "text", text: "Two springs hang from a ceiling." }]);
    addSubPart(d, a);
    addSubPart(d, a);
    for (const { part } of allParts(d).slice(1)) {
      setQuestion(d, part.id, [{ kind: "text", text: `Find part ${part.label}.` }]);
      applyAnswer(d, part.id, readAnswer("9.8"), "9.8");
      setSolution(d, part.id, [{ kind: "text", text: "Use Hooke's law." }]);
    }
    // &leadkey=manual: part a as a save sends it back, with the explicit manual key.
    if (params.get("leadkey") === "manual") {
      allParts(d)[0].part.answerMode = "manual";
      d.privateParts = d.privateParts.map((p) => (p.partId === a ? { ...p, key: { kind: "manual" as const } } : p));
    }
    // &solutionpdf=1: a solution PDF uploaded for the whole problem.
    if (params.get("solutionpdf")) d.content.attachments = [...d.content.attachments, { id: crypto.randomUUID(), purpose: "solution-pdf" as const }];
    // &hintimage=1: a hint on part a with an image that has no description.
    if (params.get("hintimage")) d.privateParts = d.privateParts.map((p) => (p.partId === a ? { ...p, hints: [{ id: crypto.randomUUID(), kind: "image" as const, mediaId: crypto.randomUUID(), alt: "", caption: "" }] } : p));
  }
  // &statementpdf=1: a problem written in PDF mode, with a statement PDF.
  if (params.get("statementpdf")) d.content.attachments = [...d.content.attachments, { id: crypto.randomUUID(), purpose: "statement-pdf" as const }];
  // &provenance=nosource: rights in the author's own words and a permission with no source, which only the server notices.
  if (params.get("provenance") === "nosource") d.content.provenance = { kind: "authorized", source: "", rightsDeclaration: "The school gave written permission." };
  // &provenance=own: an original problem saved with rights in the author's own words.
  if (params.get("provenance") === "own") d.content.provenance = { kind: "original", source: "", rightsDeclaration: "Bob wrote this for the club." };
  // &tags=repeat or many: a method tag listed twice, or thirty-one of them. &topics=repeat: a topic listed twice.
  if (params.get("tags") === "repeat") d.content.methodTags = ["energy-methods", "energy-methods"];
  if (params.get("tags") === "many") d.content.methodTags = Array.from({ length: 31 }, (_, i) => `method ${i}`);
  if (params.get("topics") === "repeat") d.content.topicTags = ["mechanics", "mechanics"];
  // &image=single: one section holding an image with no description, the way an Advanced draft can.
  if (params.get("image") === "single") {
    const mediaId = crypto.randomUUID();
    d.content.attachments = [{ id: mediaId, purpose: "statement-image" }];
    d.content.sections[0].blocks = [{ id: crypto.randomUUID(), kind: "image", mediaId, alt: "", caption: "" }];
  }
  // &context=1: a main question, then an equation and a second text block of shared setup.
  if (params.get("context") === "1") {
    const text = (t: string) => ({ id: crypto.randomUUID(), kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });
    d.content.context = [text("Main question"), { id: crypto.randomUUID(), kind: "math" as const, latex: "E=mc^2" }, text("Shared two")];
  }
  // &blocks=1: every block type at the problem level, in a part's question and in a part's worked solution, for the extras groups.
  // &blocks=2: the same, with hints, a section with a title and blocks, and text blocks with no spans, for the open and save check.
  if (params.get("blocks") === "1" || params.get("blocks") === "2") {
    const tx = (t: string) => ({ id: crypto.randomUUID(), kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });
    const mx = (latex: string) => ({ id: crypto.randomUUID(), kind: "math" as const, latex });
    const im = (alt: string, caption: string) => ({ id: crypto.randomUUID(), kind: "image" as const, mediaId: crypto.randomUUID(), alt, caption });
    addPart(d);
    const [a, b] = allParts(d).map((r) => r.part);
    d.content.title = "Every block";
    d.content.context = [tx("Main question"), im("A ramp", "Figure 1"), mx("E=mc^2")];
    a.blocks = [tx("Question a"), im("Diagram a", "Diagram"), mx("x=1"), tx("Extra a"), im("Extra picture a", "")];
    b.blocks = [tx("Question b")];
    d.privateParts = d.privateParts.map((p) => (p.partId === a.id ? { ...p, solution: [tx("Solution a"), mx("s=1"), im("Solution picture", "Solution"), tx("Solution end")] } : p));
    if (params.get("blocks") === "2") {
      d.content.sections[0].title = "Setup";
      d.content.sections[0].blocks = [tx("Section text"), mx("F=ma"), im("Section picture", "Section")];
      d.content.context.push({ id: crypto.randomUUID(), kind: "text" as const, spans: [] });
      b.blocks.push({ id: crypto.randomUUID(), kind: "text" as const, spans: [] });
      d.privateParts = d.privateParts.map((p) => (p.partId === a.id ? { ...p, hints: [tx("Hint a"), mx("h=1"), im("Hint picture", "")] } : p));
    }
    // &order=1: an equation above the question text and a text block after it, for the moves Simple refuses.
    if (params.get("order") === "1") a.blocks = [mx("x=1"), tx("QUESTION"), tx("extra text")];
    // &single=1: one part, for the count in its More options.
    if (params.get("single") === "1") {
      d.content.sections[0].parts = d.content.sections[0].parts.filter((p) => p.id === a.id);
      d.privateParts = d.privateParts.filter((p) => p.partId === a.id);
    }
    normalizeStatementImages(d.content);
  }
  return d;
}
// The parts whose manual key a save in this page's session wrote, as the real editor keeps them.
const written = new Set<string>();
function Harness() {
  const [draft, setDraft] = useState(start);
  // The real editor lists each statement image as an attachment after every edit, so this does too.
  const edit = useCallback((fn: (d: EditorDraft) => void) => setDraft((d) => { const next = structuredClone(d); fn(next); normalizeStatementImages(next.content); return next; }), []);
  useEffect(() => {
    const w = window as unknown as { __draft: EditorDraft; __original?: unknown; __saved: () => unknown; __noopEdit: () => void };
    w.__draft = draft;
    w.__original ??= structuredClone({ content: draft.content, privateParts: draft.privateParts });
    // What a save sends and the server schema accepts, as the editor would read it back.
    w.__saved = () => { const saved = authoredDraftSchema.parse({ problemId: draft.problemId, version: draft.version, ...draftPayload(draft) }); return JSON.parse(JSON.stringify({ content: saved.content, privateParts: saved.privateParts })); };
    w.__noopEdit = () => edit(() => {});
    // A save: the saved copy, with a lead-in's manual key, replaces the draft whole, as the real editor's does.
    (w as unknown as { __save: () => void }).__save = () => setDraft((d) => withLeadInKeys(d, written));
    // A whole draft put in place, as a restore or a loaded server copy does. It is not an edit the author made.
    (w as unknown as { __replace: (next: EditorDraft) => void }).__replace = (next) => setDraft(next);
    // Whether the server would publish the draft as the real editor saves it, with a lead-in's key filled in.
    (w as unknown as { __savedPublishes: () => boolean }).__savedPublishes = () => publishableDraftSchema.safeParse({ problemId: draft.problemId, version: draft.version, ...draftPayload(withLeadInKeys(draft)) }).success;
  }, [draft, edit]);
  // The same list the real editor passes: the server's publish rules that Simple does not word itself.
  const publishable = publishableDraftSchema.safeParse({ problemId: draft.problemId, version: draft.version, ...draftPayload(withLeadInKeys(draft)) });
  const otherIssues = publishable.success ? [] : otherIssueMessages(publishable.error.issues);
  return (
    <ConfirmProvider><AuthorMediaProvider problemId={draft.problemId} disabled={false} pending={() => {}}>
      <main className="mx-auto max-w-3xl p-4">
        <h1 className="sr-only">Simple editor test</h1>
        <SimpleEditor draft={draft} userId="browser-author" edit={edit} locked={false} provisional={params.get("provisional") === "1"} otherIssues={otherIssues} onPublish={() => ((window as unknown as { __published: number }).__published = ((window as unknown as { __published?: number }).__published ?? 0) + 1)} publishing={false} autoLeadIns={written} onUnpublish={() => ((window as unknown as { __unpublished: number }).__unpublished = ((window as unknown as { __unpublished?: number }).__unpublished ?? 0) + 1)} />
      </main>
    </AuthorMediaProvider></ConfirmProvider>
  );
}
createRoot(document.getElementById("root")!).render(<React.StrictMode><Harness /></React.StrictMode>);
