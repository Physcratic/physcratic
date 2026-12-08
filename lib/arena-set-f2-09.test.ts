import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { checkArchivePart } from "./archive-grading";
import type { ArchiveKeyPart } from "./archive-grading/definitions";
import { keys09 } from "./archive-grading/source-09";
import { readExpression, SymbolTable } from "./answer-reader";
import { arenaProblemSchema } from "./arena-schema";
import { parseArenaDocument } from "./arena-document";
import { arenaSeeds } from "./arena/sources";
import { source09 } from "./arena/source-09";
import { findBannedWords, findCopyProblems } from "./copy-rules";
import { resolvePhysicsTag } from "./physics-taxonomy";

// Arena set F2, batch 09: five mechanics problems. The batch is not wired into lib/arena/sources.ts yet, so these
// tests read the seed and key files directly. Three kinds of test, as in lib/arena-beginner.test.ts:
// 1. Shape and copy: one answer box and three hints for each lettered part, the copy rules, tags that resolve.
// 2. Check A, numerical: every key is recomputed by time stepping, a scan or a root search that does not use the
//    algebra of the worked solution.
// 3. Check B, second derivation: a form reached by another route is marked correct by the site's own checker, and the
//    usual mistakes are refused. Every option number of the numbered-option problem is tried.
const seeds = source09;
const S = String.raw;

/** The ratings proposed for the integrator. They live in lib/owner-ratings.ts once wired. */
const proposedRatings: Record<string, number> = {
  "arena-crate-on-a-braking-truck": 600,
  "arena-jeff-on-a-swing": 600,
  "arena-buoy-in-still-water": 725,
  "arena-water-jet-on-a-cart": 925,
  "arena-box-pulled-towards-a-pulley": 1100,
};
/** The numbered-option problem and its correct option for each part. */
const optionProblem = "arena-jeff-on-a-swing";

