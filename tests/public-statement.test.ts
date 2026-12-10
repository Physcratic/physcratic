import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicStatement } from "../components/authored/public-statement";
import { ArenaDocument } from "../components/physics/arena-document";

(globalThis as { React?: typeof React }).React = React;
const html = (node: React.ReactElement) => renderToStaticMarkup(node);
// The bordered part card every kind of problem shares, from SolutionSection.
const card = /<section id="part-([^"]+)" aria-labelledby="statement-part-heading-\1" class="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-muted\/40 p-4 text-foreground sm:p-6 scroll-mt-6">/g;
const arenaCard = 'class="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4 text-foreground sm:p-6"';
const chip = (letter: string) => `<span aria-hidden="true">${letter}</span><span class="sr-only">Part ${letter}</span>`;
const problemId = "11111111-1111-4111-8111-111111111111";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const text = (value: string) => ({ id: uuid(), kind: "text" as const, spans: [{ kind: "text" as const, text: value }] });
type Mode = "numeric" | "expression" | "manual";
const part = (label: string, answerMode: Mode, words: string) => ({ id: uuid(), label, answerMode, blocks: [text(words)] });
const revision = (sections: { title?: string; parts: ReturnType<typeof part>[] }[]) => ({
  id: uuid(),
  content: { title: "Two Springs", context: [text("Two springs and one mass.")], attachments: [], sections: sections.map((s) => ({ id: uuid(), title: s.title ?? "", blocks: [], parts: s.parts })) },
}) as never;
const render = (rev: never) => html(createElement(PublicStatement, { revision: rev, problemId, onAnswer() {} }));
const cardsOf = (out: string) => [...out.matchAll(card)].map((m) => m[1]);
/** The markup of one part card, from its opening tag to the next card or the end. */
const cardOf = (out: string, id: string) => { const from = out.indexOf(`<section id="part-${id}"`); const next = out.indexOf('<section id="part-', from + 1); return out.slice(from, next < 0 ? undefined : next); };

test("a multi part community problem has one shared part card per part with the letter chip", () => {
  const parts = [part("a", "numeric", "Find the stretch."), part("(b)", "numeric", "Find the period."), part("c", "expression", "Find the energy.")];
  const out = render(revision([{ parts }]));
  assert.deepEqual(cardsOf(out), parts.map((p) => p.id), "one card per part, in order");
  for (const letter of ["a", "b", "c"]) assert.match(out, new RegExp(chip(letter)));
  // The same card and chip as an Arena part.
  const arena = html(createElement(ArenaDocument, { content: "## (a) Speed\n\nUse energy." }));
  assert.ok(arena.includes(arenaCard), "the Arena part uses the same card classes");
  assert.match(arena, new RegExp(chip("a")));
  // The old row look is gone: a "Part a" chip and a left padded row.
  assert.doesNotMatch(out, /bg-idle-tint[^"]*">Part /);
  assert.doesNotMatch(out, /rounded-r-lg|border-t pt-7/);
});

test("each Answer part button sits in its own card's heading row and names that part", () => {
  const parts = [part("a", "numeric", "Find the stretch."), part("b", "numeric", "Find the period.")];
  const seen: string[] = [];
  const out = html(createElement(PublicStatement, { revision: revision([{ parts }]), problemId, onAnswer: (id: string) => seen.push(id) }));
  for (const [i, letter] of ["a", "b"].entries()) {
    const own = cardOf(out, parts[i].id);
    assert.match(own, new RegExp(`<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><h2 id="statement-part-heading-${parts[i].id}"[^>]*><span[^>]*>${chip(letter)}</span></h2><button type="button" class="min-h-11 min-w-11 [^"]*">Answer part ${letter}</button></div>`));
    assert.equal(own.split("<button").length - 1, 1, `part ${letter} has exactly one button`);
  }
  // The click handler gets the part's own id. Read it from the rendered tree.
  const tree = PublicStatement({ revision: revision([{ parts }]), problemId, onAnswer: (id) => seen.push(id) }) as React.ReactElement;
  const buttons: React.ReactElement<{ onClick: () => void; children: string }>[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (el.type === "button") buttons.push(el as never);
    for (const v of Object.values(el.props)) if (v && typeof v === "object") walk(v);
  };
  walk(tree);
  assert.deepEqual(buttons.map((b) => b.props.children), ["Answer part a", "Answer part b"]);
  buttons.forEach((b) => b.props.onClick());
  assert.deepEqual(seen, parts.map((p) => p.id), "each button jumps to its own part");
});

test("a lead-in and its sub-parts keep their order and grouping, and the lead-in has no Answer button", () => {
  const parts = [
    part("a", "manual", "Two springs hang from a ceiling."),
    part("a(i)", "numeric", "Find the ratio of the stretches."),
    part("a(ii)", "numeric", "Find the ratio of the energies."),
    part("b", "numeric", "Find the ratio of the periods."),
    part("b(i)", "numeric", "Find it again for a heavier mass."),
  ];
  const out = render(revision([{ parts }]));
  assert.deepEqual(cardsOf(out), parts.map((p) => p.id), "every part, lead-in included, is a card in order");
  for (const letter of ["a", "a(i)", "a(ii)", "b", "b(i)"]) assert.match(out, new RegExp(chip(letter).replace(/[()]/g, "\\$&")));
  assert.match(cardOf(out, parts[0].id), /Two springs hang from a ceiling\./);
  assert.doesNotMatch(cardOf(out, parts[0].id), /<button/, "the lead-in asks for no answer");
  for (const [i, label] of ["a(i)", "a(ii)", "b", "b(i)"].entries()) {
    assert.ok(cardOf(out, parts[i + 1].id).includes(`>Answer part ${label}</button>`), `part ${label} is answered`);
  }
  // Every card is on one left edge: no indented sub-part.
  assert.doesNotMatch(out, /pl-4 sm:pl-6|ml-\d/);
});

test("titled sections use h3 part headings under the section h2, and a single question has no card", () => {
  const titled = render(revision([{ title: "Springs", parts: [part("a", "numeric", "One."), part("b", "numeric", "Two.")] }]));
  assert.match(titled, /<h2 class="text-xl font-semibold">Springs<\/h2>/);
  assert.equal(titled.match(/<h3 id="statement-part-heading-/g)?.length, 2);
  const single = render(revision([{ parts: [part("a", "numeric", "Find the stretch.")] }]));
  assert.equal(cardsOf(single).length, 0, "one question has no part card");
  assert.match(single, /<h2 id="statement-part-heading-[^"]+" class="sr-only">Question<\/h2><button[^>]*>Answer question<\/button>/);
  assert.doesNotMatch(single, /Part a/);
});

test("without an answer handler, such as for a guest, the cards have no buttons", () => {
  const out = html(createElement(PublicStatement, { revision: revision([{ parts: [part("a", "numeric", "One."), part("b", "numeric", "Two.")] }]), problemId }));
  assert.equal(cardsOf(out).length, 2);
  assert.doesNotMatch(out, /<button/);
});
