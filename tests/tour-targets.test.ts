import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { tourIds, tours } from "../components/tour/tours";

// Every name a tour step points at must be set somewhere in the source as a data-tour attribute, so a rename or a
// deleted element cannot break a tour without a test failing. The browser script checks the tours on real pages.

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (!["node_modules", ".next", "corpus", "translations"].includes(name)) sources(path, out);
    } else if (/\.(tsx|ts)$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

const defined = new Set<string>();
for (const file of [...sources("components"), ...sources("app")]) {
  const text = readFileSync(file, "utf8");
  for (const line of text.split("\n")) {
    if (!/data-tour|buttonTour|tour=|tour\b.*\?/.test(line) || /tourId|tour\.(autoStart|steps)/.test(line)) continue;
    for (const match of line.matchAll(/["']([a-z]+(?:-[a-z]+)+)["']/g)) defined.add(match[1]);
  }
}

test("every name a tour step points at is set as a data-tour attribute in the source", () => {
  const missing: string[] = [];
  for (const id of tourIds) for (const step of tours[id].steps) for (const name of [...step.targets, ...(step.compact?.targets ?? [])]) if (!defined.has(name)) missing.push(`${id}/${step.id}: ${name}`);
  assert.deepEqual(missing, []);
});

test("each tour has unique step ids and short, plain steps", () => {
  for (const id of tourIds) {
    const tour = tours[id];
    assert.equal(new Set(tour.steps.map((s) => s.id)).size, tour.steps.length, `${id}: unique ids`);
    for (const step of tour.steps) {
      assert.ok(step.targets.length > 0, `${id}/${step.id}: has a target`);
      for (const text of [step.text, step.compact?.text ?? "", ...Object.values(step.modeText ?? {})]) {
        const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
        assert.ok(sentences.length <= 2, `${id}/${step.id}: one or two sentences`);
        assert.ok(!/[—–;]/.test(step.title + text), `${id}/${step.id}: no dashes or semicolons`);
      }
      assert.ok(step.title.length <= 30, `${id}/${step.id}: short title`);
    }
  }
});

test("every step that points into the sidebar says what to do on a phone, where the sidebar is a closed menu", () => {
  const sidebar = new Set(["nav-problems", "nav-topics", "nav-settings"]);
  for (const step of tours.welcome.steps) {
    if (!step.targets.some((name) => sidebar.has(name))) continue;
    assert.ok(step.compact && step.compact.targets.every((name) => !sidebar.has(name)), `welcome/${step.id}: needs a compact target outside the sidebar`);
    assert.match(step.compact!.text, /menu/i, `welcome/${step.id}: the compact text says to open the menu`);
  }
});

test("the Welcome tour covers the places the owner asked for, in order", () => {
  const ids = tours.welcome.steps.map((s) => s.id);
  assert.deepEqual(ids, ["library", "topics", "coaching", "settings", "open", "answer", "typing", "palette", "check", "help"]);
  assert.deepEqual(tours.studio.steps.map((s) => s.id), ["pdf", "main", "question", "equation", "typing", "picture", "move", "answer", "try", "solution", "source", "difficulty", "more", "publish"]);
});


test("the Welcome tour lives on Home, and the public home page starts it only when asked", () => {
  const open = tours.welcome.steps.find(step => step.id === "open")!;
  for (const pattern of [open.path!, tours.welcome.autoStart]) {
    assert.ok(pattern.test("/"));
    for (const path of ["/problems", "/dashboard", "/dashboard/author", "/learn"]) assert.ok(!pattern.test(path), path);
  }
  // The guest home page passes a public header. tests/home-session.live.mts checks both sides in a browser.
  assert.match(readFileSync("components/kokonutui/dashboard.tsx", "utf8"), /welcomeTour=\{!discovery\}/);
});
