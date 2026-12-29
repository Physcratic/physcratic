"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import katex from "katex";
import { Copy, Sigma } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MathAnswerField } from "@/components/physics/math-answer-field";
import { cleanLatex } from "@/components/physics/answer-palette";
import { primeKeyboard } from "@/components/physics/mathfield-touch";
import { spokenEquation } from "@/lib/equation-spoken";
import { EquationPlacement } from "@/components/authoring/editor-fields";
import { EQUATION_LIMIT, KEEP_WITH_TEXT, canKeepWithText, equationAloneAt, keepsWithText, withKeepMark, withoutKeepMark } from "@/lib/lone-equation";
import { emphasisRuns, encodeEmphasis, withoutEmphasis, type EmphasisRun } from "@/lib/inline-emphasis";
import { copyPlain } from "./clipboard";

/** The same text and maths spans a text block saves. Nothing new is stored. */
export type Span = { kind: "text"; text: string } | { kind: "math"; latex: string };

/** Splits plain text on $...$ into text and maths spans. Used for pasted text. */
export function textToSpans(text: string): Span[] {
  const spans: Span[] = [];
  let last = 0;
  for (const match of text.matchAll(/\$([^$]+)\$/g)) {
    if (match.index > last) spans.push({ kind: "text", text: text.slice(last, match.index) });
    spans.push({ kind: "math", latex: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) spans.push({ kind: "text", text: text.slice(last) });
  return spans;
}

const chipClass =
  "mx-0.5 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md border border-input bg-muted/60 px-2 align-middle hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring data-[open=true]:ring-2 data-[open=true]:ring-ring";

function renderLatex(latex: string): string {
  if (!latex.trim()) return '<span class="text-sm text-muted-foreground">equation</span>';
  try {
    return katex.renderToString(latex, { displayMode: false, throwOnError: false, trust: false, maxExpand: 1000, maxSize: 20, output: "html" });
  } catch {
    return `<code class="text-sm">${latex.replace(/[<>&]/g, "")}</code>`;
  }
}
function makeChip(latex: string, id: string): HTMLElement {
  const chip = document.createElement("span");
  chip.dataset.mathId = id;
  chip.contentEditable = "false";
  chip.tabIndex = 0;
  chip.setAttribute("role", "button");
  chip.className = chipClass;
  fillChip(chip, latex);
  return chip;
}
function fillChip(chip: HTMLElement, latex: string) {
  chip.dataset.latex = latex;
  chip.innerHTML = `<span aria-hidden="true">${renderLatex(latex)}</span>`;
  // The name speaks the equation in reading order, not the order the layout shows. The LaTeX source stays available as the description.
  const bare = withoutKeepMark(latex);
  const spoken = spokenEquation(bare);
  chip.setAttribute("aria-label", bare.trim() && spoken ? `Equation ${spoken}. Press Enter to edit.` : "Empty equation. Press Enter to edit.");
  if (bare.trim()) chip.setAttribute("aria-description", bare);
  else chip.removeAttribute("aria-description");
}

/**
 * Puts the spans into the box. The box always ends with one line break, which the browser needs to show the last line. Bold
 * and italic words go in <b> and <i>, the elements the browser itself uses for Ctrl+B and Ctrl+I.
 */
function renderSpans(box: HTMLElement, spans: readonly Span[]) {
  box.replaceChildren();
  for (const span of spans) {
    if (span.kind === "math") {
      box.append(makeChip(span.latex, crypto.randomUUID()));
      continue;
    }
    for (const run of emphasisRuns(span.text)) {
      run.text.split("\n").forEach((line, i) => {
        if (i > 0) box.append(document.createElement("br"));
        if (!line) return;
        let node: Node = document.createTextNode(line);
        if (run.italic) {
          const em = document.createElement("i");
          em.append(node);
          node = em;
        }
        if (run.bold) {
          const strong = document.createElement("b");
          strong.append(node);
          node = strong;
        }
        box.append(node);
      });
    }
  }
  box.append(document.createElement("br"));
}

/** Whether an element in the box turns bold or italic on or off for the words inside it. Undefined leaves it as it was. */
function elementEmphasis(el: HTMLElement): { bold?: boolean; italic?: boolean } {
  const out: { bold?: boolean; italic?: boolean } = {};
  if (el.tagName === "B" || el.tagName === "STRONG") out.bold = true;
  if (el.tagName === "I" || el.tagName === "EM") out.italic = true;
  const weight = el.style.fontWeight;
  if (weight === "bold" || weight === "bolder" || Number(weight) >= 600) out.bold = true;
  else if (weight === "normal" || weight === "lighter" || (weight && Number(weight) < 600)) out.bold = false;
  const style = el.style.fontStyle;
  if (style === "italic" || style === "oblique") out.italic = true;
  else if (style === "normal") out.italic = false;
  return out;
}

/**
 * Reads the box back into spans. An empty equation is left out, and so is the final line break. `keep` is an equation that is
 * kept even when empty, for finding its line while it is being typed.
 */
export function boxToSpans(box: HTMLElement, keep?: HTMLElement): Span[] {
  const out: Span[] = [];
  let runs: EmphasisRun[] = [];
  let length = 0;
  let bold = false;
  let italic = false;
  const add = (piece: string, plain = false) => {
    if (!piece) return;
    runs.push({ text: piece, bold: !plain && bold, italic: !plain && italic });
    length += piece.length;
  };
  const flush = () => {
    if (length) out.push({ kind: "text", text: encodeEmphasis(runs) });
    runs = [];
    length = 0;
  };
  const walk = (parent: Node) => {
    const children = Array.from(parent.childNodes);
    children.forEach((node, i) => {
      if (node.nodeType === Node.TEXT_NODE) {
        add((node.nodeValue ?? "").replace(/ /g, " ").replace(/​/g, ""));
      } else if (node instanceof HTMLBRElement) {
        if (!(parent === box && i === children.length - 1)) add("\n", true);
      } else if (node instanceof HTMLElement) {
        if (node.dataset.mathId !== undefined) {
          const latex = node.dataset.latex ?? "";
          if (latex.trim() || node === keep) {
            flush();
            out.push({ kind: "math", latex });
          }
        } else {
          if ((node.tagName === "DIV" || node.tagName === "P") && (length || out.length)) add("\n", true);
          const was = { bold, italic };
          const set = elementEmphasis(node);
          bold = set.bold ?? bold;
          italic = set.italic ?? italic;
          walk(node);
          ({ bold, italic } = was);
        }
      }
    });
  };
  walk(box);
  flush();
  return out;
}

/**
 * The text a copy takes from the box: the selection, or the equation that has the focus, with each equation between dollar signs
 * so pasting it anywhere in Studio makes the same equation again. Bold and italic marks are left out. Null when nothing in the box
 * is selected. A selection that starts or ends inside an equation takes the whole equation.
 */
export function copiedText(box: HTMLElement): string | null {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && box.contains(focused) && focused.dataset.mathId !== undefined) {
    const bare = withoutKeepMark(focused.dataset.latex ?? "").trim();
    return bare ? `$${bare}$` : null;
  }
  const range = selectedRange(box);
  if (!range) return null;
  const holder = document.createElement("div");
  holder.append(range.cloneContents());
  return boxToSpans(holder)
    .map((s) => (s.kind === "text" ? withoutEmphasis(s.text) : `$${withoutKeepMark(s.latex).trim()}$`))
    .join("");
}
/** The selection in the box, widened to whole equations, or null when it is empty or somewhere else. */
function selectedRange(box: HTMLElement): Range | null {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0).cloneRange();
  if (!box.contains(range.commonAncestorContainer)) return null;
  const chipOf = (node: Node) => (node instanceof HTMLElement ? node : node.parentElement)?.closest<HTMLElement>("[data-math-id]");
  const startChip = chipOf(range.startContainer);
  const endChip = chipOf(range.endContainer);
  if (startChip && box.contains(startChip)) range.setStartBefore(startChip);
  if (endChip && box.contains(endChip)) range.setEndAfter(endChip);
  return range;
}

