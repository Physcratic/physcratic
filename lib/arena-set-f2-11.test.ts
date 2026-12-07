import assert from "node:assert/strict";
import test from "node:test";
import { checkArchivePart } from "./archive-grading";
import { publicArchiveMetadata } from "./archive-grading/catalog";
import type { ArchiveDefinition, ArchiveKeyPart } from "./archive-grading/definitions";
import { keys11 } from "./archive-grading/source-11";
import { readExpression, SymbolTable } from "./answer-reader";
import { arenaProblemSchema } from "./arena-schema";
import { arenaSeeds } from "./arena/sources";
import { source11 } from "./arena/source-11";
import { findBannedWords, findCopyProblems } from "./copy-rules";
import { resolvePhysicsTag } from "./physics-taxonomy";

// Arena set F2, batch 11. This file is not yet wired into lib/arena/sources.ts, so it builds the grading definitions
// from keys11 itself. Three kinds of test, as for set F1:
// 1. Shape and copy: one answer box and three hints for each lettered part, tags that resolve, and the copy rules.
// 2. Check A, numerical: every key is recomputed by a simulation, a scan or a numerical solve that does not use the
//    algebra of the worked solution.
// 3. Check B, second derivation: a form reached by another route is marked correct by the site's checker, and the
//    usual mistakes are refused. For the option problem every option number is tried.
const S = String.raw;

/** Proposed ratings, for the integrator to copy into the owner ratings. */
const proposedRatings: Record<string, number> = {
  "arena-cork-in-a-warm-bottle": 550,
  "arena-pulses-on-a-stretched-cord": 650,
  "arena-insulating-a-shed-wall": 700,
  "arena-driving-towards-a-cliff": 875,
  "arena-pumping-up-a-tyre": 1150,
};
const optionProblem = "arena-pulses-on-a-stretched-cord";

const definitions = new Map<string, ArchiveDefinition>(source11.map((seed) => [seed.id, {
  problemId: seed.id, keyVersion: 1, content: JSON.stringify(seed),
  parts: (keys11[seed.id] ?? []).map((item) => ({ ...item, sourceReference: `Physcratic worked solution, ${seed.id} § ${item.sourcePart}` })),
}]));
const part = (problem: string, id: string): ArchiveKeyPart => {
  const found = definitions.get(`arena-${problem}`)?.parts.find((item) => item.id === id);
  assert.ok(found, `${problem} ${id}`);
  return found;
};
function keyValue(problem: string, id: string, values: Record<string, number> = {}): number {
  const key = part(problem, id);
  if (key.kind === "numeric") return key.target;
  assert.equal(key.kind, "expression");
  if (key.kind !== "expression") return NaN;
  const names = key.symbols.map((symbol) => symbol.latex);
  for (const name of names) assert.ok(name in values, `${problem} ${id}: no value for ${name}`);
  return readExpression(key.canonical, new SymbolTable(names)).evaluate(names.map((name) => values[name]));
}
const close = (actual: number, expected: number, tolerance: number, label: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.abs(expected), `${label}: computed ${actual}, key ${expected}`);
function root(f: (x: number) => number, low: number, high: number): number {
  let a = low, b = high;
  const rising = f(b) > f(a);
  for (let i = 0; i < 200; i++) {
    const mid = (a + b) / 2;
    if ((f(mid) > 0) === rising) b = mid; else a = mid;
  }
  return (a + b) / 2;
}

