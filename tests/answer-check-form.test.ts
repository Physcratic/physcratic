import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerCheckForm, checkErrorKept, checkErrorTitle, checkIntro, partIsCorrect, shortHelp, type AnswerCheckFormProps, type AnswerPart } from "../components/physics/answer-check-form";
import type { ArchivePartResult } from "../lib/archive-grading-contracts";

(globalThis as { React?: unknown }).React = React;
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const part = (id: string, kind: AnswerPart["kind"], extra: Partial<AnswerPart> = {}): AnswerPart => ({ id, sourcePart: id, label: `Part ${id} label`, kind, unit: "", symbols: [], symbolConditions: [], help: "", ...extra });
const render = (props: Partial<AnswerCheckFormProps>) => renderToStaticMarkup(createElement(AnswerCheckForm, {
  parts: [part("a", "numeric")], answers: {}, onAnswerChange() {}, check() {}, results: null, correctAnswers: {}, correctMessages: {}, busy: false, error: "", ...props,
}));
/** The answer card of one part, from its opening div to the next card. */
const card = (markup: string, id: string) => {
  const cards = markup.split(/(?=<div (?:data-tour="answer-box" )?class="min-w-0 rounded-lg border bg-card)/);
  const found = cards.find((piece) => piece.includes(`-${id}"`) || piece.includes(`Part ${id} label`));
  assert.ok(found, `card ${id}`);
  return found;
};
const result = (partId: string, status: ArchivePartResult["status"], message = `Message for ${partId}.`): ArchivePartResult => ({ partId, status, message });

test("a numeric part is a decimal box and every other gradable kind is the maths field", () => {
  const out = render({ parts: [part("a", "numeric", { unit: "m/s" }), part("b", "expression"), part("c", "special")] });
  assert.match(card(out, "a"), /<input[^>]*inputMode="decimal"[^>]*placeholder="Number"/i);
  assert.match(card(out, "a"), /<span aria-hidden="true"[^>]*>m\/s<\/span>/);
  assert.match(card(out, "a"), /Part a label<span[^>]*> \(m\/s\)<\/span>/);
  for (const id of ["b", "c"]) {
    assert.doesNotMatch(card(out, id), /inputMode="decimal"/i, id);
    assert.match(card(out, id), /Loading math editor/, id);
  }
  assert.match(card(out, "a"), /^<div data-tour="answer-box"/, "the first part carries the tour target");
  assert.equal(out.match(/data-tour="answer-box"/g)!.length, 1);
});

test("a self-review part is a note, never a graded box, and gets a reasoning box only when asked", () => {
  const parts = [part("a", "self-review", { help: "Sketch the forces." })];
  const plain = render({ parts });
  assert.match(text(plain), /Check this one yourself\. Sketch the forces\. Compare your reasoning with the worked solution\. It is not graded\./);
  assert.doesNotMatch(plain, /<textarea|<input/);
  const withBox = render({ parts, reasoningBoxes: true, answers: { a: "My working" } });
  assert.match(withBox, /<textarea[^>]*>My working<\/textarea>/);
  assert.match(text(withBox), /Your reasoning for a/);
  assert.doesNotMatch(withBox, /data-tour="answer-box"/, "the tour target is never a self-review note");
});

test(`numeric help up to ${shortHelp} characters sits under its box and anything else goes into the notes`, () => {
  const short = "x".repeat(shortHelp), long = "y".repeat(shortHelp + 1);
  const out = render({ parts: [part("a", "numeric", { help: short }), part("b", "numeric", { help: long }), part("c", "expression", { help: "Use g." }), part("d", "self-review", { help: "Not a note." }), part("e", "numeric")] });
  assert.match(card(out, "a"), new RegExp(`-help"[^>]*>${short}</p>`));
  const notes = out.slice(out.indexOf("Notes for each part"));
  assert.doesNotMatch(notes, new RegExp(short + "<"), "short numeric help is not repeated in the notes");
  assert.match(notes, new RegExp(`b Part b label\\.</strong> ${long}`));
  assert.match(notes, /c Part c label\.<\/strong> Use g\./);
  assert.doesNotMatch(notes, /Not a note|Part e label/);
  assert.doesNotMatch(card(out, "b"), /-help"/, "long help is not under the box");
  assert.doesNotMatch(render({ parts: [part("a", "numeric", { help: short })] }), /Notes for each part/);
});

test("an inline numeric help replacement retains the description id and leaves other part help unchanged", () => {
  const out = render({
    parts: [part("a", "numeric", { help: "Generic fallback." }), part("b", "numeric", { help: "Use three significant figures." })],
    fieldOptions: (part) => part.id === "a" ? { inlineHelp: true, inlineHelpContent: createElement("span", null, "Typeset example.") } : undefined,
  });
  assert.match(card(out, "a"), /<p[^>]*id="[^"]*-a-help"[^>]*><span>Typeset example\.<\/span><\/p>/);
  assert.match(card(out, "a"), /aria-describedby="[^"]*-a-help /);
  assert.doesNotMatch(out, /Generic fallback\./);
  assert.match(card(out, "b"), /Use three significant figures\./);
});

test("each part shows its own result, and a part checked correct keeps its result while its answer is unchanged", () => {
  const parts = [part("a", "numeric"), part("b", "numeric")];
  const checked = render({ parts, answers: { a: "1", b: "2" }, results: [result("a", "incorrect"), result("b", "correct")] });
  assert.match(text(card(checked, "a")), /Not correct\. Message for a\./);
  assert.match(text(card(checked, "b")), /Correct\. Message for b\./);
  const kept = { correctAnswers: { b: "2" }, correctMessages: { b: "Kept message." } };
  assert.match(text(card(render({ parts, answers: { a: "1", b: "2" }, results: null, ...kept }), "b")), /Correct\. Kept message\./);
  assert.doesNotMatch(card(render({ parts, answers: { a: "1", b: "3" }, results: null, ...kept }), "b"), /Kept message|id="[^"]*-result"/, "an edited answer loses its kept result");
  assert.doesNotMatch(render({ parts, answers: { a: "1", b: "2" } }), /id="[^"]*-result"/, "no result before a check");
  assert.equal(partIsCorrect({ b: "2" }, { b: "2" }, "b"), true);
  assert.equal(partIsCorrect({ b: "2" }, { b: "2 " }, "b"), false);
  assert.equal(partIsCorrect({}, {}, "b"), false);
  assert.equal(partIsCorrect({ b: "" }, { b: "" }, "b"), true, "an empty kept answer still matches an empty box");
});

test("only invalid and incorrect results mark the field invalid", () => {
  for (const status of ["correct", "incorrect", "invalid", "inconclusive", "unanswered"] as const) {
    const out = render({ answers: { a: "1" }, results: [result("a", status)] });
    const invalid = status === "invalid" || status === "incorrect";
    assert.match(out, new RegExp(`data-invalid="${invalid}"`), status);
    assert.match(out, new RegExp(`<input[^>]*aria-invalid="${invalid}"`), status);
  }
});

test("the first empty gradable part is outlined, only when there is more than one to choose from", () => {
  const outlined = (markup: string) => markup.split(/(?=<div (?:data-tour="answer-box" )?class="min-w-0 rounded-lg)/).filter((piece) => /^<div[^>]*class="[^"]*outline-2/.test(piece)).map((piece) => /Part (\w) label/.exec(piece)?.[1]);
  const three = [part("a", "self-review"), part("b", "numeric"), part("c", "numeric")];
  assert.deepEqual(outlined(render({ parts: three, answers: {} })), ["b"], "self-review is skipped");
  assert.deepEqual(outlined(render({ parts: three, answers: { b: "1" } })), ["c"]);
  assert.deepEqual(outlined(render({ parts: three, answers: { b: " " } })), ["b"], "a blank answer still counts as empty");
  assert.deepEqual(outlined(render({ parts: three, answers: { b: "1", c: "2" } })), []);
  assert.deepEqual(outlined(render({ parts: [part("a", "self-review"), part("b", "numeric")], answers: {} })), [], "one gradable part is never outlined");
});

test("the summary wording follows the saved flag, and its buttons follow the outcome", () => {
  const wrong = [result("a", "incorrect")], right = [result("a", "correct")];
  assert.match(text(render({ results: wrong })), /Nothing is saved\./);
  assert.match(text(render({ results: wrong, saved: true })), /Saved to your account\./);
  const retry = text(render({ results: wrong, onSeeHint() {}, nextHref: "/next" }));
  assert.match(retry, /Try again/); assert.match(retry, /See hint/); assert.doesNotMatch(retry, /Next problem/);
  assert.doesNotMatch(text(render({ results: wrong })), /See hint/, "no hint button without a hint");
  const done = render({ answers: { a: "1" }, results: right, onSeeHint() {}, nextHref: "/next" });
  assert.match(done, /<a[^>]*href="\/next"[^>]*>Next problem/); assert.doesNotMatch(text(done), /Try again|See hint/);
  assert.doesNotMatch(text(render({ results: right })), /Next problem/, "no next button without a next problem");
  assert.doesNotMatch(render({ results: null }), /All checkable|Not correct yet|Try again/);
  assert.match(render({ results: wrong }), /<div aria-live="polite" aria-atomic="true" class="min-w-0">[\s\S]*Not correct yet/);
});

test("busy disables every box and the Check button, and Check can also be disabled from outside", () => {
  const parts = [part("a", "numeric"), part("b", "self-review")];
  const busy = render({ parts, busy: true, reasoningBoxes: true });
  assert.match(busy, /<input[^>]*disabled=""/); assert.match(busy, /<textarea[^>]*disabled=""/);
  assert.match(busy, /type="submit"[^>]*disabled=""[^>]*>[\s\S]*Checking…<\/button>/);
  assert.match(busy, /animate-spin/);
  const idle = render({ parts, reasoningBoxes: true });
  assert.doesNotMatch(idle, /disabled=""/); assert.match(idle, /type="submit"[^>]*>Check answer<\/button>/);
  const blocked = render({ parts, checkDisabled: true });
  assert.match(blocked, /type="submit"[^>]*disabled=""[^>]*>Check answer<\/button>/);
  assert.doesNotMatch(blocked, /<input[^>]*disabled=""/, "only the button is blocked from outside");
});

test("a request error says what happened, that the answers are still there, and ends with the given action, between the notices and the buttons", () => {
  const out = render({ error: "The checker took too long. Try again.", errorAction: createElement("button", { type: "button" }, "Fix it"), notices: createElement("p", null, "Notice line"), footer: createElement("button", { type: "button" }, "Footer button") });
  assert.equal(checkErrorTitle, "Could not check your answers");
  assert.equal(checkErrorKept, "Your answers are still in the boxes.");
  assert.match(text(out), /Could not check your answers The checker took too long\. Try again\. Your answers are still in the boxes\. Fix it/);
  assert.match(out, /role="alert"/);
  const order = ["Notice line", "Could not check your answers", "Check answer", "Footer button"].map((words) => out.indexOf(words));
  assert.deepEqual([...order].sort((x, y) => x - y), order, "notices, error, Check, footer");
  assert.ok(order.every((at) => at > 0));
  assert.doesNotMatch(render({ error: "" }), /Could not check your answers/);
});

test("an input error sits under the boxes as an alert with an icon and no title or action", () => {
  const out = render({ parts: [part("a", "numeric"), part("b", "expression")], inputError: "Type an answer first.", errorAction: createElement("button", { type: "button" }, "Fix it") });
  assert.match(out, /<p role="alert"[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>Type an answer first\.<\/p>/);
  assert.doesNotMatch(out, /Could not check your answers|Your answers are still in the boxes|Fix it/);
  // Under the last box, before the Check heading.
  assert.ok(out.indexOf("Type an answer first.") > out.indexOf("Part b label"));
  assert.ok(out.indexOf("Type an answer first.") < out.indexOf('id="step-check"'));
  assert.doesNotMatch(render({ inputError: "" }), /role="alert"/);
});

test("the line under Check names the worked solution only when the page has one to open", () => {
  const withSolution = "Only final answers are checked. Review your reasoning and any self-review parts with the worked solution.";
  assert.equal(checkIntro(true), withSolution);
  assert.equal(checkIntro(false), "Only final answers are checked.");
  // Arena and the archive pass nothing and keep the full line.
  assert.match(text(render({})), new RegExp(withSolution.replace(/\./g, "\\.")));
  const none = text(render({ workedSolution: false }));
  assert.match(none, /Only final answers are checked\./);
  assert.doesNotMatch(none, /worked solution/);
});

test("a caller's box settings replace the limit, add describing ids, mark the box invalid and add content before the result", () => {
  const parts = [part("a", "numeric"), part("b", "expression"), part("c", "self-review")];
  const out = render({
    parts, reasoningBoxes: true, results: [result("a", "correct")],
    fieldOptions: (item, fieldId) => item.id === "a" ? { maxLength: 80, describedBy: `${fieldId}-units-help`, after: createElement("p", { id: "extra-a" }, "Units box") }
      : item.id === "b" ? { maxLength: null, invalid: true } : { maxLength: 4000 },
  });
  assert.match(card(out, "a"), /<input[^>]*maxLength="80"/i);
  assert.match(card(out, "a"), /aria-describedby="[^"]*-a-help [^"]*-a-result [^"]*-a-units-help"/);
  assert.match(card(out, "a"), /<p id="extra-a">Units box<\/p>/);
  assert.ok(card(out, "a").indexOf('id="extra-a"') < card(out, "a").search(/<p id="[^"]*-a-result"/), "the extra content sits before the result line");
  assert.ok(card(out, "a").search(/<p id="[^"]*-a-result"/) > 0);
  assert.match(card(out, "b"), /data-invalid="true"/, "a draft error marks the box invalid without a result");
  assert.match(card(out, "c"), /<textarea[^>]*maxLength="4000"/i);
  const unlimited = render({ parts: [part("a", "numeric")], fieldOptions: () => ({ maxLength: null }) });
  assert.doesNotMatch(unlimited, /maxLength=/i, "null means no limit");
  // Without settings every box keeps the archive limit.
  assert.match(render({ parts: [part("a", "numeric")] }), /maxLength="1024"/i);
});

test("a locked form can name its Check button, and busy still wins", () => {
  const named = render({ locked: "Attempt already saved", checkDisabled: true });
  assert.match(named, /<input[^>]*disabled=""/i);
  assert.match(text(named), /Attempt already saved/);
  assert.doesNotMatch(text(named), /Check answer/);
  assert.match(text(render({ locked: "Attempt already saved", busy: true })), /Checking/);
});

test("Try again can be disabled by the caller and stays enabled by default", () => {
  const results = [result("a", "incorrect")];
  const tryAgain = (out: string) => out.match(/<button[^>]*>(?:(?!<\/button>).)*Try again<\/button>/)?.[0] ?? "";
  assert.match(tryAgain(render({ results, tryAgainDisabled: true })), /disabled=""/);
  assert.doesNotMatch(tryAgain(render({ results })), /disabled=""/);
  assert.ok(tryAgain(render({ results })));
});

test("the Check heading takes focus only when asked", () => {
  assert.match(render({ focusableCheckHeading: true }), /<h3 id="step-check" tabindex="-1" class="[^"]*focus:outline-none/i);
  assert.doesNotMatch(render({}), /<h3 id="step-check" tabindex/i);
});

test("every id a number box is described by exists, short help, long help and a caller's inline help", () => {
  const long = "A numeric help line that is clearly longer than sixty characters in all.";
  const ids = (out: string) => [...out.matchAll(/<input[^>]*aria-describedby="([^"]+)"/gi)].flatMap((m) => m[1].split(" ")).filter((id) => !id.endsWith("-result"));
  for (const help of ["", "Short help.", long]) {
    const out = render({ parts: [part("a", "numeric", { help })] });
    for (const id of ids(out)) assert.ok(out.includes(`id="${id}"`), `${JSON.stringify(help)} ${id}`);
  }
  const notes = render({ parts: [part("a", "numeric", { help: long })] });
  assert.match(notes, /<li id="[^"]*-a-help">/, "long number help in the notes is the described element");
  const inline = render({ parts: [part("a", "numeric", { help: long }), part("b", "expression", { help: long })], fieldOptions: () => ({ inlineHelp: true }) });
  assert.doesNotMatch(inline, /Notes for each part/, "inline help leaves nothing for the notes");
  assert.match(card(inline, "a"), new RegExp(`<p[^>]*id="[^"]*-a-help"[^>]*>${long}</p>`));
  assert.match(card(inline, "b"), new RegExp(`<p[^>]*id="[^"]*-b-help"[^>]*>${long}</p>`));
  assert.match(card(inline, "b"), /Loading math editor/);
});

test("a caller's note replaces the self-review words", () => {
  const out = render({ parts: [part("c", "self-review", { help: "Ignored." })], fieldOptions: () => ({ note: "Saved, not checked." }) });
  assert.match(text(out), /Saved, not checked\./);
  assert.doesNotMatch(text(out), /It is not graded|Ignored/);
});

test("locked boxes take no edits while Check keeps its label, and busy still says Checking", () => {
  const parts = [part("a", "numeric"), part("c", "self-review")];
  const locked = render({ parts, reasoningBoxes: true, locked: true, checkDisabled: true });
  assert.match(locked, /<input[^>]*disabled=""/i);
  assert.match(locked, /<textarea[^>]*disabled=""/i);
  assert.match(locked, /data-disabled="true"/);
  assert.match(text(locked), /Check answer/);
  assert.doesNotMatch(text(locked), /Checking/);
  const open = render({ parts, reasoningBoxes: true });
  assert.doesNotMatch(open, /disabled=""/i);
});

test("the Check button is the one tour target for the check step, in every state", () => {
  // The Studio and welcome tours point at data-tour="check-button". It must sit on the submit button and nowhere else.
  const results = [result("a", "incorrect")];
  for (const props of [{}, { busy: true }, { checkDisabled: true }, { results, onSeeHint() {} }] as Partial<AnswerCheckFormProps>[]) {
    const out = render({ ...props, results: props.results ?? null });
    assert.equal(out.match(/data-tour="check-button"/g)?.length, 1, JSON.stringify(Object.keys(props)));
    assert.match(out, /<button[^>]*type="submit"[^>]*data-tour="check-button"|<button[^>]*data-tour="check-button"[^>]*type="submit"/);
  }
});

test("a unit written in LaTeX shows its symbol beside the box and in the label", () => {
  // arena-the-loading-voltmeter part b writes its unit as k\Omega. It used to show as that raw text.
  const out = render({ parts: [part("a", "numeric", { unit: String.raw`k\Omega` }), part("b", "expression", { unit: String.raw`\mu m` })] });
  assert.match(card(out, "a"), /<span aria-hidden="true"[^>]*>kΩ<\/span>/);
  assert.match(card(out, "a"), /Part a label<span[^>]*> \(kΩ\)<\/span>/);
  assert.match(card(out, "b"), /Part b label<span[^>]*> \(μm\)<\/span>/);
  assert.doesNotMatch(out, /\\Omega|\\mu/);
});

test("a part's hints sit in its own card, between its label and its box, before Check", () => {
  const out = render({ parts: [part("a", "numeric"), part("b", "expression")], fieldOptions: (p) => ({ before: createElement("p", null, `HINTS ${p.id}`) }) });
  for (const id of ["a", "b"]) {
    const piece = card(out, id);
    const label = piece.indexOf(`Part ${id} label`), hints = piece.indexOf(`HINTS ${id}`), box = id === "a" ? piece.indexOf("<input") : piece.indexOf("Loading math editor");
    assert.ok(label >= 0 && label < hints && hints < box, `part ${id}: label, then hints, then box`);
  }
  assert.ok(out.indexOf("HINTS b") < out.indexOf('id="step-check"'), "hints come before the Check heading");
  assert.doesNotMatch(render({}), /HINTS/);
});

test("Check is numbered only with a steps strip, and a check that is not saved says so once", () => {
  assert.match(render({}), /Step 3: /);
  assert.doesNotMatch(render({ stepNumbers: false }), /Step 3: /);
  assert.equal(text(render({ results: [result("a", "incorrect")] })).match(/not saved|nothing is saved|without saving/gi)?.length, 1);
});