/**
 * A text box where equations work like in a word processor. Press $ or Alt+=, or use the Equation button, and an
 * equation drops in at the cursor. It shows as rendered maths inside the text, and clicking it edits it.
 * It reads and writes the existing text and maths spans, so every view shows the same content.
 */
export function RichMathText({
  id,
  labelId,
  spans,
  onChange,
  placeholder,
  disabled,
  invalid,
  describedBy,
  symbols = [],
  onPasteFile,
  minRows = 4,
  buttonTour,
}: {
  id: string;
  labelId: string;
  spans: readonly Span[];
  onChange: (spans: Span[]) => void;
  placeholder: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Symbols to offer in the equation palette. */
  symbols?: readonly string[];
  /** Called with a picture dropped or pasted into the box. */
  onPasteFile?: (file: File) => void;
  minRows?: number;
  /** A data-tour name for the Equation button. */
  buttonTour?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const emitted = useRef<string>("");
  const change = useRef(onChange);
  change.current = onChange;
  // The open equation. `latex` is what the author edits, without the keep mark. `alone` is true when it sits alone on its
  // line, where it can be centred or kept with the text, and `centred` is that choice.
  const [editing, setEditing] = useState<{ chip: string; latex: string; alone: boolean; centred: boolean } | null>(null);
  const editLabel = useId();
  const panel = useRef<HTMLDivElement>(null);
  // The equation $ just made, while it is still empty. Backspace there turns it back into a $.
  const fresh = useRef("");
  const [announce, setAnnounce] = useState("");
  const say = (words: string) => {
    // Cleared first, so the same words are read again.
    setAnnounce("");
    requestAnimationFrame(() => setAnnounce(words));
  };
  // An equation just opened. Its field takes the cursor as soon as it is drawn, before the next key.
  const focusField = useRef(false);
  // Where the cursor was before the equation opened, so closing it puts the cursor back there. A range in the text (it moves with
  // the text around it), or the equation the keyboard was on. Null puts the cursor after the equation.
  const returnTo = useRef<{ range: Range | null; chip: string | null } | null>(null);
  // The cursor when a pointer went down on an equation, before the click moves it.
  const pressedAt = useRef<{ range: Range | null; chip: string | null } | null>(null);
  const isEmpty = spans.length === 0 || spans.every((s) => s.kind === "text" && !s.text);

  // Draw the spans when they change from outside (opening a draft, switching mode, restoring work).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const key = JSON.stringify(spans);
    if (key === emitted.current) return;
    renderSpans(el, spans);
    emitted.current = key;
  }, [spans]);

  const emit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const next = boxToSpans(el);
    emitted.current = JSON.stringify(next);
    change.current(next);
  }, []);

  // The plain box holds the keys while the maths field loads, and the maths field takes over what it holds.
  useLayoutEffect(() => {
    if (!editing || !focusField.current) return;
    focusField.current = false;
    document.getElementById(`${id}-equation`)?.focus();
  }, [editing, id]);

  // When the maths field is ready it replaces the plain box, and takes the cursor a moment later. If the cursor was in the box,
  // a hidden box holds the keys typed in that moment, and they are typed into the field after what was there.
  const editingChip = editing?.chip;
  useEffect(() => {
    const el = panel.current;
    if (!editingChip || !el) return;
    const isBox = (node: EventTarget | null) => node instanceof HTMLInputElement && node.id === `${id}-equation`;
    let held = isBox(document.activeElement);
    let holder: HTMLInputElement | null = null;
    type Field = HTMLElement & { position?: number; lastOffset?: number; executeCommand?: (command: unknown) => boolean };
    const field = () => el.querySelector("math-field") as Field | null;
    const onFocus = (event: FocusEvent) => {
      held = isBox(event.target);
      const now = field();
      if (!holder || !now?.contains(event.target as Node)) return;
      const keys = holder.value;
      holder.remove();
      holder = null;
      // After the field has caught up with the page, so nothing it does next takes these keys out again.
      queueMicrotask(() => {
        if (now.lastOffset !== undefined) now.position = now.lastOffset;
        if (keys) now.executeCommand?.(["typedText", keys, { focus: true, feedback: false, simulateKeystroke: true }]);
      });
    };
    el.addEventListener("focusin", onFocus);
    const observer = new MutationObserver(() => {
      if (!field() || el.querySelector(`input[id="${CSS.escape(`${id}-equation`)}"]`)) return;
      observer.disconnect();
      const where = document.activeElement;
      if (!held || (where && where !== document.body && !el.contains(where))) return;
      holder = document.createElement("input");
      holder.setAttribute("aria-hidden", "true");
      holder.tabIndex = -1;
      holder.autocomplete = "off";
      holder.style.cssText = "position:fixed;left:0;top:50%;width:1px;height:1px;opacity:0;border:0;padding:0;pointer-events:none";
      document.body.appendChild(holder);
      holder.focus({ preventScroll: true });
    });
    observer.observe(el, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("focusin", onFocus);
      holder?.remove();
    };
  }, [editingChip, id]);

  // Remember the cursor, so the Equation button can drop the equation where it was.
  useEffect(() => {
    const onSelection = () => {
      const selection = document.getSelection();
      const el = box.current;
      if (!el || !selection || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer) && range.commonAncestorContainer !== el.parentNode) saved.current = range.cloneRange();
    };
    document.addEventListener("selectionchange", onSelection);
    return () => document.removeEventListener("selectionchange", onSelection);
  }, []);

  // A phone keyboard often sends no key for $, only the text. Read it here, before it goes into the box.
  const dollarKey = useRef<() => void>(() => {});
  dollarKey.current = () => insertEquation(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onBeforeInput = (event: InputEvent) => {
      // Bold and italic are kept. Other formatting, such as Ctrl+U, would show here and then be lost, so the box refuses it.
      if (event.inputType.startsWith("format") && event.inputType !== "formatBold" && event.inputType !== "formatItalic") {
        event.preventDefault();
        return;
      }
      if (event.inputType !== "insertText" || event.data !== "$" || event.isComposing) return;
      // Over a selection the browser types the $ in place of it, so Ctrl+Z gives the text back.
      if (!collapsedInBox()) return;
      event.preventDefault();
      dollarKey.current();
    };
    el.addEventListener("beforeinput", onBeforeInput);
    return () => el.removeEventListener("beforeinput", onBeforeInput);
  }, []);

  /** The cursor is a caret in the box, with nothing selected. */
  function collapsedInBox() {
    const selection = document.getSelection();
    return !!selection && selection.rangeCount > 0 && selection.isCollapsed;
  }

  /** Inserts nodes at the saved cursor, or at the end. Leaves the cursor after them. */
  function insertAtCursor(nodes: Node[]) {
    const el = box.current;
    if (!el) return;
    // The cursor as it is now. The saved one trails behind by a task, so a `$` pressed straight after typing would put the
    // equation before the last letters. The saved one is for when the cursor is not in the box (a button, another field).
    const selection0 = document.getSelection();
    const live = selection0 && selection0.rangeCount > 0 ? selection0.getRangeAt(0) : null;
    let range = live && el.contains(live.commonAncestorContainer) && live.commonAncestorContainer !== el.parentNode ? live.cloneRange() : saved.current;
    if (!range || !el.contains(range.commonAncestorContainer)) {
      range = document.createRange();
      const last = el.lastChild;
      if (last) range.setStartBefore(last);
      else range.selectNodeContents(el);
      range.collapse(true);
    }
    range.deleteContents();
    const fragment = document.createDocumentFragment();
    nodes.forEach((n) => fragment.append(n));
    const tail = nodes.at(-1);
    range.insertNode(fragment);
    if (tail) range.setStartAfter(tail);
    range.collapse(true);
    if (!el.lastChild || !(el.lastChild instanceof HTMLBRElement)) el.append(document.createElement("br"));
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    saved.current = range.cloneRange();
  }

  /** Where the cursor is in the box now: a caret in its text, or an equation that has the focus. Null when it is somewhere else. */
  function cursorInBox(): { range: Range | null; chip: string | null } | null {
    const el = box.current;
    if (!el) return null;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== el && el.contains(focused) && focused.dataset.mathId !== undefined) return { range: null, chip: focused.dataset.mathId };
    if (focused !== el) return null;
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer) || range.commonAncestorContainer === el.parentNode) return null;
    const caret = range.cloneRange();
    caret.collapse(false);
    return { range: caret, chip: null };
  }

  function openChip(chip: HTMLElement, back: { range: Range | null; chip: string | null } | null = null) {
    // Switching from one open equation to another keeps where the cursor was before the first one opened.
    if (!editing) returnTo.current = back;
    // Phones open their keyboard only for focus that happens during the tap, and the maths field loads a moment later.
    primeKeyboard();
    focusField.current = true;
    box.current?.querySelectorAll("[data-open]").forEach((c) => c.removeAttribute("data-open"));
    chip.dataset.open = "true";
    const latex = chip.dataset.latex ?? "";
    const spans = box.current ? boxToSpans(box.current, chip) : [];
    let at = -1;
    if (box.current) {
      // The open equation is the one whose place in the spans matches its place among the equations shown.
      const chips = Array.from(box.current.querySelectorAll<HTMLElement>("[data-math-id]")).filter((c) => c === chip || c.dataset.latex?.trim());
      const nth = chips.indexOf(chip);
      let seen = -1;
      at = spans.findIndex((s) => s.kind === "math" && ++seen === nth);
    }
    setEditing({ chip: chip.dataset.mathId!, latex: withoutKeepMark(latex), alone: at >= 0 && equationAloneAt(spans, at), centred: !keepsWithText(latex) });
  }
  function insertEquation(dollar = false) {
    const el = box.current;
    if (!el || disabled) return;
    // A second quick $ while the new equation is still loading and empty opens no second one.
    const pending = fresh.current ? el.querySelector<HTMLElement>(`[data-math-id="${fresh.current}"]`) : null;
    if (dollar && pending && !pending.dataset.latex?.trim()) return;
    // The cursor is read before openChip readies the phone keyboard, which takes the focus for a moment.
    const chip = makeChip("", crypto.randomUUID());
    insertAtCursor([chip]);
    emit();
    // A new equation goes in at the cursor, so the cursor was there, and it comes back after the equation.
    const after = document.createRange();
    after.setStartAfter(chip);
    after.collapse(true);
    openChip(chip, { range: after, chip: null });
    fresh.current = dollar ? chip.dataset.mathId! : "";
    // Cleared first, so the same words are read again on the next equation.
    setAnnounce("");
    requestAnimationFrame(() => setAnnounce("Equation field"));
  }
  /** Backspace in the empty equation $ just made: the equation goes and a real $ takes its place, with the cursor after it. */
  function dollarBack() {
    const chip = currentChip();
    const el = box.current;
    fresh.current = "";
    returnTo.current = null;
    setEditing(null);
    if (!chip || !el) return;
    const dollar = document.createTextNode("$");
    chip.replaceWith(dollar);
    const range = document.createRange();
    range.setStart(dollar, 1);
    range.collapse(true);
    saved.current = range.cloneRange();
    emit();
    el.focus();
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  function currentChip(): HTMLElement | null {
    return editing ? (box.current?.querySelector(`[data-math-id="${editing.chip}"]`) as HTMLElement | null) : null;
  }
  /** The equation as stored, with the keep mark when the author keeps a lone equation with the text. */
  function stored(latex: string) {
    return editing && !editing.centred ? withKeepMark(latex, true) : latex;
  }
  function editLatex(latex: string) {
    const chip = currentChip();
    if (!chip) return;
    fillChip(chip, stored(latex));
    if (latex.trim()) fresh.current = "";
    chip.dataset.open = "true";
    setEditing((e) => (e ? { ...e, latex } : e));
    emit();
  }
  /** `stepOut` is the right arrow at the end of the equation, which goes on into the text just after it. */
  function closeEditor(remove: boolean, stepOut = false) {
    const chip = currentChip();
    const el = box.current;
    // MathLive reports a key a moment after it is typed. Take what the field holds now, not the last report.
    // While it loads, its plain box holds the keys.
    const plainBox = panel.current?.querySelector<HTMLInputElement>(`input[id="${CSS.escape(`${id}-equation`)}"]`);
    const live = panel.current?.querySelector("math-field") as (HTMLElement & { value?: string }) | null | undefined;
    const now = plainBox ? plainBox.value : live?.value;
    if (chip && now !== undefined) fillChip(chip, stored(cleanLatex(now)));
    setEditing(null);
    fresh.current = "";
    let back = returnTo.current;
    returnTo.current = null;
    if (!chip || !el) return;
    chip.removeAttribute("data-open");
    let range = document.createRange();
    const gone = remove || !chip.dataset.latex?.trim();
    if (gone) {
      range.setStartBefore(chip);
      chip.remove();
    } else range.setStartAfter(chip);
    range.collapse(true);
    // The cursor goes back where it was before the equation opened: the same equation for the keyboard, or the same place in the
    // text. A range in the text moves with the edits around it, so it still marks that place. If that place has gone, the cursor
    // goes where the equation is, as before.
    if (stepOut) back = null;
    const backChip = back?.chip ? el.querySelector<HTMLElement>(`[data-math-id="${CSS.escape(back.chip)}"]`) : null;
    if (backChip && backChip.isConnected) {
      emit();
      backChip.focus();
      return;
    }
    if (back?.range && back.range.startContainer.isConnected && el.contains(back.range.startContainer)) range = back.range.cloneRange();
    saved.current = range.cloneRange();
    emit();
    el.focus();
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  /** "Centre this equation" or "Keep with the text". Applies at once, so the preview and the saved draft follow. */
  function choosePlacement(centred: boolean) {
    const chip = currentChip();
    if (!chip || !editing) return;
    setEditing({ ...editing, centred });
    fillChip(chip, withKeepMark(editing.latex, !centred));
    chip.dataset.open = "true";
    emit();
  }

  function insertText(text: string) {
    const nodes: Node[] = [];
    for (const span of textToSpans(text.replace(/\r\n?/g, "\n"))) {
      if (span.kind === "math") nodes.push(makeChip(span.latex, crypto.randomUUID()));
      else
        span.text.split("\n").forEach((line, i) => {
          if (i > 0) nodes.push(document.createElement("br"));
          if (line) nodes.push(document.createTextNode(line));
        });
    }
    if (nodes.length) {
      insertAtCursor(nodes);
      emit();
    }
  }

  return (
    <div className="space-y-3">
      <p className="sr-only" role="status">{announce}</p>
      <div className="relative grid">
        <div
          ref={box}
          id={id}
          role="textbox"
          aria-multiline="true"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          aria-disabled={disabled || undefined}
          contentEditable={!disabled}
          suppressContentEditableWarning
          spellCheck
          tabIndex={0}
          style={{ minHeight: `${minRows * 1.75 + 1.5}rem` }}
          className="w-full min-w-0 whitespace-pre-wrap break-words [grid-area:1/1] rounded-lg border-2 border-input bg-background px-4 py-3 text-base leading-7 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive"
          onInput={emit}
          onBlur={emit}
          // Start loading the maths field now, so tapping an equation can open it and the keyboard at once.
          onFocus={() => void import("mathlive")}
          onKeyDown={(e) => {
            if ((e.key === "$" && collapsedInBox()) || (e.altKey && e.code === "Equal")) {
              e.preventDefault();
              insertEquation(e.key === "$");
            } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLElement && e.target.dataset.mathId !== undefined)) {
              e.preventDefault();
              const br = document.createElement("br");
              insertAtCursor([br]);
              emit();
            } else if (e.key === "Escape" && editing) {
              e.preventDefault();
              closeEditor(false);
            } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "c" && e.target instanceof HTMLElement && e.target.dataset.mathId !== undefined) {
              // An equation that has the focus has nothing selected, so the browser would copy nothing.
              const text = box.current ? copiedText(box.current) : null;
              if (!text) return;
              e.preventDefault();
              void copyPlain(text).then((ok) => ok && say("Equation copied."));
            } else if ((e.key === "Enter" || e.key === " ") && e.target instanceof HTMLElement && e.target.dataset.mathId !== undefined) {
              e.preventDefault();
              openChip(e.target, { range: null, chip: e.target.dataset.mathId });
            }
          }}
          onPointerDown={(e) => {
            const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-math-id]");
            pressedAt.current = chip ? cursorInBox() : null;
          }}
          onClick={(e) => {
            const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-math-id]");
            const back = pressedAt.current;
            pressedAt.current = null;
            if (chip && !disabled) openChip(chip, back);
          }}
          onCopy={(e) => {
            const text = box.current ? copiedText(box.current) : null;
            if (text === null) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", text);
          }}
          onCut={(e) => {
            const el = box.current;
            const range = el ? selectedRange(el) : null;
            const text = el ? copiedText(el) : null;
            if (!el || !range || text === null || disabled) return;
            e.preventDefault();
            e.clipboardData.setData("text/plain", text);
            range.extractContents();
            if (!(el.lastChild instanceof HTMLBRElement)) el.append(document.createElement("br"));
            emit();
          }}
          onPaste={(e) => {
            const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
            e.preventDefault();
            if (file) onPasteFile?.(file);
            else insertText(e.clipboardData.getData("text/plain"));
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith("image/"));
            if (file) onPasteFile?.(file);
          }}
        />
        {isEmpty && !editing && (
          <>
            {/* The same words, invisible and in the page flow, so a placeholder that wraps on a phone makes the box taller instead of running out of it. */}
            <span aria-hidden="true" className="invisible pointer-events-none whitespace-pre-wrap break-words border-2 border-transparent px-4 py-3 text-base leading-7 [grid-area:1/1]">
              {placeholder}
            </span>
            <span aria-hidden="true" data-placeholder="" className="pointer-events-none absolute inset-x-4 top-3 text-base leading-7 text-muted-foreground">
              {placeholder}
            </span>
          </>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 border-2"
        disabled={disabled}
        aria-keyshortcuts="Alt+="
        data-tour={buttonTour}
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => insertEquation()}
      >
        <Sigma aria-hidden="true" className="mr-2 size-4" />
        Equation
      </Button>
      {editing && (
        <div
          ref={panel}
          role="group"
          aria-labelledby={editLabel}
          className="space-y-3 rounded-lg border-2 border-ring bg-card p-4"
          onKeyDownCapture={(e) => {
            // MathLive keeps the keys it uses, so these are caught on the way in.
            const live = panel.current?.querySelector("math-field") as (HTMLElement & { value?: string; position?: number; lastOffset?: number; mode?: string; selectionIsCollapsed?: boolean }) | null | undefined;
            // While the maths field loads, the keys go to its plain box, and the same rules apply there.
            const box = e.target instanceof HTMLInputElement && e.target.id === `${id}-equation` ? e.target : null;
            const inField = (!!live && e.target instanceof Node && live.contains(e.target)) || !!box;
            const typed = box ? box.value : live?.value;
            const atEnd = box
              ? box.selectionStart === box.value.length && box.selectionEnd === box.value.length
              : !!live && live.mode !== "latex" && !!live.selectionIsCollapsed && live.position === live.lastOffset;
            const plainKey = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              closeEditor(false);
            } else if (inField && e.key === "ArrowRight" && plainKey && atEnd) {
              // The right arrow at the end of the equation goes on into the text after it.
              e.preventDefault();
              e.stopPropagation();
              closeEditor(false, true);
            } else if (inField && e.key === "$" && editing?.chip === fresh.current && !typed?.trim()) {
              // A second quick $ (as in $$) keeps the one new equation.
              e.preventDefault();
              e.stopPropagation();
            } else if (inField && e.key === "Backspace" && plainKey && editing?.chip === fresh.current && !typed?.trim()) {
              e.preventDefault();
              e.stopPropagation();
              dollarBack();
            }
          }}
        >
          <p id={editLabel} className="text-base font-semibold">
            Type your equation
          </p>
          <MathAnswerField
            id={`${id}-equation`}
            labelId={editLabel}
            value={editing.latex}
            onChange={editLatex}
            symbols={symbols}
            maxLength={editing.centred ? EQUATION_LIMIT : EQUATION_LIMIT - KEEP_WITH_TEXT.length}
            autoFocus
            loadWithValue
            undoConversions
            pairBrackets
            checkSymbols={false}
            padMode="full"
            placeholder=""
          />
          {editing.alone ? (
            <EquationPlacement centred={editing.centred} canKeep={canKeepWithText(editing.latex)} onChoose={choosePlacement} />
          ) : (
            // An equation kept with the text stays left aligned on its own line until the author chooses to centre it.
            <p className="text-base text-muted-foreground">
              {editing.centred
                ? "To centre this equation, put it on its own line."
                : "To centre this equation, put it on its own line, then choose Centre this equation."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={() => closeEditor(false)}>
              Done
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              aria-keyshortcuts="Control+C"
              disabled={!editing.latex.trim()}
              onClick={() => void copyPlain(`$${editing.latex.trim()}$`).then((ok) => say(ok ? "Equation copied. Paste it with Ctrl+V in any text box." : "Could not copy the equation."))}
            >
              <Copy aria-hidden="true" className="mr-2 size-4" />
              Copy equation
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => closeEditor(true)}>
              Remove equation
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
