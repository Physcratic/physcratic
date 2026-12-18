"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { designSystem as ds } from "@/lib/design-system";
import { spacing } from "@/lib/spacing";
import { typography as type } from "@/lib/typography";

const directions = { start: "Start a problem", library: "Resume work", review: "Review for publication" };
const samples = [
  { title: "Pendulum in a lift", state: "Draft", question: "How does the period of a pendulum change when its support accelerates upwards?" },
  { title: "Two connected carts", state: "Published", question: "Find the acceleration of two carts connected by a light string." },
  { title: "Heat loss from a sphere", state: "Draft", question: "How does the cooling rate depend on the sphere’s radius?" },
];

function Start() {
  const [format, setFormat] = useState(1);
  const [question, setQuestion] = useState("");
  const [preview, setPreview] = useState(false);
  return <section className={ds.layout.section}>
    <h2 className={type.itemTitle}>What are you writing?</h2>
    <div className={ds.layout.inline}>{[1, 3].map(n => <Button key={n} aria-pressed={format === n}
      variant={format === n ? "default" : "outline"} onClick={() => setFormat(n)}>{n === 1 ? "Single question" : "Three-part problem"}</Button>)}</div>
    <label htmlFor="question">{format === 1 ? "Question" : "Shared statement"}</label>
    <Textarea id="question" value={question} onChange={e => { setQuestion(e.target.value); setPreview(false); }} />
    {format === 3 && <p className={type.body}>Parts a, b and c will follow this statement.</p>}
    <div><Button disabled={!question.trim()} onClick={() => setPreview(!preview)} aria-expanded={preview}>Student preview</Button></div>
    {preview && <div className={ds.layout.section}><h3 className={type.sectionTitle}>Student view</h3><p>{question}</p></div>}
  </section>;
}
function Library() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(samples[0].title);
  const rows = samples.filter(row => row.title.toLowerCase().includes(query.trim().toLowerCase()));
  const active = rows.find(row => row.title === selected) ?? rows[0];
  return <div className={ds.layout.asideAndMain}>
    <section className={ds.layout.section}><h2 className={type.itemTitle}>Saved problems</h2>
      <label htmlFor="find">Find a problem</label><Input id="find" type="search" value={query} onChange={e => setQuery(e.target.value)} />
      {rows.map(row => <Button key={row.title} variant="outline" aria-pressed={row === active} onClick={() => setSelected(row.title)}>{row.title}</Button>)}
      {!active && <p role="status">No matching problems.</p>}
    </section>
    {active && <section className={`${ds.layout.section} ${spacing.cardPadding} ${ds.layout.workList}`}><p className={type.meta}>{active.state}</p><h2 className={type.pageTitle}>{active.title}</h2>
      <p>{active.question}</p><p className={type.body}>{active.state === "Draft" ? "Next step: check the answer for part a." : "Students can open the published revision."}</p>
    </section>}
  </div>;
}
function Review() {
  const [source, setSource] = useState("");
  const [rights, setRights] = useState(false);
  const remaining = Number(!source.trim()) + Number(!rights);
  return <div className={ds.layout.asideAndMain}>
    <section className={ds.layout.section}><h2 className={type.itemTitle}>Publication checks</h2>
      <p role="status">{remaining ? `${remaining} outstanding ${remaining === 1 ? "requirement" : "requirements"}` : "Ready for publication review."}</p>
      <label htmlFor="source">Problem source</label><Input id="source" value={source} onChange={e => setSource(e.target.value)} />
      <label className={ds.layout.inline}><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} /> Rights declaration reviewed</label>
    </section>
    <section className={`${ds.layout.section} ${spacing.cardPadding} ${ds.layout.workList}`}><p className={type.meta}>Student view</p><h2 className={type.pageTitle}>{samples[0].title}</h2>
      <p>A pendulum of length L hangs inside a lift accelerating upwards at a constant rate.</p>
      <h3 className={type.sectionTitle}>Part a</h3><p>{samples[0].question}</p><h3 className={type.sectionTitle}>Part b</h3><p>Find the period for small oscillations.</p></section>
  </div>;
}
export function ProblemStudioDrafts({ focus }: { focus?: string }) {
  const current = focus === "library" || focus === "review" ? focus : "start";
  return <main className={ds.layout.page}><header className={ds.layout.section}><h1 className={type.pageTitle}>Problem Studio design drafts</h1>
    <p className={type.body}>Try the three workflows with sample content. Changes last until you leave the draft.</p>
    <nav aria-label="Design drafts" className={ds.layout.inline}>{Object.entries(directions).map(([key, label]) =>
      <Button asChild key={key} variant={current === key ? "default" : "outline"}><Link href={`?focus=${key}`} aria-current={current === key ? "page" : undefined}>{label}</Link></Button>)}</nav>
  </header>{current === "start" ? <Start /> : current === "library" ? <Library /> : <Review />}</main>;
}
