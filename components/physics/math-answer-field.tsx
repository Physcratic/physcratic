"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { MathfieldElement } from "mathlive";
import { Input } from "@/components/ui/input";
import { AnswerReadError, SymbolTable, bareLogMessage, normaliseName, readExpression } from "@/lib/answer-reader";
import { cleanLatex, paletteItems, plainInsertion, type PaletteItem } from "./answer-palette";
import { composedWord, deleteKeyFor, enableTouchKeyboard, focusSink, isTouchDevice, releasePrimedKeyboard } from "./mathfield-touch";
import { MathPad, useKeyboardDock, type PadMode } from "./math-pad";
import { shortcutsFor } from "./math-typing";
import { ConversionUndo, convertPlainNames, keptAtCaret, type ConvertibleField, type KeptRun } from "./mathfield-convert";
import { LatexAnswerPreview } from "./latex-answer-preview";
import { applyMathfieldTheme } from "./mathfield-theme";
import { backspaceBracket, leftBracket, typeBracket, type TextEdit } from "@/lib/bracket-pairs";

/** The pair an opening bracket key puts in the maths field, as LaTeX. */
const MATHLIVE_FENCES: Readonly<Record<string, readonly [string, string]>> = { "(": ["(", ")"], "[": ["\\lbrack", "\\rbrack"], "{": ["\\lbrace", "\\rbrace"] };

const EMPTY_PAIR = /^\\left(?:\(|\\lbrack|\\lbrace)\\right(?:\)|\\rbrack|\\rbrace)$/;

/**
 * The caret's place inside an empty bracket pair the caret is in or right after, or -1. MathLive reads a range by the groups it
 * touches: inside an empty pair nothing is before the caret in its group and the pair is just after it, and right after a pair the
 * pair is just before it.
 */
function emptyPairAt(field: MathfieldElement): number {
  const at = field.position;
  const read = (from: number, to: number) => (from < 0 || to > field.lastOffset ? "" : field.getValue(from, to, "latex"));
  if (read(at - 1, at) === "" && EMPTY_PAIR.test(read(at, at + 1))) return at;
  if (EMPTY_PAIR.test(read(at - 1, at))) return at - 1;
  return -1;
}

/** How long a name that a longer one starts with (sin, as sinh may follow) waits before it turns into the command. */
const NAME_SETTLE_MS = 600;

/**
 * One expression answer. MathLive is loaded only when the field mounts, never with the page. Until it is ready, or if it
 * fails to load, a plain text box takes the same answer: LaTeX or plain typing, both read by the same reader.
 * The palette under the field inserts at the cursor in either.
 */