test("shape: five problems, one answer box and three hints for each lettered part", () => {
  assert.equal(source11.length, 5);
  assert.deepEqual(source11.reduce<Record<string, number>>((count, seed) => ({ ...count, [seed.topic]: (count[seed.topic] ?? 0) + 1 }), {}),
    { Thermodynamics: 3, Waves: 2 });
  assert.deepEqual(Object.keys(keys11).sort(), source11.map((seed) => seed.id).sort());
  assert.deepEqual(Object.keys(proposedRatings).sort(), source11.map((seed) => seed.id).sort());
  for (const seed of source11) {
    arenaProblemSchema.parse(seed);
    assert.equal(seed.importedOn, "2026-12-08", seed.id);
    assert.equal(seed.original, true, seed.id);
    assert.equal(seed.statementFile, undefined, seed.id);
    assert.equal(seed.solutionFile, undefined, seed.id);
    assert.doesNotMatch(seed.statement, /!\[/, `${seed.id}: no figures in this pilot`);
    assert.match(seed.id, /^arena-[a-z]+(?:-[a-z]+)*$/, seed.id);
    const words = seed.title.split(/\s+/).length;
    assert.ok(words >= 2 && words <= 5, `${seed.id}: title length`);
    assert.doesNotMatch(seed.title, /:/, seed.id);
    assert.doesNotMatch(seed.title, /^The .* of /, seed.id);
    for (const tag of seed.tags) assert.ok(resolvePhysicsTag(tag, "method"), `${seed.id}: tag ${tag} resolves`);
    const letters = [...seed.statement.matchAll(/^## \(([a-z])\)$/gm)].map((match) => match[1]);
    const expected = seed.id === optionProblem ? [3, 4, 5] : [2, 3];
    assert.ok(expected.includes(letters.length), `${seed.id}: part count`);
    assert.deepEqual([...seed.solution.matchAll(/^## \(([a-z])\)$/gm)].map((match) => match[1]), letters, `${seed.id}: solution parts`);
    const definition = definitions.get(seed.id)!;
    assert.deepEqual(definition.parts.map((item) => item.sourcePart), letters, `${seed.id}: one answer box for each part`);
    assert.ok(definition.parts.every((item) => item.kind === "expression" || item.kind === "numeric"), `${seed.id}: machine checkable`);
    assert.deepEqual(Object.keys(seed.hints ?? {}), letters, `${seed.id}: hints for each part`);
    for (const letter of letters) {
      const hints = seed.hints![letter];
      assert.equal(hints.length, 3);
      assert.equal(new Set(hints).size, 3, `${seed.id} (${letter}): hints differ`);
      assert.ok(hints.every((hint) => hint.length >= 20));
    }
    for (const section of seed.solution.split(/^## \([a-z]\)$/m).slice(1)) assert.match(section, /\$\$\\boxed\{[^\n]*\}\$\$/, seed.id);
    const rating = proposedRatings[seed.id];
    assert.ok(rating >= 500 && rating <= 1300 && rating % 25 === 0, `${seed.id}: rating`);
    // The answer panel reads the public metadata, so it must parse, including a numeric part with no unit.
    assert.equal(publicArchiveMetadata(definition).parts.length, letters.length);
  }
  const ratings = Object.values(proposedRatings);
  assert.equal(ratings.filter((rating) => rating <= 800).length, 3);
  assert.ok(proposedRatings[optionProblem] >= 600 && proposedRatings[optionProblem] <= 1100);
  // The option parts have no unit, so the panel shows no unit beside the box.
  for (const item of definitions.get(optionProblem)!.parts) assert.equal(item.unit, "");
});

test("shape: ids, titles and summaries are new across the whole Arena", () => {
  const others = arenaSeeds.filter((seed) => !source11.some((mine) => mine.id === seed.id));
  for (const seed of source11) {
    assert.ok(!others.some((other) => other.id === seed.id), `${seed.id}: id is new`);
    assert.ok(!others.some((other) => other.title === seed.title), `${seed.id}: title is new`);
    assert.ok(!others.some((other) => other.summary === seed.summary), `${seed.id}: summary is new`);
  }
  assert.equal(new Set(source11.map((seed) => seed.summary)).size, source11.length);
});

test("copy: no banned characters, words or separators, British spelling, curly apostrophes", () => {
  for (const seed of source11) {
    const keyText = (keys11[seed.id] ?? []).flatMap((item) => [item.label, item.help]);
    const all = [seed.title, seed.summary, seed.statement, seed.solution, ...Object.values(seed.hints ?? {}).flat(), ...keyText];
    for (const text of all) {
      // Display maths may hold semicolons, so check the prose with the maths taken out.
      const prose = text.replace(/\$\$[\s\S]*?\$\$/g, " ");
      assert.deepEqual(findCopyProblems(prose), [], `${seed.id}: ${prose.slice(0, 80)}`);
      assert.deepEqual(findBannedWords(prose), [], `${seed.id}: ${prose.slice(0, 80)}`);
      assert.doesNotMatch(prose, /[·•‧∙]/, `${seed.id}: separator glyph`);
      assert.doesNotMatch(prose, /'/, `${seed.id}: straight apostrophe`);
      assert.doesNotMatch(prose, /\b(color|center|meter|meters|liter|liters|behavior|favor|analyze|aluminum|tire|tires|gray|toward)\b/i, `${seed.id}: American spelling`);
      assert.doesNotMatch(text, /[—–]/, `${seed.id}: dash`);
    }
    // Names: only Bob and Jeff, with he and him.
    const prose = `${seed.statement}\n${seed.solution}\n${Object.values(seed.hints ?? {}).flat().join("\n")}`;
    assert.doesNotMatch(prose, /\b(she|her|hers|Ayu)\b/i, seed.id);
    for (const name of prose.match(/\b[A-Z][a-z]+(?=’s|\b)/g) ?? []) assert.ok(!/^(Alice|Ayu|Carol|Eve)$/.test(name), `${seed.id}: ${name}`);
  }
});

test("options: the right option is never the longest, and only its number passes the checker", () => {
  const seed = source11.find((item) => item.id === optionProblem)!;
  const sections = seed.statement.split(/^## \([a-z]\)$/m).slice(1);
  const definition = definitions.get(optionProblem)!;
  assert.equal(sections.length, definition.parts.length);
  assert.ok(sections.length >= 3 && sections.length <= 5);
  sections.forEach((section, index) => {
    const options = [...section.matchAll(/^(\d)\. (.+)$/gm)];
    assert.ok(options.length >= 3 && options.length <= 5, `part ${index}: 3 to 5 options`);
    assert.deepEqual(options.map((match) => Number(match[1])), options.map((_, i) => i + 1));
    const key = definition.parts[index];
    assert.equal(key.kind, "numeric");
    if (key.kind !== "numeric") return;
    assert.equal(key.absTol, 0);
    assert.equal(key.relTol, 0);
    const right = key.target;
    assert.ok(Number.isInteger(right) && right >= 1 && right <= options.length);
    const longest = Math.max(...options.map((match) => match[2].length));
    assert.ok(options[right - 1][2].length < longest, `part ${index}: the right option is not the longest`);
    // The right option is never the only one with a reason clause, nor the only one without.
    const reasoned = options.map((match) => /\bbecause\b/.test(match[2]));
    assert.ok(reasoned.some((has, i) => i !== right - 1 && has === reasoned[right - 1]), `part ${index}: the right option does not stand out by its reason clause`);
    for (let number = 1; number <= options.length; number++)
      assert.equal(checkArchivePart(key, String(number), optionProblem).status, number === right ? "correct" : "incorrect", `part ${index} option ${number}`);
    for (const near of [right + 0.5, right - 0.001, 0, options.length + 1]) assert.equal(checkArchivePart(key, String(near), optionProblem).status, "incorrect", `part ${index}: ${near}`);
    // Each solution section says why every wrong option fails.
    const solution = seed.solution.split(/^## \([a-z]\)$/m)[index + 1];
    for (let number = 1; number <= options.length; number++) if (number !== right) assert.match(solution, new RegExp(`Option ${number}\\b`), `part ${index}: option ${number} explained`);
  });
  // The right answers are not all in one place.
  assert.equal(new Set(definition.parts.map((item) => (item.kind === "numeric" ? item.target : 0))).size, definition.parts.length);
});

test("cork (c): the rounded answer in the worked solution passes, and the usual slips do not", () => {
  const key = part("cork-in-a-warm-bottle", "c.fraction");
  for (const answer of ["0.17", "0.167"]) assert.equal(checkArchivePart(key, answer, "arena-cork-in-a-warm-bottle").status, "correct", answer);
  // 0.12 is what a sudden adiabatic expansion with no warming back would give, and 0.2 divides by p_0.
  for (const answer of ["0.12", "0.2"]) assert.equal(checkArchivePart(key, answer, "arena-cork-in-a-warm-bottle").status, "incorrect", answer);
});

// Check A.

test("check A: Cork in a Warm Bottle, warming the air in small steps and counting molecules", () => {
  const R = 8.314;
  /** Warms the sealed air until the net outward push on the cork passes F. Returns the temperature. */
  const popAt = (T_1: number, F: number, p_0: number, A: number) => {
    const V = 7e-4, moles = p_0 * V / (R * T_1);
    let T = T_1;
    const dT = T_1 * 1e-6;
    while ((moles * R * T / V) * A - p_0 * A - F < 0) T += dT;
    return T;
  };
  close(popAt(301, 3.3, 0.9e5, 1.7e-4), keyValue("cork-in-a-warm-bottle", "a.temperature", { T_1: 301, F: 3.3, p_0: 0.9e5, A: 1.7e-4 }), 1e-5, "a");
  const T = popAt(290, 4.0, 1.0e5, 2.0e-4);
  close(T, keyValue("cork-in-a-warm-bottle", "b.temperature"), 1e-5, "b");
  const V = 7e-4, before = 1.0e5 * V / (R * 290), after = 1.0e5 * V / (R * T);
  close((before - after) / before, keyValue("cork-in-a-warm-bottle", "c.fraction"), 1e-4, "c");
});

test("check A: Pulses on a Stretched Cord, a chain of beads on a stretched string", () => {
  /** A chain of beads joined by a string under tension. Returns a stepper and the energies. */
  const cord = (count: number, tension: number, spacing = 0.01, density = 1) => {
    const mass = density * spacing, y = new Float64Array(count), v = new Float64Array(count);
    const dt = 0.2 * spacing / Math.sqrt(tension / density);
    // Both ends are tied: beads 0 and count - 1 never move unless driven.
    const step = (drive?: (t: number) => number, t = 0) => {
      for (let i = 1; i < count - 1; i++) v[i] += (tension / (mass * spacing)) * (y[i + 1] - 2 * y[i] + y[i - 1]) * dt;
      for (let i = 1; i < count - 1; i++) y[i] += v[i] * dt;
      if (drive) y[0] = drive(t + dt);
    };
    const energy = () => {
      let kinetic = 0, stretch = 0;
      for (let i = 0; i < count; i++) kinetic += 0.5 * mass * v[i] * v[i];
      for (let i = 0; i < count - 1; i++) stretch += 0.5 * tension * (y[i + 1] - y[i]) ** 2 / spacing;
      return { kinetic, stretch };
    };
    return { y, v, dt, step, energy, spacing };
  };
  const bump = (x: number, centre: number) => Math.exp(-(((x - centre) / 0.1) ** 2));

  // (a) A bump released from rest splits in two. Time the right half between two marks.
  const speed = (tension: number) => {
    const c = cord(3000, tension);
    for (let i = 0; i < 3000; i++) c.y[i] = bump(i * c.spacing, 5);
    let t = 0, first = NaN;
    const peak = () => { let best = 500; for (let i = 500; i < 3000; i++) if (c.y[i] > c.y[best]) best = i; return best * c.spacing; };
    while (true) {
      c.step(); t += c.dt;
      const at = peak();
      if (Number.isNaN(first) && at >= 7) first = t;
      if (at >= 12) return 5 / (t - first);
    }
  };
  const ratio = speed(2) / speed(1);
  const optionA = Math.abs(ratio - 1) < 0.05 ? 1 : Math.abs(ratio - Math.SQRT2) < 0.05 ? 2 : Math.abs(ratio - 2) < 0.05 ? 3 : Math.abs(ratio - 4) < 0.05 ? 4 : 0;
  assert.equal(optionA, keyValue("pulses-on-a-stretched-cord", "a.option"), `a: ratio ${ratio}`);

  // (b) Shake one end steadily and measure the distance between crests well before any reflection.
  const wavelength = (frequency: number) => {
    const c = cord(4000, 1);
    let t = 0;
    const drive = (time: number) => 0.01 * Math.sin(2 * Math.PI * frequency * time);
    while (t < 25) { c.step(drive, t); t += c.dt; }
    const crossings: number[] = [];
    for (let i = 200; i < 2000; i++) if (c.y[i] <= 0 && c.y[i + 1] > 0) crossings.push((i + c.y[i] / (c.y[i] - c.y[i + 1])) * c.spacing);
    return (crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1);
  };
  const shrink = wavelength(4) / wavelength(2);
  const optionB = Math.abs(shrink - 2) < 0.02 ? 1 : Math.abs(shrink - 1) < 0.02 ? 2 : Math.abs(shrink - 0.5) < 0.02 ? 4 : 0;
  assert.equal(optionB, keyValue("pulses-on-a-stretched-cord", "b.option"), `b: ratio ${shrink}`);

  // (c) Send an upward bump to the tied end and look at what comes back.
  {
    const c = cord(2000, 1);
    const centre = 15, step = c.dt;
    // A bump moving right: shift the shape by one time step for the starting velocity.
    for (let i = 0; i < 2000; i++) { c.y[i] = bump(i * c.spacing, centre); c.v[i] = (bump(i * c.spacing, centre + step) - c.y[i]) / step; }
    let t = 0;
    while (t < 8) { c.step(); t += c.dt; }
    let extreme = 0;
    for (let i = 1000; i < 2000; i++) if (Math.abs(c.y[i]) > Math.abs(extreme)) extreme = c.y[i];
    const energy = c.energy();
    const optionC = Math.abs(extreme) < 0.1 ? 3 : extreme < -0.9 && extreme > -1.1 ? 1 : extreme > 1.5 ? 4 : extreme > 0.9 ? 2 : 0;
    assert.equal(optionC, keyValue("pulses-on-a-stretched-cord", "c.option"), `c: height ${extreme}`);
    assert.ok(energy.kinetic + energy.stretch > 0.05, "the reflected pulse carries energy");
  }

  // (d) A bump moving right and the same bump upside down moving left meet. Find the instant the cord is flattest.
  {
    const c = cord(2000, 1);
    const left = 6, right = 14, step = c.dt;
    for (let i = 0; i < 2000; i++) {
      const x = i * c.spacing;
      const wide = (centre: number) => Math.exp(-(((x - centre) / 0.3) ** 2));
      c.y[i] = wide(left) - wide(right);
      // Central differences for the starting velocity: the bump moves right and the dip moves left.
      c.v[i] = (wide(left + step) - wide(left - step) - wide(right - step) + wide(right + step)) / (2 * step);
    }
    const start = c.energy(), total = start.kinetic + start.stretch;
    let flattest = Infinity, atFlattest = start;
    for (let t = 0; t < 8; t += c.dt) {
      c.step();
      let size = 0;
      for (let i = 0; i < 2000; i++) size = Math.max(size, Math.abs(c.y[i]));
      if (size < flattest) { flattest = size; atFlattest = c.energy(); }
    }
    assert.ok(flattest < 0.02, `the cord goes straight (${flattest})`);
    const share = atFlattest.kinetic / total, now = atFlattest.kinetic + atFlattest.stretch;
    const optionD = now / total < 0.1 ? 1 : share < 0.1 ? 2 : share > 0.95 ? 3 : Math.abs(now / total - 0.5) < 0.1 ? 4 : 0;
    assert.equal(optionD, keyValue("pulses-on-a-stretched-cord", "d.option"), `d: kinetic share ${share}, energy kept ${now / total}`);
  }
});

test("check A: Insulating a Shed Wall, relaxing the temperature through the wall slice by slice", () => {
  /** Steady temperatures in a wall cut into thin slices, found by repeated averaging. Returns the heat flow and the boundary temperature. */
  const wall = (T_i: number, T_o: number, layers: { d: number; k: number }[]) => {
    const slices: number[] = [];
    for (const { d, k } of layers) for (let i = 0; i < 40; i++) slices.push(d / 40 / k);
    // Node j sits between slices j - 1 and j. Node 0 is the inside face.
    const T = Array.from({ length: slices.length + 1 }, (_, j) => T_i + (T_o - T_i) * j / slices.length);
    for (let sweep = 0; sweep < 200000; sweep++) {
      let change = 0;
      for (let j = 1; j < slices.length; j++) {
        const next = (T[j - 1] / slices[j - 1] + T[j + 1] / slices[j]) / (1 / slices[j - 1] + 1 / slices[j]);
        change = Math.max(change, Math.abs(next - T[j])); T[j] = next;
      }
      if (change < 1e-12) break;
    }
    return { flow: (T[0] - T[1]) / slices[0], boundary: T[40] };
  };
  const values = { T_i: 295, T_o: 270, d_1: 0.05, d_2: 0.02, k_1: 0.15, k_2: 0.04 };
  close(wall(295, 270, [{ d: 0.02, k: 0.04 }, { d: 0.05, k: 0.15 }]).flow, keyValue("insulating-a-shed-wall", "a.flux", values), 1e-6, "a");
  // Foam first, because it is on the inside.
  close(wall(18, -7, [{ d: 0.03, k: 0.03 }, { d: 0.03, k: 0.12 }]).boundary, keyValue("insulating-a-shed-wall", "b.temperature"), 1e-6, "b");
  const bare = wall(18, -7, [{ d: 0.03, k: 0.12 }]).flow;
  const thickness = root((d) => wall(18, -7, [{ d, k: 0.03 }, { d: 0.03, k: 0.12 }]).flow - bare / 10, 0.001, 0.5);
  close(100 * thickness, keyValue("insulating-a-shed-wall", "c.thickness"), 1e-5, "c");
});

test("check A: Driving Towards a Cliff, following each crest out to the cliff and back to the car", () => {
  /** Times at which the car meets the echo of successive horn crests. The cliff is at x = D and the car starts at 0. */
  const echo = (f: number, c: number, u: number, w: number) => {
    const D = 2000, arrivals: number[] = [];
    for (let k = 0; k < 3; k++) {
      const sent = k / f, from = u * sent;
      const atCliff = sent + (D - from) / (c - w);
      // The returning crest is at D - (c + w)(t - atCliff). Find where it meets the car at u t.
      arrivals.push(root((t) => D - (c + w) * (t - atCliff) - u * t, atCliff, atCliff + D / (c + w)));
    }
    return 1 / (arrivals[2] - arrivals[1]);
  };
  close(echo(523, 331, 17, 0), keyValue("driving-towards-a-cliff", "a.frequency", { f: 523, c: 331, u: 17 }), 1e-7, "a");
  close(echo(400, 340, 20, 0) - 400, keyValue("driving-towards-a-cliff", "b.beat"), 1e-6, "b");
  close(echo(523, 331, 17, 9), keyValue("driving-towards-a-cliff", "c.frequency", { f: 523, c: 331, u: 17, w: 9 }), 1e-7, "c");
  close(echo(300, 345, 31, 25), keyValue("driving-towards-a-cliff", "c.frequency", { f: 300, c: 345, u: 31, w: 25 }), 1e-7, "c, strong wind");
});

test("check A: Pumping Up a Tyre, moving the piston in small steps with the two valves", () => {
  /** Tyre pressure after each full stroke. Pressure is amount over volume, with RT taken as 1. */
  const pump = (p_0: number, V: number, v: number, v_c: number, strokes: number) => {
    let tyre = p_0 * V, inPump = p_0 * (v + v_c);
    const history: number[] = [];
    const steps = 2000;
    for (let s = 0; s < strokes; s++) {
      for (let i = 1; i <= steps; i++) {
        const volume = v + v_c - (v * i) / steps;
        if (inPump / volume > tyre / V) { const p = (inPump + tyre) / (volume + V); inPump = p * volume; tyre = p * V; }
      }
      for (let i = 1; i <= steps; i++) {
        const volume = v_c + (v * i) / steps;
        if (inPump / volume < p_0) inPump = p_0 * volume;
      }
      history.push(tyre / V);
    }
    return history;
  };
  const tiny = 1e-9;
  close(pump(1.3, 2.5, 0.3, tiny, 7)[6], keyValue("pumping-up-a-tyre", "a.pressure", { p_0: 1.3, n: 7, v: 0.3, V: 2.5 }), 1e-6, "a");
  const long = pump(1, 0.5, 0.2, 0.05, 3000);
  close(long[long.length - 1], keyValue("pumping-up-a-tyre", "b.pressure", { p_0: 1, v: 0.2, v_c: 0.05 }), 1e-6, "b");
  assert.ok(long.every((p) => p < 5), "the limit is never passed");
  const run = pump(1.0e5, 2.0, 0.20, 0.020, 60);
  const needed = run.findIndex((p) => p >= 4.0e5) + 1;
  assert.equal(needed, keyValue("pumping-up-a-tyre", "c.strokes"), `c: ${run[34]} after 35, ${run[35]} after 36`);
});

// Check B. `right` holds forms from a second route and other ways a student may type the answer. `wrong` holds the
// usual mistakes.
const secondRoute: Record<string, Record<string, { right: string[]; wrong: string[] }>> = {
  "cork-in-a-warm-bottle": {
    "a.temperature": { right: [S`T_1+\frac{FT_1}{p_0A}`, S`\frac{T_1(p_0A+F)}{p_0A}`, S`T_1\frac{p_0+F/A}{p_0}`], wrong: [S`T_1\frac{F}{p_0A}`, S`T_1\left(1-\frac{F}{p_0A}\right)`, S`T_1\left(1+\frac{FA}{p_0}\right)`] },
    "b.temperature": { right: ["348", "350", S`3.48\times10^2`, "290*1.2"], wrong: ["290", "58", "75", "464"] },
    "c.fraction": { right: ["0.17", "0.167", "1/6", S`\frac{0.2}{1.2}`, S`1-\frac{1}{1.2}`], wrong: ["0.2", "0.833", "0.8", "0.12"] },
  },
  "insulating-a-shed-wall": {
    "a.flux": { right: [S`\frac{k_1k_2(T_i-T_o)}{k_2d_1+k_1d_2}`, S`\frac{T_i-T_o}{d_2/k_2+d_1/k_1}`], wrong: [S`\frac{T_i-T_o}{d_1k_1+d_2k_2}`, S`(T_i-T_o)\left(\frac{k_1}{d_1}+\frac{k_2}{d_2}\right)`, S`\frac{(k_1+k_2)(T_i-T_o)}{d_1+d_2}`, S`\frac{T_o-T_i}{\frac{d_1}{k_1}+\frac{d_2}{k_2}}`] },
    "b.temperature": { right: ["-2", "-2.0", "-7+5"], wrong: ["2", "13", "-7", "0"] },
    "c.thickness": { right: ["6.75", "6.8", "6.7", "2.25*3"], wrong: ["7.5", "30", "0.0675", "2.25"] },
  },
  "driving-towards-a-cliff": {
    "a.frequency": { right: [S`f\frac{c}{c-u}\cdot\frac{c+u}{c}`, S`f\frac{1+u/c}{1-u/c}`], wrong: [S`f\frac{c-u}{c+u}`, S`f\frac{c}{c-u}`, S`f\frac{c+2u}{c}`] },
    "b.beat": { right: ["50", "50.0", "450-400"], wrong: ["47", "450", "25", "100"] },
    "c.frequency": { right: [S`f\frac{c-w}{c-u-w}\cdot\frac{c+u+w}{c+w}`, S`f\frac{c^2-w^2+u(c-w)}{c^2-w^2-u(c+w)}`], wrong: [S`f\frac{c+u}{c-u}`, S`f\frac{c+u+w}{c-u-w}`, S`f\frac{(c+w)(c-w+u)}{(c+w-u)(c-w)}`] },
  },
  "pumping-up-a-tyre": {
    "a.pressure": { right: [S`p_0+\frac{np_0v}{V}`, S`\frac{p_0(V+nv)}{V}`], wrong: [S`p_0\frac{nv}{V}`, S`p_0\left(1+\frac{V}{nv}\right)`, S`p_0\left(1+\frac{v}{V}\right)^n`] },
    "b.pressure": { right: [S`\frac{p_0(v+v_c)}{v_c}`, S`p_0+\frac{p_0v}{v_c}`], wrong: [S`p_0\frac{v}{v_c}`, S`p_0\frac{v_c}{v+v_c}`, S`p_0\left(1+\frac{v_c}{v}\right)`] },
    "c.strokes": { right: ["36", "36.0"], wrong: ["30", "35", "37", "35.9"] },
  },
};

test("check B: a second route to each answer is marked correct and the usual mistakes are refused", () => {
  let parts = 0;
  for (const [problem, forms] of Object.entries(secondRoute)) {
    const definition = definitions.get(`arena-${problem}`);
    assert.ok(definition, problem);
    assert.deepEqual(Object.keys(forms), definition.parts.map((item) => item.id), problem);
    for (const [id, { right, wrong }] of Object.entries(forms)) {
      const key = part(problem, id);
      for (const answer of right) assert.equal(checkArchivePart(key, answer, definition.problemId).status, "correct", `${problem} ${id}: ${answer}`);
      for (const answer of wrong) assert.equal(checkArchivePart(key, answer, definition.problemId).status, "incorrect", `${problem} ${id}: ${answer}`);
      parts++;
    }
  }
  // The option problem is checked option by option in its own test.
  assert.equal(parts + definitions.get(optionProblem)!.parts.length, [...definitions.values()].reduce((sum, item) => sum + item.parts.length, 0));
});