const part = (problem: string, id: string): ArchiveKeyPart => {
  const found = keys09[`arena-${problem}`]?.find((item) => item.id === id);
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
/** The root of a function that changes sign once between two ends, by halving. */
function root(f: (x: number) => number, low: number, high: number): number {
  let a = low, b = high;
  const rising = f(b) > f(a);
  for (let i = 0; i < 100; i++) {
    const mid = (a + b) / 2;
    if ((f(mid) > 0) === rising) b = mid; else a = mid;
  }
  return (a + b) / 2;
}
/** Two-significant-figure rounding, as a student would type the answer. */
const twoFigures = (x: number) => Number(x.toPrecision(2));

test("shape: five mechanics problems, one answer box and three hints for each lettered part", () => {
  assert.equal(seeds.length, 5);
  assert.deepEqual(Object.keys(keys09), seeds.map((seed) => seed.id));
  for (const seed of seeds) {
    arenaProblemSchema.parse(seed);
    assert.equal(seed.topic, "Mechanics");
    assert.equal(seed.importedOn, "2026-12-08");
    assert.equal(seed.original, true);
    assert.equal(seed.statementFile, undefined);
    assert.equal(seed.solutionFile, undefined);
    assert.doesNotMatch(seed.statement, /!\[/, `${seed.id}: no figure in this pilot`);
    assert.match(seed.id, /^arena-[a-z]+(?:-[a-z]+)*$/);
    for (const tag of seed.tags) assert.ok(resolvePhysicsTag(tag), `${seed.id}: tag ${tag} resolves`);
    const words = seed.title.split(/\s+/).length;
    assert.ok(words >= 2 && words <= 5, `${seed.id}: title length`);
    assert.doesNotMatch(seed.title, /:|^The .* of /, seed.id);
    const letters = [...seed.statement.matchAll(/^## \(([a-z])\)$/gm)].map((match) => match[1]);
    const parts = keys09[seed.id];
    if (seed.id === optionProblem) assert.ok(letters.length >= 3 && letters.length <= 5, seed.id);
    else assert.ok(letters.length === 2 || letters.length === 3, `${seed.id}: 2 or 3 parts`);
    assert.deepEqual([...seed.solution.matchAll(/^## \(([a-z])\)$/gm)].map((match) => match[1]), letters, `${seed.id}: solution parts`);
    assert.deepEqual(parts.map((item) => item.sourcePart), letters, `${seed.id}: one answer box for each part`);
    assert.ok(parts.every((item) => item.kind === "expression" || item.kind === "numeric"), `${seed.id}: every key is machine checkable`);
    assert.deepEqual(Object.keys(seed.hints ?? {}), letters, `${seed.id}: hints for each part`);
    for (const letter of letters) {
      const hints = seed.hints![letter];
      assert.equal(hints.length, 3);
      assert.ok(hints.every((hint) => hint.length >= 20));
      assert.equal(new Set(hints).size, 3, `${seed.id} (${letter}): hints differ`);
    }
    // Each solution part ends in a boxed result.
    for (const section of seed.solution.split(/^## \([a-z]\)$/m).slice(1))
      assert.ok(section.includes(S`\boxed{`), `${seed.id}: each part has a boxed result`);
    const rating = proposedRatings[seed.id];
    assert.ok(rating >= 500 && rating <= 1300 && rating % 25 === 0, `${seed.id}: rating`);
    for (const key of parts) assert.ok(key.help.length > 0 && key.label.length > 0, `${seed.id} ${key.id}`);
  }
  const ratings = Object.values(proposedRatings);
  assert.equal(ratings.filter((rating) => rating <= 800).length, 3, "about 60 percent at 800 or below");
  const optionRating = proposedRatings[optionProblem];
  assert.ok(optionRating >= 600 && optionRating <= 1100);
});

test("shape: ids, titles and summaries are new across the whole catalogue", () => {
  const others = arenaSeeds.filter((seed) => !seeds.some((mine) => mine.id === seed.id));
  for (const seed of seeds) {
    assert.ok(!others.some((other) => other.id === seed.id), seed.id);
    assert.ok(!others.some((other) => other.title === seed.title), seed.title);
    assert.ok(!others.some((other) => other.summary === seed.summary), seed.summary);
  }
  assert.equal(new Set(seeds.map((seed) => seed.summary)).size, seeds.length);
});

test("copy: British spelling, curly apostrophes, no dashes, semicolons, separators or banned words", () => {
  for (const seed of seeds) {
    const keyText = keys09[seed.id].flatMap((key) => [key.label, key.help]);
    const prose = [seed.title, seed.summary, seed.statement, seed.solution, ...Object.values(seed.hints ?? {}).flat(), ...keyText];
    for (const text of prose) {
      // Maths may hold semicolons, so the prose checks run on text with the maths taken out.
      const plain = text.replace(/\$\$[\s\S]*?\$\$/g, " ");
      assert.deepEqual(findCopyProblems(plain), [], `${seed.id}: ${plain.slice(0, 80)}`);
      assert.deepEqual(findBannedWords(plain), [], `${seed.id}: ${plain.slice(0, 80)}`);
      assert.doesNotMatch(text, /[—–·•‧∙]/, seed.id);
      assert.doesNotMatch(plain, /'/, `${seed.id}: straight apostrophe`);
      assert.doesNotMatch(plain, /\b(?:color|center|meter|meters|liter|behavior|analyze|gray|toward)\b/i, `${seed.id}: American spelling`);
      assert.doesNotMatch(plain, /\b(?:Ayu|she|her|hers)\b/i, `${seed.id}: names and pronouns`);
    }
  }
});

test("maths: every display span renders in KaTeX and the delimiters pair up", () => {
  for (const seed of seeds) for (const text of [seed.statement, seed.solution, ...Object.values(seed.hints ?? {}).flat()]) {
    const spans = [...text.matchAll(/\$\$([\s\S]*?)\$\$/g)];
    assert.equal((text.match(/\$/g) ?? []).length, spans.length * 4, `${seed.id}: unmatched delimiter`);
    for (const span of spans) katex.renderToString(span[1], { displayMode: true, throwOnError: true, trust: false, strict: "error" });
  }
});

test("numbered options: four options in each part, shown as a numbered list, and the right one is not the longest", () => {
  const seed = seeds.find((item) => item.id === optionProblem)!;
  const sections = parseArenaDocument(seed.statement).filter((section) => section.heading);
  const keys = keys09[optionProblem];
  assert.equal(sections.length, keys.length);
  for (const [index, section] of sections.entries()) {
    const list = section.blocks.find((block) => block.type === "list");
    assert.ok(list && list.type === "list" && list.kind === "number", `part ${section.heading}`);
    const options = list.items.map((item) => item.join(" ").replace(/^\(\d\)\s*/, ""));
    assert.ok(options.length >= 3 && options.length <= 5);
    const key = keys[index];
    assert.equal(key.kind, "numeric");
    if (key.kind !== "numeric") continue;
    assert.equal(key.unit, "");
    assert.equal(key.absTol, 0);
    assert.equal(key.relTol, 0);
    assert.ok(Number.isInteger(key.target) && key.target >= 1 && key.target <= options.length);
    const right = options[key.target - 1].length;
    assert.ok(options.some((option, i) => i !== key.target - 1 && option.length > right), `${section.heading}: the right option is the longest`);
  }
  // The right options are not all in one place.
  assert.equal(new Set(keys.map((key) => (key.kind === "numeric" ? key.target : 0))).size, keys.length);
});

test("check A: Crate on a Braking Truck, stepping the truck and the crate with friction that sticks or slides", () => {
  const g = 9.8;
  /** Returns how far the crate ends up forward of where it started on the bed. */
  const run = (v_0: number, a: number, mu_s: number, mu_k: number) => {
    const dt = 2e-5;
    let truckX = 0, truckV = v_0, crateX = 0, crateV = v_0, stuck = true;
    for (;;) {
      const truckA = truckV > 0 ? -a : 0;
      let crateA: number;
      if (stuck) {
        // Friction needed to move with the truck, per unit mass.
        if (Math.abs(truckA) <= mu_s * g) crateA = truckA;
        else { stuck = false; crateA = -mu_k * g; }
      } else crateA = -mu_k * g * Math.sign(crateV - truckV);
      const before = crateV - truckV;
      truckV = Math.max(0, truckV + truckA * dt); truckX += truckV * dt;
      crateV = crateV + crateA * dt; crateX += crateV * dt;
      // Sliding stops when the speed of the crate relative to the bed passes through zero.
      if (!stuck && before > 0 && crateV - truckV <= 0) { crateV = truckV; stuck = true; }
      if (truckV === 0 && crateV <= 0 && stuck) break;
    }
    return crateX - truckX;
  };
  // (a) The largest deceleration with no slide, found by trying decelerations.
  const slides = (a: number) => (Math.abs(run(3, a, 0.55, 0.35)) > 1e-6 ? 1 : -1);
  close(root(slides, 0.5, 9), keyValue("crate-on-a-braking-truck", "a.deceleration", { [S`\mu_s`]: 0.55, g }), 1e-6, "a");
  close(run(11, 7.5, 0.45, 0.25), keyValue("crate-on-a-braking-truck", "b.distance", { v_0: 11, a: 7.5, [S`\mu_k`]: 0.25, g }), 1e-3, "b");
  const c = run(8, 5, 0.4, 0.3);
  close(c, keyValue("crate-on-a-braking-truck", "c.distance"), 1e-3, "c");
  assert.equal(twoFigures(c), 4.5);
});

test("check A: Jeff on a Swing, stepping the pendulum and reading off the acceleration and the rope force", () => {
  const g = 9.8, L = 2.5, m = 30, amplitude = Math.PI / 6, dt = 1e-5;
  // Step the angle with the equation of motion, and record positions so the acceleration comes from differences.
  let theta = amplitude, omega = 0, t = 0;
  const position = (angle: number) => [L * Math.sin(angle), -L * Math.cos(angle)];
  const samples: { t: number; x: number; y: number; theta: number; omega: number }[] = [];
  while (t < 6) {
    samples.push({ t, x: position(theta)[0], y: position(theta)[1], theta, omega });
    const alpha = -(g / L) * Math.sin(theta);
    omega += alpha * dt; theta += omega * dt; t += dt;
  }
  const accelerationAt = (i: number) => {
    const [p, q, r] = [samples[i - 1], samples[i], samples[i + 1]];
    return [(r.x - 2 * q.x + p.x) / (dt * dt), (r.y - 2 * q.y + p.y) / (dt * dt)];
  };
  const unit = (v: number[]) => { const size = Math.hypot(v[0], v[1]); return [v[0] / size, v[1] / size]; };
  const along = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1];
  // The lowest point: the first sample where the angle changes sign.
  const low = samples.findIndex((s, i) => i > 0 && samples[i - 1].theta > 0 && s.theta <= 0);
  const aLow = accelerationAt(low);
  const velocityLow = [samples[low + 1].x - samples[low].x, 0];
  const lowOptions = [Math.hypot(aLow[0], aLow[1]) < 0.05 * g, along(unit(aLow), [0, 1]) > 0.999, along(unit(aLow), [0, -1]) > 0.999, along(unit(aLow), unit(velocityLow)) > 0.999];
  assert.equal(lowOptions.filter(Boolean).length, 1);
  assert.equal(lowOptions.indexOf(true) + 1, keyValue("jeff-on-a-swing", "a.option"), "a");
  // The end of the arc: the first turning point after the start, where omega changes sign.
  const end = samples.findIndex((s, i) => i > low && samples[i - 1].omega < 0 && s.omega >= 0);
  const aEnd = accelerationAt(end);
  const bob = [samples[end].x, samples[end].y];
  const towardsPivot = unit([-bob[0], -bob[1]]);
  // Perpendicular to the rope, turned so that it points towards the lowest point.
  const perpendicular = unit([-bob[1], bob[0]]);
  const towardsBottom = perpendicular[0] * -bob[0] > 0 ? perpendicular : [-perpendicular[0], -perpendicular[1]];
  assert.ok(Math.abs(along(towardsBottom, towardsPivot)) < 1e-9);
  assert.ok(along(towardsBottom, [Math.sign(-bob[0]), 0]) > 0);
  const endOptions = [Math.hypot(aEnd[0], aEnd[1]) < 0.05 * g, along(unit(aEnd), [0, -1]) > 0.999, along(unit(aEnd), towardsPivot) > 0.999, along(unit(aEnd), towardsBottom) > 0.999];
  assert.equal(endOptions.filter(Boolean).length, 1);
  assert.equal(endOptions.indexOf(true) + 1, keyValue("jeff-on-a-swing", "b.option"), "b");
  // The rope force from Newton’s second law, F = m a - m g, at the lowest point on both swings.
  const lowBack = samples.findIndex((s, i) => i > end && samples[i - 1].theta < 0 && s.theta >= 0);
  for (const i of [low, lowBack]) {
    const a = accelerationAt(i);
    const pull = Math.hypot(m * a[0], m * a[1] + m * g);
    const ropeOptions = [pull > 1.01 * m * g, Math.abs(pull - m * g) < 0.01 * m * g, pull < 0.99 * m * g];
    assert.equal(ropeOptions.indexOf(true) + 1, keyValue("jeff-on-a-swing", "c.option"), "c");
  }
  // The ball leaves the hand at the end of the arc with the swing’s velocity there, then only gravity acts.
  const s0 = samples[end], s1 = samples[end + 1];
  let [x, y, vx, vy] = [s0.x, s0.y, (s1.x - s0.x) / dt, (s1.y - s0.y) / dt];
  const drop = 1.5, step = 1e-5;
  let widest = 0;
  while (y > s0.y - drop) { vy -= g * step; x += vx * step; y += vy * step; widest = Math.max(widest, Math.abs(x - s0.x)); }
  const pathOptions = [false, false, widest < 1e-3, widest >= 1e-3 && Math.sign(x - s0.x) === Math.sign(-s0.x)];
  assert.equal(pathOptions.filter(Boolean).length, 1);
  assert.equal(pathOptions.indexOf(true) + 1, keyValue("jeff-on-a-swing", "d.option"), "d");
});

test("check A: Buoy in Still Water, stepping the buoy with the buoyant force of the part under water", () => {
  const g = 9.8;
  /** Steps the buoy from a push s below rest. Returns the period from upward crossings of the rest level and the depth range. */
  const run = (m: number, rho: number, A: number, H: number, s: number) => {
    const rest = root((depth) => rho * A * g * depth - m * g, 0, H);
    let y = -s, v = 0, t = 0, last = NaN, period = NaN, deepest = rest + s, shallowest = rest + s;
    const dt = 1e-5;
    while (t < 12) {
      const depth = Math.min(H, Math.max(0, rest - y));
      const force = rho * A * g * depth - m * g;
      v += (force / m) * dt; const before = y; y += v * dt; t += dt;
      deepest = Math.max(deepest, rest - y); shallowest = Math.min(shallowest, rest - y);
      if (before < 0 && y >= 0) { if (!Number.isNaN(last)) { period = t - last; break; } last = t; }
    }
    return { period, deepest, shallowest, rest };
  };
  close(run(45, 1000, 0.05, 1.5, 0.1).period, keyValue("buoy-in-still-water", "b.period"), 1e-3, "b");
  assert.equal(twoFigures(run(45, 1000, 0.05, 1.5, 0.1).period), 1.9);
  close(run(12, 1025, 0.04, 2, 0.05).period, keyValue("buoy-in-still-water", "a.period", { m: 12, [S`\rho`]: 1025, A: 0.04, g }), 1e-3, "a");
  // (c) Find the largest push for which the part under water stays between nothing and the whole height, by halving.
  const harmonic = (s: number) => { const r = run(45, 1000, 0.05, 1.5, s); return r.deepest <= 1.5 + 1e-9 && r.shallowest >= -1e-9 ? -1 : 1; };
  close(root(harmonic, 0.01, 1.4), keyValue("buoy-in-still-water", "c.distance"), 1e-3, "c");
  // A push past the limit changes the period, so the motion is no longer simple harmonic.
  assert.ok(Math.abs(run(45, 1000, 0.05, 1.5, 0.8).period - run(45, 1000, 0.05, 1.5, 0.3).period) > 1e-3);
});

test("check A: Water Jet on a Cart, following separate parcels of water from the nozzle to the plate", () => {
  /** The mean force on a plate that moves away at speed v, from parcels that each give up their momentum on arrival. */
  const meanForce = (rho: number, A: number, u: number, v: number) => {
    const dt = 1e-4, span = 2, settle = 0.5, parcel = rho * A * u * dt;
    let impulse = 0;
    const emitted: number[] = [];
    for (let step = 0; step * dt < span; step++) {
      const t = step * dt;
      emitted.push(t);
      const plate = 1 + v * t;
      // A parcel emitted at time e is a distance u (t - e) from the nozzle. The oldest parcel arrives first.
      while (emitted.length && u * (t - emitted[0]) >= plate) {
        emitted.shift();
        // Each parcel arrives at u and leaves with the plate’s velocity along the jet.
        if (t >= settle) impulse += parcel * (u - v);
      }
    }
    return impulse / (span - settle);
  };
  close(meanForce(1000, 3e-4, 9, 2.5), keyValue("water-jet-on-a-cart", "a.force", { [S`\rho`]: 1000, A: 3e-4, u: 9, v: 2.5 }), 5e-3, "a");
  // (b) Scan the cart speed for the greatest power.
  let best = 0, bestPower = 0;
  for (let v = 0.05; v < 9; v += 0.05) { const power = meanForce(1000, 3e-4, 9, v) * v; if (power > bestPower) { bestPower = power; best = v; } }
  close(best, keyValue("water-jet-on-a-cart", "b.speed", { u: 9 }), 0.02, "b");
  // (c) Step a cart of 20 kg with the measured force, from rest, until its speed settles.
  const force = (v: number) => meanForce(1000, 2e-4, 12, v);
  const table = Array.from({ length: 121 }, (_, i) => force(i * 0.1));
  const lookup = (v: number) => { const i = Math.min(119, Math.floor(v / 0.1)), f = v / 0.1 - i; return table[i] * (1 - f) + table[i + 1] * f; };
  let v = 0;
  for (let t = 0; t < 400; t += 1e-3) v += ((lookup(v) - 4.5) / 20) * 1e-3;
  close(v, keyValue("water-jet-on-a-cart", "c.speed"), 5e-3, "c");
  assert.equal(twoFigures(v), 7.3);
});

test("check A: Box Pulled Towards a Pulley, stepping the box with the rope, normal and friction forces", () => {
  /** Steps the box from x_0 towards the point below the pulley and adds up the work of each force on the way. */
  const run = (m: number, mu: number, h: number, x_0: number, T: number, g: number) => {
    let x = x_0, v = 0, rope = 0, friction = 0;
    const dt = 2e-6;
    while (x > 0) {
      const slant = Math.hypot(x, h), pullX = -T * x / slant, pullY = T * h / slant;
      const normal = m * g - pullY;
      assert.ok(normal > 0);
      const resist = v < 0 ? mu * normal : Math.min(mu * normal, Math.abs(pullX));
      const ax = (pullX + resist) / m;
      const dx = v * dt + 0.5 * ax * dt * dt;
      rope += pullX * dx; friction += resist * dx;
      v += ax * dt; x += dx;
      assert.ok(v < 0, "the box keeps going");
    }
    return { speed: Math.abs(v), rope, friction: -friction };
  };
  const g = 9.8;
  const c = run(4, 0.5, 1.2, 3, 30, g);
  close(c.speed, keyValue("box-pulled-towards-a-pulley", "c.speed"), 2e-3, "c");
  assert.equal(twoFigures(c.speed), 4.0);
  const values = { m: 3.2, mu: 0.35, h: 0.9, x_0: 2.6, T: 21, g };
  const r = run(values.m, values.mu, values.h, values.x_0, values.T, g);
  close(r.rope, keyValue("box-pulled-towards-a-pulley", "a.work", { T: values.T, x_0: values.x_0, h: values.h }), 1e-3, "a");
  close(r.friction, keyValue("box-pulled-towards-a-pulley", "b.work", { [S`\mu`]: values.mu, m: values.m, g, T: values.T, x_0: values.x_0, h: values.h }), 1e-3, "b");
});

// Check B. `right` holds forms from a second route and other ways a student may type the answer. `wrong` holds the
// usual mistakes.
const secondRoute: Record<string, Record<string, { right: string[]; wrong: string[] }>> = {
  "crate-on-a-braking-truck": {
    "a.deceleration": { right: [S`g\mu_s`, S`\mu_s\cdot g`], wrong: [S`\frac{g}{\mu_s}`, S`2\mu_sg`, "g"] },
    "b.distance": {
      // Relative motion while the truck brakes, then the slide on the stopped bed.
      right: [S`\frac{(a-\mu_kg)v_0^2}{2a^2}+\frac{v_0^2(1-\frac{\mu_kg}{a})^2}{2\mu_kg}`, S`\frac{v_0^2(a-\mu_kg)}{2a\mu_kg}`],
      wrong: [S`\frac{(a-\mu_kg)v_0^2}{2a^2}`, S`\frac{v_0^2}{2}(\frac{1}{a}-\frac{1}{\mu_kg})`, S`v_0^2(\frac{1}{\mu_kg}-\frac{1}{a})`],
    },
    "c.distance": { right: ["4.5", "4.48", S`\frac{9}{2}`], wrong: ["2.6", "10.9", "6.4", "9.0"] },
  },
  "jeff-on-a-swing": {
    "a.option": { right: ["2", "2.0"], wrong: ["1", "3", "4"] },
    "b.option": { right: ["4"], wrong: ["1", "2", "3"] },
    "c.option": { right: ["1"], wrong: ["2", "3", "4"] },
    "d.option": { right: ["3"], wrong: ["1", "2", "4"] },
  },
  "buoy-in-still-water": {
    "a.period": { right: [S`2\pi\sqrt{\frac{m}{A\rho g}}`, S`\frac{2\pi}{\sqrt{\rho Ag/m}}`], wrong: [S`2\pi\sqrt{\frac{\rho Ag}{m}}`, S`\pi\sqrt{\frac{m}{\rho Ag}}`, S`\sqrt{\frac{m}{\rho Ag}}`] },
    "b.period": { right: ["1.9", "1.90"], wrong: ["2.5", "0.30", "3.8"] },
    "c.distance": { right: ["0.6", "0.60"], wrong: ["0.90", "1.5", "0.30"] },
  },
  "water-jet-on-a-cart": {
    "a.force": { right: [S`\rho A(v-u)^2`, S`\rho Au^2-2\rho Auv+\rho Av^2`], wrong: [S`\rho Au(u-v)`, S`\rho Au^2`, S`\rho A(u^2-v^2)`] },
    "b.speed": { right: [S`\frac{1}{3}u`, "u/3"], wrong: [S`\frac{u}{2}`, "u", S`\frac{2u}{3}`] },
    "c.speed": { right: ["7.3", "7.26"], wrong: ["4.7", "10.1", "4.0"] },
  },
  "box-pulled-towards-a-pulley": {
    "a.work": { right: [S`T\sqrt{x_0^2+h^2}-Th`, S`\frac{Tx_0^2}{\sqrt{x_0^2+h^2}+h}`], wrong: [S`Tx_0`, S`T\sqrt{x_0^2+h^2}`, S`T(x_0-h)`] },
    "b.work": {
      // The statement asks for ln. The last form is the integral of the normal force evaluated term by term, with ln(h) split off.
      right: [S`\mu mgx_0-\mu Th\ln\left(\frac{x_0}{h}+\sqrt{1+\frac{x_0^2}{h^2}}\right)`, S`\mu(mgx_0-Th(\ln(x_0+\sqrt{x_0^2+h^2})-\ln(h)))`, S`\mu mgx_0-\mu Th\ln(x_0+\sqrt{x_0^2+h^2})+\mu Th\ln(h)`],
      wrong: [S`\mu mgx_0`, S`\mu\left(mgx_0+Th\ln\left(\frac{x_0+\sqrt{x_0^2+h^2}}{h}\right)\right)`, S`\mu(mgx_0-T(\sqrt{x_0^2+h^2}-h))`],
    },
    "c.speed": { right: ["4.0", "3.99", "4"], wrong: ["1.0", "5.5", "3.3"] },
  },
};

test("check B: a second route to each answer is marked correct and the usual mistakes are refused", () => {
  let parts = 0;
  for (const [problem, forms] of Object.entries(secondRoute)) {
    const keys = keys09[`arena-${problem}`];
    assert.ok(keys, problem);
    assert.deepEqual(Object.keys(forms), keys.map((item) => item.id), problem);
    for (const [id, { right, wrong }] of Object.entries(forms)) {
      const key = part(problem, id);
      for (const answer of right) assert.equal(checkArchivePart(key, answer, `arena-${problem}`).status, "correct", `${problem} ${id}: ${answer}`);
      for (const answer of wrong) assert.equal(checkArchivePart(key, answer, `arena-${problem}`).status, "incorrect", `${problem} ${id}: ${answer}`);
      parts++;
    }
  }
  assert.equal(parts, Object.values(keys09).reduce((sum, keys) => sum + keys.length, 0));
  assert.equal(Object.keys(secondRoute).length, seeds.length);
});

test("Box Pulled Towards a Pulley asks for the answer to (b) with ln, in the statement and in the help text", () => {
  const seed = seeds.find((item) => item.id === "arena-box-pulled-towards-a-pulley")!;
  const b = seed.statement.split(/^## \(b\)$/m)[1].split(/^## \(c\)$/m)[0];
  assert.match(b, /natural logarithm ln/);
  assert.match(part("box-pulled-towards-a-pulley", "b.work").help, /natural logarithm ln/);
});

test("check B: every option number of the numbered-option problem, and only the right one passes", () => {
  const seed = seeds.find((item) => item.id === optionProblem)!;
  const sections = parseArenaDocument(seed.statement).filter((section) => section.heading);
  for (const [index, key] of keys09[optionProblem].entries()) {
    const list = sections[index].blocks.find((block) => block.type === "list");
    assert.ok(list && list.type === "list");
    const passing = list.items.map((_, i) => String(i + 1)).filter((answer) => checkArchivePart(key, answer, optionProblem).status === "correct");
    assert.equal(passing.length, 1, key.id);
    assert.equal(Number(passing[0]), key.kind === "numeric" ? key.target : NaN);
    // A near miss and a number that is not an option are refused too.
    for (const answer of [String((key.kind === "numeric" ? key.target : 0) + 0.01), "0", "5"]) assert.equal(checkArchivePart(key, answer, optionProblem).status, "incorrect", `${key.id}: ${answer}`);
  }
});