export function MathAnswerField({
  id,
  labelId,
  value,
  onChange,
  symbols,
  extraItems,
  disabled,
  invalid,
  describedBy,
  placeholder = "Type your answer, such as \\frac{h}{mc}",
  maxLength = 1024,
  autoFocus,
  emptyHint,
  loadWithValue,
  upgradeOnBlur = false,
  loadTimeoutMs,
  checkSymbols = true,
  padMode = "answer",
  undoConversions = false,
  pairBrackets = false,
  loadNearView = false,
}: {
  id: string;
  /** The id of the visible label. */
  labelId: string;
  value: string;
  onChange: (latex: string) => void;
  /** The problem's own symbols, in the order the problem lists them. */
  symbols: readonly string[];
  /** Extra palette buttons for this field only. */
  extraItems?: PaletteItem[];
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
  /** Null keeps an unfinished draft intact. Submission validation belongs to the caller. */
  maxLength?: number | null;
  /** Move the cursor into the field as soon as it is ready. */
  autoFocus?: boolean;
  /** A short example shown inside the empty maths field. */
  emptyHint?: string;
  /** Open as a maths field even when it starts with a value (editing something already written). */
  loadWithValue?: boolean;
  /** Load restored work too, but wait until focus and composition leave the fallback before replacing it. */
  upgradeOnBlur?: boolean;
  /** Opt in to a bounded loading state before exposing the editable fallback. */
  loadTimeoutMs?: number;
  /** Name a symbol the problem does not use. Off for free-form equations, where any symbol is fine. */
  checkSymbols?: boolean;
  /** "answer" hides the buttons the checker cannot read. "full" shows them all (Studio text and solution fields). */
  padMode?: PadMode;
  /** Backspace straight after a name or symbol turned into maths turns it back into the letters typed (Studio equations). */
  undoConversions?: boolean;
  /** An opening bracket puts its closing one in at once, with the cursor between them (Studio equations). */
  pairBrackets?: boolean;
  /** Wait to load MathLive until the field is near the screen (200 px) or takes focus. A page of many parts then
   *  builds only the editors someone can reach, and none at all while the answers are off screen. */
  loadNearView?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  const plain = useRef<HTMLInputElement>(null);
  const change = useRef(onChange);
  /** The last value this field reported, so only a change from outside is written back into MathLive. */
  const reported = useRef("");
  const [ready, setReady] = useState(false);
  const [loadingEditor, setLoadingEditor] = useState(upgradeOnBlur);
  const wrapper = useRef<HTMLDivElement>(null);
  // The full palette opens under the field being typed in. The other fields keep only the problem's own symbols.
  const [active, setActive] = useState(false);
  const hintId = useId();
  change.current = onChange;
  const latest = useRef(value);
  latest.current = value;
  const focusOnReady = useRef(!!autoFocus);
  const declared = useRef(symbols);
  declared.current = symbols;
  const symbolKey = symbols.join("|");
  /** MathLive's own shortcuts, before the problem's symbols took any out. */
  const baseShortcuts = useRef<Record<string, never> | null>(null);

  // Authored drafts can upgrade after blur. Other callers keep their original empty-field-only policy.
  useEffect(() => {
    setLoadingEditor(upgradeOnBlur);
    let cancelled = false;
    let composing = false;
    let frame = 0;
    let Element: typeof MathfieldElement | undefined;
    let mounted: MathfieldElement | undefined;
    let settleTimer = 0;
    let untheme = () => {};
    const inputArea = wrapper.current;
    const start = upgradeOnBlur || loadWithValue || value.trim() === "";
    if (!start || !host.current) return;
    // A pending import can stall without rejecting. The caller chooses a fallback deadline.
    // It starts with the load, so a field waiting to come near the screen is not counted as stalled.
    let fallbackTimer: number | undefined;
    const mount = () => {
      try {
        if (cancelled || !Element || !host.current || mounted) return;
        if (upgradeOnBlur) {
          // Never replace an active editor, including a palette click or an IME commit.
          if (composing || inputArea?.contains(document.activeElement)) return;
        } else if (!loadWithValue && (latest.current.trim() !== "" || document.activeElement === plain.current)) return;
        Element.fontsDirectory = null;
        Element.soundsDirectory = null;
        const element = new Element();
        if (upgradeOnBlur || loadWithValue) element.value = plain.current?.value ?? latest.current;
        element.id = id;
        element.setAttribute("aria-labelledby", labelId);
        element.mathVirtualKeyboardPolicy = "manual";
        // Like Desmos: after ^ or _ everything typed stays in the exponent or subscript until the right arrow, a click or Tab.
        // MathLive's smart superscript would leave after one digit, so x^23 became x^{2}3.
        element.smartSuperscript = false;
        element.className =
          "block w-full min-h-11 rounded-md border border-input bg-background px-3 py-1 text-lg text-foreground shadow-none focus-within:outline-none focus-within:ring-2 focus-within:ring-ring aria-[invalid=true]:border-destructive [&::part(virtual-keyboard-toggle)]:hidden [&::part(menu-toggle)]:hidden";
        element.addEventListener("input", () => {
          reported.current = cleanLatex(element.value);
          change.current(reported.current);
        });
        // Whatever the keyboard sent, look at the field afterwards. Plain letters that spell sin, theta and the like become the
        // command, so this does not depend on key presses. A name that a longer one starts with (sin, sinh) waits a moment.
        let converting = false;
        let composingNow = false;
        // Backspace after a conversion. MathLive 0.111 has the rule for its own shortcuts but never applies it, because a shortcut
        // ends with a plain undo step. Its undo stack still holds the letters as typed one step back, so its own undo takes a
        // shortcut back, and a conversion made here is taken back here. The letters put back are kept, so they stay letters.
        const undo = new ConversionUndo();
        let kept: KeptRun | null = null;
        let lastKey = "";
        const convertible = element as unknown as ConvertibleField;
        const convert = (settled: boolean) => {
          if (converting || composingNow || element.mode === "latex" || element.disabled) return;
          try {
            if (!/[A-Za-z]{2}/.test(element.getValue("latex"))) return;
          } catch {
            return;
          }
          converting = true;
          try {
            const before = element.value;
            const caret = element.position;
            const result = convertPlainNames(convertible, declared.current, settled, kept);
            kept = result.keep;
            if (result.changed) {
              reported.current = cleanLatex(element.value);
              change.current(reported.current);
              if (undoConversions) undo.converted(before, caret, element.value, element.position);
            }
            clearTimeout(settleTimer);
            if (result.pending) settleTimer = window.setTimeout(() => convert(true), NAME_SETTLE_MS);
          } catch {
            // A field that will not convert keeps what was typed.
          } finally {
            converting = false;
          }
        };
        element.addEventListener("input", () => convert(false));
        element.addEventListener("selection-change", () => {
          undo.moved(element.position);
          convert(false);
        });
        if (undoConversions) {
          // MathLive saves an undo step as it edits, during the key press, and its input events can come later. A key that did not
          // end up as itself before the caret was a shortcut (u after m is \\mu, > after - is \\to).
          element.addEventListener("undo-state-change", (event) => {
            if (!lastKey || (event as CustomEvent<{ type?: string }>).detail?.type !== "snapshot" || element.mode === "latex") return;
            const pos = element.position;
            if (pos > 0 && element.getValue(pos - 1, pos, "latex") !== lastKey) {
              lastKey = "";
              undo.converted(null, 0, element.value, pos);
            }
          });
          element.addEventListener(
            "keydown",
            (event) => {
              // An Android key press with no key yet (keyCode 229). The key pressed for its edit comes next and counts.
              if (event.keyCode === 229 || event.key === "Unidentified") return;
              if (event.key !== "Backspace" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || element.mode === "latex") {
                undo.settle();
                // Brackets, powers, fractions and spaces make structure, not a conversion.
                lastKey = event.key.length === 1 && !/[\s()[\]{}^_/\\]/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey ? event.key : "";
                return;
              }
              const back = undo.backspace(element.value, element.position);
              if (!back) return;
              event.preventDefault();
              event.stopImmediatePropagation();
              converting = true;
              try {
                if (back.value === null) element.executeCommand("undo");
                else {
                  element.value = back.value;
                  element.position = back.caret;
                }
                kept = keptAtCaret(convertible);
              } finally {
                converting = false;
              }
              reported.current = cleanLatex(element.value);
              change.current(reported.current);
            },
            true,
          );
        }
        element.addEventListener("focusout", () => convert(true));
        element.addEventListener("compositionstart", () => { composingNow = true; }, true);
        element.addEventListener("compositionend", () => { composingNow = false; clearTimeout(settleTimer); settleTimer = window.setTimeout(() => convert(false), 60); }, true);
        element.addEventListener(
          "keydown",
          (event) => {
            if (event.key !== "Enter" || event.isComposing) return;
            // While a LaTeX command is being typed, Enter finishes it (\\theta becomes the letter). It does not send the form.
            if (element.mode === "latex") return;
            event.preventDefault();
            event.stopPropagation();
            element.closest("form")?.requestSubmit();
          },
          true,
        );
        if (pairBrackets) {
          // MathLive closes a bracket typed at the end of a group, but one typed in front of something takes in everything up to
          // the end of the group. Here every opening bracket is a pair at the caret, with the caret between them. MathLive steps
          // over the closing bracket when it is typed, and Backspace between an empty pair takes both out. Over a selection, and
          // in a LaTeX command (\left( and the like, finished with Space, Tab or Enter), MathLive's own rules apply.
          element.addEventListener(
            "keydown",
            (event) => {
              if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
              if (element.mode !== "math" || !element.selectionIsCollapsed || element.disabled) return;
              if (event.key === "Backspace" && !event.shiftKey) {
                // MathLive takes out both brackets only for a pair it made itself. This takes out a pair put in here too, from
                // inside it or right after it.
                const inside = emptyPairAt(element);
                if (inside < 0) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                element.selection = { ranges: [[inside - 1, inside + 1]], direction: "forward" };
                element.executeCommand("deleteBackward");
                reported.current = cleanLatex(element.value);
                change.current(reported.current);
                return;
              }
              const fence = MATHLIVE_FENCES[event.key];
              if (!fence) return;
              event.preventDefault();
              event.stopImmediatePropagation();
              element.insert(`\\left${fence[0]}\\right${fence[1]}`, { focus: true, feedback: false, format: "latex", mode: "math", selectionMode: "after" });
              // The empty pair is one place wide, and the caret goes inside it.
              element.position = element.position - 1;
              reported.current = cleanLatex(element.value);
              change.current(reported.current);
            },
            true,
          );
        }
        // MathLive moves the caret out of the group it is in when Space is pressed, which is how it leaves a power or an index.
        // Inside brackets that left the rest of the typing outside them, so "(n-1 n)" became (n-1)n) with a stray bracket.
        // Space still leaves a power or an index, but it no longer leaves a bracket.
        element.addEventListener(
          "keydown",
          (event) => {
            if (event.key !== " " || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
            if (element.mode !== "math" || !element.selectionIsCollapsed) return;
            const at = element.position;
            const depth = element.getElementInfo(at)?.depth ?? 0;
            // MathLive handles the key after this listener, so look once it has moved the caret.
            window.setTimeout(() => {
              if (element.position !== at && leftBracket(element, depth)) element.position = at;
            }, 0);
          },
          true,
        );
        host.current.appendChild(element);
        mounted = element;
        field.current = element;
        untheme = applyMathfieldTheme(element);
        // Names turn into maths as you type, and a declared symbol is left alone.
        baseShortcuts.current = element.inlineShortcuts as Record<string, never>;
        element.inlineShortcuts = shortcutsFor(baseShortcuts.current, declared.current) as typeof element.inlineShortcuts;
        // MathLive focuses its sink from a timer, 60 ms after a click. Do it during the click, so the first key is not lost and
        // a phone opens its keyboard. pointerdown is for a mouse and a pen, click is the touch gesture iOS accepts.
        for (const type of ["pointerdown", "click"]) element.addEventListener(type, () => void focusSink(element), true);
        // A phone keyboard can send text without key presses: one character, a whole word (autocomplete, dictation) or a
        // composition that ends in a word. That skips the shortcuts and turns \\ into a backslash sign. A hardware key press
        // comes first, and MathLive reads it. Text with no key press gets one made for it per character: MathLive reads that,
        // and if it does not use it (no shortcut), the character goes in as usual.
        let hardwareKey: string | null = null;
        // The keyboard's last key press, to tell whether MathLive already used it when the edit for it follows.
        let pressed: KeyboardEvent | null = null;
        let own = false;
        const typeText = (sink: EventTarget, text: string) => {
          for (const ch of Array.from(text)) {
            own = true;
            const press = new KeyboardEvent("keydown", { key: ch, bubbles: true, cancelable: true, composed: true });
            sink.dispatchEvent(press);
            own = false;
            // The same text event a keyboard sends. executeCommand would clear MathLive's shortcut buffer between letters.
            if (!press.defaultPrevented) sink.dispatchEvent(new InputEvent("input", { data: ch, inputType: "insertText", bubbles: true, cancelable: true }));
          }
        };
        element.addEventListener(
          "keydown",
          (event) => {
            if (!own && event.isTrusted) {
              pressed = event;
              hardwareKey = event.key.length === 1 && !event.isComposing && event.keyCode !== 229 && !event.ctrlKey && !event.metaKey && !event.altKey ? event.key : null;
            }
            // In a LaTeX command Tab finishes it, like Space and Enter.
            if (event.key === "Tab" && !event.shiftKey && element.mode === "latex") {
              event.preventDefault();
              event.stopPropagation();
              element.executeCommand("complete");
            }
          },
          true,
        );
        element.addEventListener("keyup", event => { if (event.key === hardwareKey) hardwareKey = null; pressed = null; }, true);
        element.addEventListener("focusout", () => { hardwareKey = null; pressed = null; });
        element.addEventListener("compositionstart", () => { hardwareKey = null; }, true);
        element.addEventListener(
          "beforeinput",
          (event) => {
            const input = event as InputEvent;
            // MathLive sends its own beforeinput events from the host as it edits. Only the keyboard's (trusted) ones count.
            if (!input.isTrusted) return;
            const matchingHardwareKey = !input.isComposing && input.inputType === "insertText" && input.data === hardwareKey;
            hardwareKey = null;
            const key = pressed;
            pressed = null;
            // A delete with no Backspace MathLive could read (Android sends "Unidentified", keyCode 229). The sink is empty, so
            // the edit itself deletes nothing: press the key for it. A key MathLive used already is not pressed again.
            const deleteKey = input.isComposing ? null : deleteKeyFor(input.inputType);
            if (deleteKey) {
              const sink = input.composedPath()[0];
              if (!(sink instanceof EventTarget) || sink === element) return;
              input.preventDefault();
              if (key?.defaultPrevented) return;
              own = true;
              sink.dispatchEvent(new KeyboardEvent("keydown", { key: deleteKey, code: deleteKey, bubbles: true, cancelable: true, composed: true }));
              own = false;
              return;
            }
            if (input.isComposing || !input.data || (input.inputType !== "insertText" && input.inputType !== "insertReplacementText")) return;
            const sink = input.composedPath()[0];
            if (!(sink instanceof EventTarget) || sink === element) return;
            const chars = Array.from(input.data);
            if (chars.length === 1 && input.inputType === "insertText") {
              // Pair events, not elapsed time. A busy main thread can delay beforeinput
              // past any deadline even though MathLive already handled this physical key.
              if (matchingHardwareKey) return;
              own = true;
              const press = new KeyboardEvent("keydown", { key: input.data, bubbles: true, cancelable: true, composed: true });
              sink.dispatchEvent(press);
              own = false;
              // MathLive used the key (a shortcut, a LaTeX command, a space that finishes one): the character must not go in again.
              if (press.defaultPrevented) {
                input.preventDefault();
                input.stopImmediatePropagation();
              }
              return;
            }
            // A whole word, or an autocomplete replacement. Never typed by key, so it goes in one character at a time.
            input.preventDefault();
            input.stopImmediatePropagation();
            typeText(sink, input.data);
          },
          true,
        );
        // A composition (Android keyboards, and IMEs) ends with the word. MathLive types it in and then adds it again, so put
        // the field back as it was when the composition began, and type the word the same way as the cases above. A composition
        // the keyboard emptied (Del on every letter) or cancelled ends with no word: the field goes back and nothing is typed.
        let before: { value: string; selection: typeof element.selection; mode: typeof element.mode } | null = null;
        let lastUpdate = "";
        element.addEventListener("compositionstart", () => { before = { value: element.value, selection: element.selection, mode: element.mode }; lastUpdate = ""; }, true);
        element.addEventListener("compositionupdate", (event) => { lastUpdate = (event as CompositionEvent).data ?? ""; }, true);
        element.addEventListener("compositionend", (event) => {
          const word = composedWord((event as CompositionEvent).data, lastUpdate);
          const sink = event.composedPath()[0];
          const start = before;
          before = null;
          if (!start || !(sink instanceof EventTarget) || sink === element) return;
          // Inside a LaTeX command MathLive types the word once and has nothing to convert, so leave it.
          if (start.mode === "latex") return;
          // Back to how the field was. Leave LaTeX mode first (a word that starts with a backslash opens it), then reset the value.
          element.mode = "math";
          element.value = start.value;
          element.mode = start.mode;
          element.selection = start.selection;
          if (!word) {
            reported.current = cleanLatex(element.value);
            change.current(reported.current);
            return;
          }
          typeText(sink, word);
        });

        // Phones: let the phone's own keyboard open for this field. MathLive builds the sink as it connects, so try again a moment later.
        if (isTouchDevice()) {
          const apply = () => enableTouchKeyboard(element);
          if (!apply()) requestAnimationFrame(apply);
          element.addEventListener("focusin", apply);
        }
        setReady(true);
        clearTimeout(fallbackTimer);
        setLoadingEditor(false);
      } catch {
        // If the library cannot initialize this draft, keep the editable fallback.
        mounted?.remove();
        if (field.current === mounted) field.current = null;
        mounted = undefined;
        clearTimeout(fallbackTimer);
        if (!cancelled) setLoadingEditor(false);
      }
    };
    const scheduleMount = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(mount);
    };
    const beginComposition = () => { composing = true; };
    const endComposition = () => { composing = false; scheduleMount(); };
    if (upgradeOnBlur) {
      inputArea?.addEventListener("focusout", scheduleMount);
      inputArea?.addEventListener("compositionstart", beginComposition);
      inputArea?.addEventListener("compositionend", endComposition);
    }
    let loading = false;
    const load = () => {
      if (loading || cancelled) return;
      loading = true;
      if (loadTimeoutMs !== undefined) fallbackTimer = window.setTimeout(() => { if (!cancelled) setLoadingEditor(false); }, loadTimeoutMs);
      observer?.disconnect();
      inputArea?.removeEventListener("focusin", load);
      import("mathlive")
        .then((module) => { Element = module.MathfieldElement; mount(); })
        .catch(() => { clearTimeout(fallbackTimer); if (!cancelled) setLoadingEditor(false); });
    };
    let observer: IntersectionObserver | undefined;
    let nearTimer = 0;
    let stopSettling = () => {};
    // Watch once the page has loaded and gone idle, and load a field that stays near for a moment. While the page settles
    // it can shrink for a moment, and a field passed in a fast scroll is not needed either.
    const watch = () => {
      if (cancelled || loading || !inputArea) return;
      observer = new IntersectionObserver((entries) => {
        clearTimeout(nearTimer);
        if (entries[entries.length - 1]?.isIntersecting) nearTimer = window.setTimeout(load, 250);
      }, { rootMargin: "200px 0px" });
      observer.observe(inputArea);
    };
    if (loadNearView && inputArea && typeof IntersectionObserver !== "undefined") {
      inputArea.addEventListener("focusin", load);
      const settled = () => {
        if (typeof requestIdleCallback === "function") {
          const idle = requestIdleCallback(watch, { timeout: 2000 });
          stopSettling = () => cancelIdleCallback(idle);
        } else {
          const timer = window.setTimeout(watch, 500);
          stopSettling = () => clearTimeout(timer);
        }
      };
      if (document.readyState === "complete") settled();
      else {
        window.addEventListener("load", settled, { once: true });
        stopSettling = () => window.removeEventListener("load", settled);
      }
    } else load();
    return () => {
      cancelled = true;
      observer?.disconnect();
      inputArea?.removeEventListener("focusin", load);
      stopSettling();
      clearTimeout(nearTimer);
      cancelAnimationFrame(frame);
      clearTimeout(settleTimer);
      clearTimeout(fallbackTimer);
      inputArea?.removeEventListener("focusout", scheduleMount);
      inputArea?.removeEventListener("compositionstart", beginComposition);
      inputArea?.removeEventListener("compositionend", endComposition);
      untheme();
      mounted?.remove();
      if (field.current === mounted) field.current = null;
    };
    // One import and one editor instance per mount. Values/attributes are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The field is hidden until it is ready, so it can only take the cursor after that render.
  useEffect(() => {
    if (!ready || !focusOnReady.current) return;
    focusOnReady.current = false;
    field.current?.focus();
    if (field.current) focusSink(field.current);
    // A box focused during the tap kept the phone keyboard open while this field loaded. The field has it now.
    // Removing that box takes a moment, so MathLive's focus has settled before the box goes.
    const timer = setTimeout(releasePrimedKeyboard, 250);
    return () => clearTimeout(timer);
  }, [ready]);

  // The problem's symbols can change after the field exists (a new part, a new problem). Keep the shortcuts in step.
  useEffect(() => {
    const element = field.current;
    if (!element || !ready || !baseShortcuts.current) return;
    element.inlineShortcuts = shortcutsFor(baseShortcuts.current, declared.current) as typeof element.inlineShortcuts;
  }, [ready, symbolKey]);

  // Keep MathLive in step with the page: disabled, invalid, described, and a value changed from outside (Clear answers).
  useEffect(() => {
    const element = field.current;
    if (!element || !ready) return;
    element.disabled = !!disabled;
    if (invalid) element.setAttribute("aria-invalid", "true");
    else element.removeAttribute("aria-invalid");
    const describedIds = [describedBy, hintId].filter(Boolean).join(" ");
    element.setAttribute("aria-describedby", describedIds);
    if (value !== reported.current && cleanLatex(element.value) !== value) {
      reported.current = value;
      element.value = value;
    }
  }, [ready, disabled, invalid, describedBy, hintId, value]);

  const insert = useCallback((item: PaletteItem) => {
    const element = field.current;
    if (element) {
      element.insert(item.insert, { focus: true, feedback: false, selectionMode: "placeholder" });
      return;
    }
    const input = plain.current;
    if (!input) return;
    const { text, caret } = plainInsertion(item.insert);
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    const inserted = `${input.value.slice(0, start)}${text}${input.value.slice(end)}`;
    const next = maxLength === null ? inserted : inserted.slice(0, maxLength);
    change.current(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + caret, start + caret);
    });
  }, [maxLength]);

  const all = useMemo(() => [...paletteItems(symbols), ...(extraItems ?? [])], [symbols, extraItems]);
  // The full pad opens under the field being typed in. The other fields keep only the problem's own symbols.
  const items = useMemo(() => (active ? all : all.filter((item) => item.group === "problem")), [active, all]);
  const padSlot = useRef<HTMLDivElement>(null);
  const padBox = useRef<HTMLDivElement>(null);
  const docked = useKeyboardDock(active, host, padBox);
  const [padHeight, setPadHeight] = useState(0);
  useEffect(() => {
    if (docked === null || !padBox.current) return;
    setPadHeight(padBox.current.offsetHeight);
  }, [docked, items]);
  const hint = useSymbolHint(value, checkSymbols ? symbols : [], checkSymbols);

  return (
    <div
      ref={wrapper}
      data-field={id}
      className="flex min-w-0 flex-col gap-2"
      onFocusCapture={() => setActive(true)}
      onBlurCapture={() => requestAnimationFrame(() => { if (!wrapper.current?.contains(document.activeElement)) setActive(false); })}
    >
      <div hidden={!ready} className="relative min-w-0">
        <div ref={host} className="min-w-0" />
        {emptyHint && value.trim() === "" && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base text-muted-foreground">
            {emptyHint}
          </span>
        )}
      </div>
      {!ready && loadingEditor && <p role="status" className="min-h-11 text-sm text-muted-foreground">Loading math editor…</p>}
      {!ready && !loadingEditor && (
        <>
          <Input
            ref={plain}
            id={id}
            className="h-11"
            value={value}
            maxLength={maxLength ?? undefined}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={disabled}
            placeholder={placeholder}
            aria-invalid={invalid}
            aria-describedby={[describedBy, hintId].filter(Boolean).join(" ") || undefined}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={pairBrackets ? (event) => {
              if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
              const input = event.currentTarget;
              const start = input.selectionStart ?? input.value.length;
              const end = input.selectionEnd ?? start;
              const edit: TextEdit | null = event.key === "Backspace" ? backspaceBracket(input.value, start, end) : event.key.length === 1 ? typeBracket(input.value, start, end, event.key) : null;
              if (!edit || (maxLength !== null && edit.value.length > maxLength)) return;
              event.preventDefault();
              if (edit.value !== input.value) onChange(edit.value);
              input.setSelectionRange(edit.caret, edit.caret);
              requestAnimationFrame(() => input.setSelectionRange(edit.caret, edit.caret));
            } : undefined}
          />
          <LatexAnswerPreview value={value} />
          {upgradeOnBlur && <p className="text-sm text-muted-foreground">The math editor could not load. You can type plain expressions or LaTeX here. <button type="button" className="inline-flex min-h-11 items-center underline underline-offset-4" onClick={() => window.location.reload()}>Reload math editor</button></p>}
        </>
      )}
      {items.length > 0 && (
        // Docked above the phone keyboard, the slot keeps the pad's height in the page so the field can scroll clear of it.
        <div ref={padSlot} className="min-w-0" style={docked !== null ? { minHeight: padHeight } : undefined}>
          <div
            ref={padBox}
            className={docked !== null ? "fixed inset-x-0 z-40 border-t bg-background px-2 pb-2 pt-2 shadow-lg" : "min-w-0"}
            style={docked !== null ? { bottom: docked } : undefined}
            data-docked={docked !== null ? "" : undefined}
          >
            <MathPad items={items} mode={padMode} onInsert={insert} disabled={disabled} />
          </div>
        </div>
      )}
      <p id={hintId} role="status" aria-live="polite" className="min-h-0 text-sm text-muted-foreground empty:hidden">
        {hint}
      </p>
    </div>
  );
}

/** A symbol the problem does not use, named with the nearest one, a moment after typing stops. Same words as the checker. */
function useSymbolHint(value: string, symbols: readonly string[], check: boolean): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 700);
    return () => clearTimeout(timer);
  }, [value]);
  return useMemo(() => {
    if (!check || !settled.trim() || settled !== value) return "";
    // A bare log in an answer is refused, with or without declared symbols, so it is said as soon as typing stops.
    const open = symbols.length === 0;
    try {
      readExpression(settled, open ? new SymbolTable([], true) : new SymbolTable(symbols.map(normaliseName)), { logRole: "answer" });
      return "";
    } catch (error) {
      if (!(error instanceof AnswerReadError)) return "";
      return error.message === bareLogMessage || (!open && error.kind === "symbol") ? error.message : "";
    }
  }, [settled, value, symbols, check]);
}
