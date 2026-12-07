import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { SINK_SELECTOR, composedWord, deleteKeyFor, enableTouchKeyboard, focusSink, isTouchDevice, touchSinkAttributes } from "../components/physics/mathfield-touch";

// CI has no browser and no DOM library, so the field cannot be mounted here. These tests pin what the phone fix relies
// on instead: the MathLive version, the sink MathLive builds, and the attributes we set on it. tests/phase2-phones.browser.mjs
// mounts a real field on iOS and Android emulation and checks the same attributes on the live sink.

const root = join(process.cwd(), "node_modules", "mathlive");

test("mathlive stays pinned at 0.111.1 in package.json and in node_modules", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.dependencies.mathlive, "0.111.1");
  assert.equal(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version, "0.111.1");
});

test("MathLive still builds the keyboard sink the fix patches, still with inputmode=none", () => {
  const source = readFileSync(join(root, "mathlive.mjs"), "utf8");
  const sink = source.match(/<span contenteditable=true[^`]*part=keyboard-sink[^`]*>/)?.[0] ?? "";
  assert.ok(sink, "the sink markup moved: check enableTouchKeyboard and SINK_SELECTOR before upgrading");
  assert.ok(sink.includes("class=ML__keyboard-sink"), "the sink class changed");
  assert.ok(SINK_SELECTOR === ".ML__keyboard-sink");
  assert.ok(sink.includes("inputmode=none"), "MathLive no longer sets inputmode=none: the fix may be unnecessary now, review it");
});

test("the touch fix sets all five attributes on the sink and reports a missing sink", () => {
  const attributes = new Map<string, string>();
  const sink = { setAttribute: (name: string, value: string) => attributes.set(name, value) };
  const element = { shadowRoot: { querySelector: (selector: string) => (selector === SINK_SELECTOR ? (sink as unknown as Element) : null) } };
  assert.equal(enableTouchKeyboard(element), true);
  assert.deepEqual(Object.fromEntries(attributes), { inputmode: "text", autocapitalize: "off", autocorrect: "off", autocomplete: "off", spellcheck: "false" });
  assert.deepEqual(touchSinkAttributes, Object.fromEntries(attributes));
  assert.equal(enableTouchKeyboard({ shadowRoot: null }), false);
  assert.equal(enableTouchKeyboard({ shadowRoot: { querySelector: () => null } }), false);
});

test("a touch device is one with a coarse pointer or touch points", () => {
  const win = (coarse: boolean, points: number) => ({ matchMedia: () => ({ matches: coarse }) as MediaQueryList, navigator: { maxTouchPoints: points } });
  assert.equal(isTouchDevice(win(true, 0)), true);
  assert.equal(isTouchDevice(win(false, 5)), true);
  assert.equal(isTouchDevice(win(false, 0)), false);
});

import { keyboardInset, scrollToClearPad } from "../components/physics/keyboard-dock";

test("the pad docks only when the keyboard height can be read, and only if the field stays clear of it", () => {
  assert.equal(keyboardInset(undefined, 800), null);
  assert.equal(keyboardInset({ height: Number.NaN, offsetTop: 0 }, 800), null);
  assert.equal(keyboardInset({ height: 0, offsetTop: 0 }, 800), null);
  assert.equal(keyboardInset({ height: 790, offsetTop: 0 }, 800), null, "an address bar is not a keyboard");
  assert.equal(keyboardInset({ height: 500, offsetTop: 0 }, 800), 300);
  assert.equal(keyboardInset({ height: 500, offsetTop: 40 }, 800), 260, "iOS scrolls the visual viewport down");
  const viewport = { height: 500, offsetTop: 0 };
  assert.equal(scrollToClearPad({ top: 100, bottom: 150 }, viewport, 150), 0, "already clear");
  assert.equal(scrollToClearPad({ top: 400, bottom: 460 }, viewport, 150), 118, "scroll up by the overlap and the margin");
  assert.equal(scrollToClearPad({ top: 20, bottom: 480 }, viewport, 150), null, "a field taller than the space stays inline");
  assert.equal(scrollToClearPad({ top: 100, bottom: 100.4 }, { height: 400.4 - 0, offsetTop: 0 }, 0, 0) !== null, true);
});

test("a click puts the cursor in the sink at once, because MathLive's own focus waits 60 ms", () => {
  const calls: unknown[] = [];
  const sink = { focus: (options?: unknown) => calls.push(options) };
  const element = { focus() {}, shadowRoot: { querySelector: (selector: string) => (selector === SINK_SELECTOR ? (sink as unknown as Element) : null) } };
  assert.equal(focusSink(element), true);
  assert.deepEqual(calls, [{ preventScroll: true }]);
  assert.equal(focusSink({ focus() {}, shadowRoot: null }), false);
  assert.equal(focusSink({ focus() {}, shadowRoot: { querySelector: () => null } }), false);
  // The 60 ms timer is still in MathLive 0.111.1. When an upgrade removes it, this fix can go.
  const source = readFileSync(join(root, "mathlive.mjs"), "utf8");
  assert.match(source, /this\.keyboardDelegate\.focus\(\);\s+this\.connectToVirtualKeyboard\(\);[\s\S]{0,200}?\}, 60\);/, "MathLive still focuses the sink from a 60 ms timer");
});

test("a composition the keyboard emptied or cancelled leaves no word", () => {
  // Chrome on Android: Del on every letter, then the end. The update before the end is "".
  assert.equal(composedWord("", ""), "");
  // A composition that never got an update.
  assert.equal(composedWord("", null), "");
  assert.equal(composedWord(undefined, undefined), "");
});

test("a composition that ends in a word leaves that word, the last update only when the end has no data", () => {
  assert.equal(composedWord("gft", "gft"), "gft");
  // Del on one letter, then the end: the shorter word.
  assert.equal(composedWord("gf", "gf"), "gf");
  // The end wins over the last update when both have text, as when a keyboard corrects the word as it commits it.
  assert.equal(composedWord("gft", "gf"), "gft");
  assert.equal(composedWord("", "sin"), "sin");
  assert.equal(composedWord(null, "sin"), "sin");
});

test("a delete sent as an edit maps to the key MathLive reads, other edits to none", () => {
  for (const type of ["deleteContentBackward", "deleteWordBackward", "deleteSoftLineBackward", "deleteHardLineBackward"]) assert.equal(deleteKeyFor(type), "Backspace", type);
  for (const type of ["deleteContentForward", "deleteWordForward", "deleteSoftLineForward", "deleteHardLineForward"]) assert.equal(deleteKeyFor(type), "Delete", type);
  for (const type of ["insertText", "insertReplacementText", "insertCompositionText", "deleteByCut", "deleteByDrag", "deleteContent", "historyUndo", ""]) assert.equal(deleteKeyFor(type), null, type);
});

test("MathLive still deletes on the key press only, and ignores the edit, so the delete is pressed for it", () => {
  // If an upgrade makes the sink act on a delete edit, the key pressed for it would delete a second time. Review the fix then.
  const source = readFileSync(join(root, "mathlive.mjs"), "utf8");
  const sink = source.slice(source.indexOf("function delegateKeyboardEvents("), source.indexOf("function delegateKeyboardEvents(") + 5000);
  assert.match(sink, /"beforeinput",\s*\(ev\) => ev\.stopImmediatePropagation\(\)/, "the sink's beforeinput handler changed");
  assert.ok(!/deleteContentBackward|deleteWordBackward/.test(sink), "the sink reads delete edits now");
});
