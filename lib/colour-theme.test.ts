import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { applyColour, colourChoice, colourOptions, colourScript, colourStorageKey, defaultColour, readColour } from "./colour-theme";
import { effectsScript } from "./effects-setting";

test("there are seven colour themes, Christmas is the seventh, and Ocean is the default", () => {
  assert.deepEqual(colourOptions.map((o) => o.value), ["paper", "ink", "sky", "dusk", "ocean", "sand", "christmas"]);
  assert.deepEqual(colourOptions.map((o) => o.label), ["Paper", "Ink", "Sky", "Dusk", "Ocean", "Sand", "Christmas"]);
  assert.equal(defaultColour, "ocean");
});

test("a stored colour theme is used and anything unknown falls back to Ocean", () => {
  for (const value of ["paper", "ink", "sky", "dusk", "ocean", "sand", "christmas"]) assert.equal(colourChoice(value), value);
  for (const value of ["", "PAPER", "Dusk", "sand ", "Christmas", "christmas ", "xmas", "dark", "light", "sky ", "constructor", "__proto__", null, undefined]) assert.equal(colourChoice(value as string | null | undefined), "ocean", String(value));
  assert.equal(readColour({ getItem: () => "sky" }), "sky");
  assert.equal(readColour({ getItem: () => "christmas" }), "christmas", "a saved Christmas choice loads");
  assert.equal(readColour({ getItem: () => "blue" }), "ocean");
  assert.equal(readColour({ getItem: () => null }), "ocean");
  assert.equal(readColour(undefined), "ocean");
  assert.equal(readColour({ getItem: () => { throw new Error("blocked"); } }), "ocean", "blocked storage shows Ocean");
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
function runScript(storage: { getItem(key: string): string | null } | "throws") {
  const attributes: Record<string, string> = {};
  const context = {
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

test("the script is a file in the page head, before the body, so the theme is set before the first paint and nothing is inline", () => {
  const layout = readFileSync("app/layout.tsx", "utf8");
  const script = layout.indexOf('<script src="/colour-theme.js" />');
  assert.ok(layout.indexOf("<head>") > 0 && script > layout.indexOf("<head>") && script < layout.indexOf("</head>") && layout.indexOf("</head>") < layout.indexOf("<body"));
  assert.ok(!layout.includes("dangerouslySetInnerHTML"), "an inline script would need a nonce or a hash under the nonce based policy");
  assert.ok(!/<script[^>]*\sasync|<script[^>]*\sdefer/.test(layout), "it must block, so the theme is set before paint");
  assert.equal(readFileSync("public/colour-theme.js", "utf8").trim(), `${colourScript};${effectsScript}`, "the file is the tested colour script, then the tested effects script");
});
