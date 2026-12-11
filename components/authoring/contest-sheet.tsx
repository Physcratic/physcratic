"use client";

import { useEffect, useState } from "react";
import { ConfirmProvider, useConfirm } from "./confirm-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";

export type ContestSheetDraft = { title: string; duration: string; instructions: string; questions: string[] };
const blank = (): ContestSheetDraft => ({ title: "", duration: "60", instructions: "", questions: [""] });
export function contestSheetText(draft: ContestSheetDraft) {
  return [draft.title.trim(), `Time allowed: ${draft.duration} minutes`, draft.instructions.trim(),
    ...draft.questions.map((question, index) => `Problem ${index + 1}\n${question.trim()}`)]
    .filter(Boolean).join("\n\n") + "\n";
}
function validDraft(value: unknown): value is ContestSheetDraft {
  if (!value || typeof value !== "object") return false;
  const d = value as Partial<ContestSheetDraft>;
  return typeof d.title === "string" && d.title.length <= 120 && typeof d.instructions === "string" &&
    d.instructions.length <= 2000 && typeof d.duration === "string" && d.duration.length <= 8 &&
    Array.isArray(d.questions) && d.questions.length >= 1 && d.questions.length <= 12 &&
    d.questions.every(q => typeof q === "string" && q.length <= 10000);
}
export function ContestSheet({ userId }: { userId: string }) {
  return <ConfirmProvider><SheetForm key={userId} userId={userId} /></ConfirmProvider>;
}
function SheetForm({ userId }: { userId: string }) {
  const confirm = useConfirm();
  const key = `physcratic:contest-sheet:v1:${userId}`;
  const [draft, setDraft] = useState(blank);
  const [ready, setReady] = useState(false);
  const [storage, setStorage] = useState(true);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) { const d: unknown = JSON.parse(raw); if (validDraft(d)) setDraft(d); }
    } catch { setStorage(false); }
    setReady(true);
  }, [key]);
  function edit(next: ContestSheetDraft) {
    setDraft(next); setNotice("");
    try { sessionStorage.setItem(key, JSON.stringify(next)); setStorage(true); } catch { setStorage(false); }
  }
  function moveProblem(index: number, delta: number) {
    const questions = [...draft.questions];
    const to = index + delta;
    if (to < 0 || to >= questions.length) return;
    [questions[index], questions[to]] = [questions[to], questions[index]];
    edit({ ...draft, questions });
    requestAnimationFrame(() => document.getElementById(`sheet-question-${to}`)?.focus());
  }
  if (!ready) return <p role="status">Opening your contest sheet…</p>;
  return <form className={ds.layout.section} aria-labelledby="contest-sheet-title" onSubmit={event => {
    event.preventDefault();
    const empty = !draft.title.trim() ? "sheet-title" : draft.questions.findIndex(q => !q.trim());
    if (empty !== -1) {
      setNotice("Enter a contest title and text for each problem.");
      document.getElementById(typeof empty === "string" ? empty : `sheet-question-${empty}`)?.focus();
      return;
    }
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "print") {
      const paper = window.open("", "_blank");
      if (!paper) { setNotice("Allow the print window or download the text file."); return; }
      paper.opener = null;
      const doc = paper.document;
      doc.documentElement.lang = "en";
      doc.title = draft.title.trim();
      function append(tag: "h1" | "h2" | "p", text: string) {
        const el = doc.createElement(tag);
        text.split(/\r?\n/).forEach((line, i) => { if (i) el.append(doc.createElement("br")); el.append(line); });
        doc.body.append(el);
      }
      append("h1", draft.title.trim());
      append("p", `Time allowed: ${draft.duration} minutes`);
      if (draft.instructions.trim()) append("p", draft.instructions.trim());
      draft.questions.forEach((q, i) => { append("h2", `Problem ${i + 1}`); append("p", q.trim()); });
      paper.focus(); paper.print();
      setNotice("The printable sheet opened in a new window.");
      return;
    }
    const url = URL.createObjectURL(new Blob([contestSheetText(draft)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = (draft.title.trim().replace(/[^\p{L}\p{N}_ -]/gu, "").slice(0, 80) || "contest") + ".txt";
    link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Contest sheet prepared for download.");
  }}>
    <div><h2 className={typography.sectionTitle} id="contest-sheet-title">Contest sheet</h2>
      <p className={typography.body}>Write problems in contest order and download a text file to share or print.</p></div>
    <label className={ds.layout.field} htmlFor="sheet-title">Contest title
      <Input id="sheet-title" required maxLength={120} disabled={!ready} value={draft.title} onChange={e => edit({ ...draft, title: e.target.value })} /></label>
    <label className={ds.layout.field} htmlFor="sheet-duration">Time allowed in minutes
      <Input id="sheet-duration" required type="number" min={1} max={43200} disabled={!ready} value={draft.duration} onChange={e => edit({ ...draft, duration: e.target.value })} /></label>
    <label className={ds.layout.field} htmlFor="sheet-instructions">Instructions (optional)
      <Textarea id="sheet-instructions" maxLength={2000} disabled={!ready} value={draft.instructions} onChange={e => edit({ ...draft, instructions: e.target.value })} /></label>
    {draft.questions.map((q, i) => <div key={i} className={ds.layout.field}>
      <label htmlFor={`sheet-question-${i}`}>Problem {i + 1}</label>
      <Textarea id={`sheet-question-${i}`} required maxLength={10000} disabled={!ready} value={q} onChange={e => edit({ ...draft, questions: draft.questions.map((text, n) => n === i ? e.target.value : text) })} />
      {draft.questions.length > 1 && <div className={ds.layout.inline}>
        <Button type="button" variant="outline" aria-label={`Move problem ${i + 1} up`} disabled={i === 0} onClick={() => moveProblem(i, -1)}>Move up</Button>
        <Button type="button" variant="outline" aria-label={`Move problem ${i + 1} down`} disabled={i === draft.questions.length - 1} onClick={() => moveProblem(i, 1)}>Move down</Button>
        <Button type="button" variant="ghost" aria-label={`Remove problem ${i + 1}`} onClick={async () => {
          if (q.trim() && !await confirm({ title: `Remove problem ${i + 1}?`, message: "Its text will be removed from this sheet.", confirmLabel: "Remove problem", danger: true })) return;
          edit({ ...draft, questions: draft.questions.filter((_, n) => n !== i) });
          requestAnimationFrame(() => document.getElementById(`sheet-question-${Math.min(i, draft.questions.length - 2)}`)?.focus());
        }}>Remove</Button>
      </div>}
    </div>)}
    <div className={ds.layout.inline}>
      <Button type="button" variant="outline" disabled={!ready || draft.questions.length >= 12} onClick={() => {
        edit({ ...draft, questions: [...draft.questions, ""] });
        requestAnimationFrame(() => document.getElementById(`sheet-question-${draft.questions.length}`)?.focus());
      }}>Add problem</Button>
      <Button type="submit" variant="outline" value="print" disabled={!ready}>Print or save as PDF</Button>
      <Button type="submit" disabled={!ready}>Download contest sheet</Button>
    </div>
    <p className={typography.meta}>{storage ? "Edits stay in this browser tab. Download the sheet before closing it." : "This browser cannot keep a tab copy. Download the sheet before leaving."}</p>
    {notice && <p role="status" className={typography.body}>{notice}</p>}
  </form>;
}
