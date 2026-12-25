import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { applyColour, colourChoice, colourOptions, colourScript, colourStorageKey, defaultColour, defaultColourOn, readColour } from "./colour-theme";
import { effectsScript } from "./effects-setting";

// Local time, like the rule. The last moment of 6 January 2027, and the first of the 7th.
const lastMoment = new Date(2027, 0, 6, 23, 59, 59, 999), after = new Date(2027, 0, 7), christmasDay = new Date(2026, 11, 25);

test("there are seven colour themes, Christmas is the seventh, and Ocean is the usual default", () => {
  assert.deepEqual(colourOptions.map((o) => o.value), ["paper", "ink", "sky", "dusk", "ocean", "sand", "christmas"]);
  assert.deepEqual(colourOptions.map((o) => o.label), ["Paper", "Ink", "Sky", "Dusk", "Ocean", "Sand", "Christmas"]);
  assert.equal(defaultColour, "ocean");
});

test("a stored colour theme is used and anything unknown falls back to the usual default after the season", () => {
  for (const value of ["paper", "ink", "sky", "dusk", "ocean", "sand", "christmas"]) assert.equal(colourChoice(value), value);
  for (const value of ["", "PAPER", "Dusk", "sand ", "Christmas", "christmas ", "xmas", "dark", "light", "sky ", "constructor", "__proto__", null, undefined]) assert.equal(colourChoice(value as string | null | undefined, after), "ocean", String(value));
  assert.equal(readColour({ getItem: () => "sky" }), "sky");
  assert.equal(readColour({ getItem: () => "christmas" }), "christmas", "a saved Christmas choice loads");
  assert.equal(readColour({ getItem: () => "blue" }, after), "ocean");
  assert.equal(readColour({ getItem: () => null }, after), "ocean");
  assert.equal(readColour(undefined, after), "ocean");
  assert.equal(readColour({ getItem: () => { throw new Error("blocked"); } }, after), "ocean", "blocked storage shows Ocean");
});

test("a choice is kept on this device and put on the page, and blocked storage still applies it", () => {
  const set: [string, string][] = [];
  const stored: [string, string][] = [];
  applyColour("paper", { setAttribute: (k, v) => set.push([k, v]) }, { setItem: (k, v) => stored.push([k, v]) });
  assert.deepEqual(set, [["data-colour", "paper"]]);
  assert.deepEqual(stored, [[colourStorageKey, "paper"]]);
  const xmas: [string, string][] = [], xmasStored: [string, string][] = [];
  applyColour("christmas", { setAttribute: (k, v) => xmas.push([k, v]) }, { setItem: (k, v) => xmasStored.push([k, v]) });
  assert.deepEqual(xmas, [["data-colour", "christmas"]]);
  assert.deepEqual(xmasStored, [[colourStorageKey, "christmas"]], "Christmas is saved on this device like the others");
  const again: [string, string][] = [];
  applyColour("sky", { setAttribute: (k, v) => again.push([k, v]) }, { setItem: () => { throw new Error("full"); } });
  assert.deepEqual(again, [["data-colour", "sky"]]);
});

// The head script is what keeps the page from flashing, so it is run here the way a browser runs it.
function runScript(storage: { getItem(key: string): string | null } | "throws", now = after) {
  const attributes: Record<string, string> = {};
  const context = {
    Date: class extends Date { constructor(...parts: number[]) { super(...((parts.length ? parts : [now.getTime()]) as [number])); } },
    document: { documentElement: { setAttribute: (k: string, v: string) => { attributes[k] = v; } } },
    localStorage: storage === "throws" ? { getItem: () => { throw new Error("blocked"); } } : storage,
  };
  vm.runInNewContext(colourScript, context);
  return attributes["data-colour"];
}
test("the first paint script sets the stored colour theme and falls back to Ocean for anything else", () => {
  assert.equal(runScript({ getItem: (k) => (k === colourStorageKey ? "sky" : null) }), "sky");
  assert.equal(runScript({ getItem: () => "paper" }), "paper");
  assert.equal(runScript({ getItem: () => "ink" }), "ink");
  for (const value of ["dusk", "ocean", "sand", "christmas"]) assert.equal(runScript({ getItem: () => value }), value);
  assert.equal(runScript({ getItem: () => "neon" }), "ocean", "an unknown stored value shows Ocean");
  assert.equal(runScript({ getItem: () => null }), "ocean");
  assert.equal(runScript("throws"), "ocean", "blocked storage shows Ocean");
});

test("Christmas is the default until the end of 6 January 2027, then the usual default is back", () => {
  for (const now of [christmasDay, new Date(2027, 0, 1), lastMoment]) assert.equal(defaultColourOn(now), "christmas", String(now));
  for (const now of [after, new Date(2027, 5, 1), new Date(2027, 11, 25)]) assert.equal(defaultColourOn(now), "ocean", String(now));
  for (const [now, shown] of [[christmasDay, "christmas"], [lastMoment, "christmas"], [after, "ocean"]] as const) {
    const blocked = { getItem: () => { throw new Error("blocked"); } };
    for (const value of [null, "neon", ""]) {
      assert.equal(readColour({ getItem: () => value }, now), shown);
      assert.equal(runScript({ getItem: () => value }, now), shown, "the first paint script agrees");
    }
    assert.equal(readColour(blocked, now), shown);
    assert.equal(runScript("throws", now), shown);
  }
});

test("a colour someone picked is kept during and after the Christmas default, and reading never writes", () => {
  for (const { value } of colourOptions) for (const now of [christmasDay, lastMoment, after]) {
    const storage = { getItem: () => value, setItem: () => assert.fail("a default must never be saved") };
    assert.equal(readColour(storage, now), value);
    assert.equal(runScript(storage, now), value);
  }
  assert.doesNotMatch(colourScript, /setItem/);
});

test("the script is a file in the page head, before the body, so the theme is set before the first paint and nothing is inline", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  const script = layout.indexOf('<script src="/colour-theme.js" />');
  assert.ok(layout.indexOf("<head>") > 0 && script > layout.indexOf("<head>") && script < layout.indexOf("</head>") && layout.indexOf("</head>") < layout.indexOf("<body"));
  assert.ok(!layout.includes("dangerouslySetInnerHTML"), "an inline script would need a nonce or a hash under the nonce based policy");
  assert.ok(!/<script[^>]*\sasync|<script[^>]*\sdefer/.test(layout), "it must block, so the theme is set before paint");
  assert.equal(readFileSync("public/colour-theme.js", "utf8").trim(), `${colourScript};${effectsScript}`, "the file is the tested colour script, then the tested effects script");
});
