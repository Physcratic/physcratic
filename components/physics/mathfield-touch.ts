// MathLive 0.111.1 builds a hidden editable "keyboard sink" with inputmode=none, so a phone never opens its own keyboard.
// On a touch device the sink is switched to inputmode=text, with the typing helpers off so the keyboard does not
// capitalise, correct or suggest inside a maths field. tests/mathfield-touch.test.ts fails if an upgrade moves the sink.

export const SINK_SELECTOR = ".ML__keyboard-sink";

/** The attributes the sink needs for the phone's own keyboard to open and stay out of the way. */
export const touchSinkAttributes = {
  inputmode: "text",
  autocapitalize: "off",
  autocorrect: "off",
  autocomplete: "off",
  spellcheck: "false",
} as const;

type HasSink = { shadowRoot: { querySelector(selector: string): Element | null } | null };

/** Whether this device has a touch screen. Mouse and keyboard devices keep MathLive's own settings. */
export function isTouchDevice(win: Pick<Window, "matchMedia"> & { navigator?: Pick<Navigator, "maxTouchPoints"> } = window): boolean {
  try {
    if (win.matchMedia("(any-pointer: coarse)").matches) return true;
  } catch {
    /* no matchMedia: fall through to the touch point count */
  }
  return (win.navigator?.maxTouchPoints ?? 0) > 0;
}

/** Sets the attributes on the sink. Returns false when the sink is not there, so the caller can try again or give up. */
export function enableTouchKeyboard(element: HasSink): boolean {
  const sink = element.shadowRoot?.querySelector(SINK_SELECTOR);
  if (!sink) return false;
  for (const [name, value] of Object.entries(touchSinkAttributes)) sink.setAttribute(name, value);
  return true;
}

type Focusable = HasSink & { focus(options?: FocusOptions): void };

/**
 * MathLive 0.111.1 focuses its keyboard sink from a 60 ms timer after a click. Keys typed in that gap go nowhere, which
 * loses the first letter, and iOS will not open its keyboard for focus that comes from a timer. Calling this during the
 * click puts the cursor in the sink at once. Returns false when the sink is not there.
 */
export function focusSink(element: Focusable): boolean {
  const sink = element.shadowRoot?.querySelector(SINK_SELECTOR) as (Element & { focus?: (options?: FocusOptions) => void }) | null | undefined;
  if (!sink || typeof sink.focus !== "function") return false;
  sink.focus({ preventScroll: true });
  return true;
}

let primed: HTMLInputElement | null = null;

/**
 * Call inside a tap that is about to open a maths field that is not loaded yet. iOS only opens the keyboard for focus that
 * happens during the tap, so a small hidden text box takes focus now and the maths field takes it over a moment later,
 * with the keyboard staying up. releasePrimedKeyboard() removes the box.
 */
export function primeKeyboard(): void {
  if (typeof document === "undefined" || !isTouchDevice()) return;
  releasePrimedKeyboard();
  const input = document.createElement("input");
  input.type = "text";
  input.setAttribute("aria-hidden", "true");
  input.tabIndex = -1;
  for (const [name, value] of Object.entries(touchSinkAttributes)) input.setAttribute(name, value);
  input.style.cssText = "position:fixed;left:0;top:50%;width:1px;height:1px;opacity:0;border:0;padding:0;pointer-events:none";
  document.body.appendChild(input);
  input.focus({ preventScroll: true });
  primed = input;
  // If the maths field never takes over, do not leave the box behind.
  setTimeout(() => {
    if (primed === input) releasePrimedKeyboard();
  }, 4000);
}

export function releasePrimedKeyboard(): void {
  primed?.remove();
  primed = null;
}

/**
 * The word a composition leaves, from the data of its compositionend and of its last compositionupdate. Chrome ends a
 * composition the keyboard emptied (every letter deleted) or cancelled with an update of "" and then an end of "", and
 * that leaves nothing. Only an end with no data after a last update that still had text falls back to that text.
 */
export function composedWord(endData: string | null | undefined, lastUpdate: string | null | undefined): string {
  return endData || lastUpdate || "";
}

const DELETE_BACKWARD = new Set(["deleteContentBackward", "deleteWordBackward", "deleteSoftLineBackward", "deleteHardLineBackward"]);
const DELETE_FORWARD = new Set(["deleteContentForward", "deleteWordForward", "deleteSoftLineForward", "deleteHardLineForward"]);

/**
 * The key MathLive reads for a delete a phone keyboard sends as an edit only. Android keyboards often send a keydown of
 * "Unidentified" (keyCode 229) and then a beforeinput of deleteContentBackward. MathLive 0.111 deletes on the key, never on
 * the beforeinput, so the field keeps its text. A word or line delete becomes one key press, which also clears a selection.
 */
export function deleteKeyFor(inputType: string): "Backspace" | "Delete" | null {
  if (DELETE_BACKWARD.has(inputType)) return "Backspace";
  if (DELETE_FORWARD.has(inputType)) return "Delete";
  return null;
}
