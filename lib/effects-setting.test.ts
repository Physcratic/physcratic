import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { applyEffects, defaultEffects, effectsChoice, effectsOptions, effectsScript, effectsStorageKey, readEffects } from "./effects-setting";

test("Effects has exactly Off and Subtle, and Subtle is the default", () => {
  assert.deepEqual(effectsOptions.map((o) => o.value), ["off", "subtle"]);
  assert.deepEqual(effectsOptions.map((o) => o.label), ["Off", "Subtle"]);
  assert.equal(defaultEffects, "subtle");
});

test("a stored choice is used and anything else, blocked storage included, shows Subtle", () => {
  assert.equal(effectsChoice("off"), "off");
  assert.equal(effectsChoice("subtle"), "subtle");
  for (const value of ["", "OFF", "rich", "on", "off ", "__proto__", null, undefined]) assert.equal(effectsChoice(value as string | null | undefined), "subtle", String(value));
  assert.equal(readEffects({ getItem: (k) => (k === effectsStorageKey ? "off" : null) }), "off");
  assert.equal(readEffects({ getItem: () => null }), "subtle");
  assert.equal(readEffects(undefined), "subtle");
  assert.equal(readEffects({ getItem: () => { throw new Error("blocked"); } }), "subtle");
});

test("a choice is kept on this device and put on the page, and blocked storage still applies it", () => {
  const set: [string, string][] = [];
  const stored: [string, string][] = [];
  applyEffects("off", { setAttribute: (k, v) => set.push([k, v]) }, { setItem: (k, v) => stored.push([k, v]) });
  assert.deepEqual(set, [["data-effects", "off"]]);
  assert.deepEqual(stored, [[effectsStorageKey, "off"]]);
  const again: [string, string][] = [];
  applyEffects("subtle", { setAttribute: (k, v) => again.push([k, v]) }, { setItem: () => { throw new Error("full"); } });
  assert.deepEqual(again, [["data-effects", "subtle"]]);
});

function runScript(storage: { getItem(key: string): string | null } | "throws") {
  const attributes: Record<string, string> = {};
  const context = {
    document: { documentElement: { setAttribute: (k: string, v: string) => { attributes[k] = v; } } },
    localStorage: storage === "throws" ? { getItem: () => { throw new Error("blocked"); } } : storage,
  };
  vm.runInNewContext(effectsScript, context);
  return attributes["data-effects"];
}
test("the first paint script sets the stored choice and falls back to Subtle for anything else", () => {
  assert.equal(runScript({ getItem: (k) => (k === effectsStorageKey ? "off" : null) }), "off");
  assert.equal(runScript({ getItem: () => "subtle" }), "subtle");
  assert.equal(runScript({ getItem: () => "rich" }), "subtle");
  assert.equal(runScript({ getItem: () => null }), "subtle");
  assert.equal(runScript("throws"), "subtle");
});

test("the Appearance section offers the two choices and keeps them on this device", () => {
  const source = readFileSync("components/community/appearance-settings.tsx", "utf8");
  assert.match(source, /<legend[^>]*>Effects<\/legend>/);
  assert.match(source, /effectsOptions\.map/);
  assert.match(source, /applyEffects\(option\.value, document\.documentElement, window\.localStorage\)/);
  assert.match(source, /event\.key === effectsStorageKey/, "another tab's change is followed");
});
