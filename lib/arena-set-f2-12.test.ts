import assert from "node:assert/strict";
import test from "node:test";
import katex from "katex";
import { checkArchivePart } from "./archive-grading";
import { publicArchiveMetadata } from "./archive-grading/catalog";
import type { ArchiveDefinition, ArchiveKeyPart } from "./archive-grading/definitions";
import { keys12 } from "./archive-grading/source-12";
import { readExpression, SymbolTable } from "./answer-reader";
import { arenaProblemSchema } from "./arena-schema";
import { arenaSeeds } from "./arena/sources";
import { source12 } from "./arena/source-12";
import { findBannedWords, findCopyProblems } from "./copy-rules";
import { physicsTags, physicsTopicLabels } from "./physics-taxonomy";

// Arena set F2, batch 12: five original problems. The source file is not wired into lib/arena/sources.ts yet, so this
// test builds the grading definitions from keys12 itself. Three kinds of test, as in lib/arena-beginner.test.ts:
// 1. Shape and copy: parts, hints, titles, tags, ratings, the option problem and the house copy rules.
// 2. Check A, numerical: every key is recomputed by time stepping, a scan, ray tracing or a shooting solve that does
//    not use the algebra of the worked solution, and has to agree with the key.
// 3. Check B, second derivation: a form reached by another route is marked correct by the site's own checker, and
//    the usual mistakes are refused. For the option problem every option number is tried.
const seeds = source12;
const S = String.raw;

/** The proposed ratings, for the integrator to copy into the owner ratings. */
const proposedRatings: Record<string, number> = {
  "arena-parcel-from-a-rising-drone": 550,
  "arena-lens-mirror-and-pool": 700,
  "arena-light-through-a-lens-twice": 800,
  "arena-coin-on-a-speeding-turntable": 975,
  "arena-light-and-heavy-strings-joined": 1250,
};
const optionProblem = "arena-lens-mirror-and-pool";

const definition = (id: string): ArchiveDefinition => {
  const seed = seeds.find((item) => item.id === id);
  const parts = keys12[id];
  assert.ok(seed && parts, id);
  return { problemId: id, keyVersion: 1, content: JSON.stringify(seed), parts: parts.map((item) => ({ ...item, sourceReference: `Physcratic worked solution, ${id} § ${item.sourcePart}` })) };
};
const part = (problem: string, id: string): ArchiveKeyPart => {
  const found = keys12[`arena-${problem}`]?.find((item) => item.id === id);
  assert.ok(found, `${problem} ${id}`);
  return found;
};
/** The key's value: the target of a number part, or the reference expression at the given symbol values. */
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
/** A root of a function that changes sign between the two ends, by halving. */
function root(f: (x: number) => number, low: number, high: number): number {
  let a = low, b = high;
  const rising = f(b) > f(a);
  for (let i = 0; i < 200; i++) {
    const mid = (a + b) / 2;
    if ((f(mid) > 0) === rising) b = mid; else a = mid;
  }
  return (a + b) / 2;
}
const letters = (text: string) => [...text.matchAll(/^## \(([a-z])\)$/gm)].map((match) => match[1]);
/** The statement text under one part heading. */
const section = (text: string, letter: string) => text.split(/^## \([a-z]\)$/m)[letters(text).indexOf(letter) + 1] ?? "";
/** The numbered options of one part, in order. */
const options = (text: string) => [...text.matchAll(/^\((\d)\) (.+)$/gm)].map((match) => ({ number: Number(match[1]), text: match[2] }));

test("shape: five problems, two optics, two mechanics and one waves, with parts, keys and hints that line up", () => {
  assert.equal(seeds.length, 5);
  assert.deepEqual(seeds.reduce<Record<string, number>>((count, seed) => ({ ...count, [seed.topic]: (count[seed.topic] ?? 0) + 1 }), {}), { Mechanics: 2, Optics: 2, Waves: 1 });
  const tagLabels = new Set(physicsTags.map((tag) => tag.label));
  for (const seed of seeds) {
    arenaProblemSchema.parse({ ...seed, importedOn: seed.importedOn });
    assert.equal(seed.importedOn, "2026-12-08", seed.id);
    assert.match(seed.id, /^arena-[a-z]+(?:-[a-z]+)*$/);
    assert.ok((physicsTopicLabels as readonly string[]).includes(seed.topic), seed.id);
    for (const tag of seed.tags) assert.ok(tagLabels.has(tag), `${seed.id}: tag ${tag} is in the taxonomy`);
    const parts = letters(seed.statement);
    if (seed.id === optionProblem) assert.ok(parts.length >= 3 && parts.length <= 5, seed.id);
    else assert.ok(parts.length === 2 || parts.length === 3, `${seed.id}: 2 or 3 parts`);
    assert.deepEqual(letters(seed.solution), parts, `${seed.id}: solution parts`);
    assert.deepEqual(keys12[seed.id].map((item) => item.sourcePart), parts, `${seed.id}: one answer box for each part`);
    assert.ok(keys12[seed.id].every((item) => item.kind === "expression" || item.kind === "numeric"), `${seed.id}: every key is machine checkable`);
    assert.deepEqual(Object.keys(seed.hints ?? {}), parts, `${seed.id}: hints for each part`);
    for (const letter of parts) {
      const hints = seed.hints![letter];
      assert.equal(hints.length, 3, `${seed.id} (${letter})`);
      assert.equal(new Set(hints).size, 3, `${seed.id} (${letter}): hints differ`);
      assert.ok(hints.every((hint) => hint.length >= 20), `${seed.id} (${letter}): hint length`);
      assert.match(section(seed.solution, letter), /\$\$\\boxed\{[\s\S]+\}\$\$\s*/, `${seed.id} (${letter}): boxed result`);
    }
    const words = seed.title.split(/\s+/);
    assert.ok(words.length >= 2 && words.length <= 5, `${seed.id}: title length`);
    assert.doesNotMatch(seed.title, /:|^The\b/, `${seed.id}: plain title`);
    assert.equal(seed.original, true, seed.id);
    assert.equal(seed.statementFile, undefined, seed.id);
    assert.equal(seed.solutionFile, undefined, seed.id);
    assert.doesNotMatch(seed.statement + seed.solution, /!\[|\.pdf|\.svg|\.png/i, `${seed.id}: no figures in this pilot`);
    // The answer panel reads the public metadata, so it has to pass the contract schema, the no-unit option parts included.
    assert.doesNotThrow(() => publicArchiveMetadata(definition(seed.id)), seed.id);
  }
  assert.deepEqual(Object.keys(keys12).sort(), seeds.map((seed) => seed.id).sort());
  // Ids, titles and summaries are new across the whole catalogue, and no summary repeats another.
  const others = arenaSeeds.filter((seed) => !seeds.some((mine) => mine.id === seed.id));
  for (const seed of seeds) {
    assert.ok(!others.some((other) => other.id === seed.id || other.title === seed.title || other.summary === seed.summary), seed.id);
  }
  assert.equal(new Set(seeds.map((seed) => seed.summary)).size, seeds.length);
});

test("shape: proposed ratings are multiples of 25 from 500 to 1300, about three in five at 800 or below", () => {
  assert.deepEqual(Object.keys(proposedRatings).sort(), seeds.map((seed) => seed.id).sort());
  for (const [id, rating] of Object.entries(proposedRatings)) assert.ok(rating >= 500 && rating <= 1300 && rating % 25 === 0, id);
  const low = Object.values(proposedRatings).filter((rating) => rating <= 800).length;
  assert.equal(low, 3);
  assert.ok(proposedRatings[optionProblem] >= 600 && proposedRatings[optionProblem] <= 1100);
  assert.ok(Math.max(...Object.values(proposedRatings)) - Math.min(...Object.values(proposedRatings)) >= 600, "spread across the range");
});

test("shape: exactly one option problem, with 3 to 5 options a part, exact no-unit keys and the right option never the longest", () => {
  const withOptions = seeds.filter((seed) => options(seed.statement).length > 0);
  assert.deepEqual(withOptions.map((seed) => seed.id), [optionProblem]);
  const seed = withOptions[0];
  for (const letter of letters(seed.statement)) {
    const listed = options(section(seed.statement, letter));
    assert.ok(listed.length >= 3 && listed.length <= 5, `(${letter}) option count`);
    assert.deepEqual(listed.map((item) => item.number), listed.map((_, index) => index + 1), `(${letter}) options numbered from 1`);
    const key = part("lens-mirror-and-pool", `${letter}.option`);
    assert.equal(key.kind, "numeric");
    if (key.kind !== "numeric") continue;
    assert.equal(key.unit, "");
    assert.equal(key.absTol, 0);
    assert.equal(key.relTol, 0);
    assert.ok(Number.isInteger(key.target) && key.target >= 1 && key.target <= listed.length, `(${letter}) key is an option`);
    const right = listed[key.target - 1].text.length;
    assert.ok(listed.some((item) => item.number !== key.target && item.text.length > right), `(${letter}) right option is not the longest`);
    // The solution says why each wrong option fails, by number.
    for (const item of listed) if (item.number !== key.target) assert.match(section(seed.solution, letter), new RegExp(`Option \\(${item.number}\\)|Options[^.]*\\(${item.number}\\)`), `(${letter}) explains option ${item.number}`);
  }
  // The answers are not all the same option number.
  assert.ok(new Set(keys12[optionProblem].map((key) => (key.kind === "numeric" ? key.target : 0))).size >= 3);
});

test("copy: rules from lib/copy-rules.ts, no separator glyphs, curly apostrophes, British spelling, Western names", () => {
  for (const seed of seeds) {
    const keyText = keys12[seed.id].flatMap((key) => [key.label, key.help]);
    const prose = [seed.title, seed.summary, seed.statement, seed.solution, ...Object.values(seed.hints ?? {}).flat(), ...keyText];
    for (const text of prose) {
      assert.deepEqual(findCopyProblems(text), [], `${seed.id}: ${text.slice(0, 60)}`);
      assert.deepEqual(findBannedWords(text), [], `${seed.id}: ${text.slice(0, 60)}`);
      const outsideMaths = text.replace(/\$\$[\s\S]*?\$\$/g, " ");
      assert.doesNotMatch(text, /[·•‧∙⋅]/, `${seed.id}: separator glyph`);
      assert.doesNotMatch(outsideMaths, /\|/, `${seed.id}: bar as a separator`);
      assert.doesNotMatch(outsideMaths, /'/, `${seed.id}: straight apostrophe`);
      assert.doesNotMatch(outsideMaths, /\b(color|center|centered|meter|meters|liter|behavior|fiber|gray|analyze|toward)\b/i, `${seed.id}: American spelling`);
    }
    assert.ok(seed.summary.length >= 20, seed.id);
    // The only people named are Bob and Jeff, and both are he.
    const all = prose.join("\n");
    const names = new Set([...all.matchAll(/\b(Bob|Jeff)\b/g)].map((match) => match[1]));
    assert.ok(names.size <= 1, `${seed.id}: one named person a problem`);
    assert.doesNotMatch(all, /\b(she|her|hers|herself|Ayu)\b/i, seed.id);
  }
});

test("copy: every display maths block renders in strict KaTeX and the delimiters pair up", () => {
  for (const seed of seeds) {
    const texts = [seed.statement, seed.solution, ...Object.values(seed.hints ?? {}).flat()];
    for (const text of texts) {
      const matches = [...text.matchAll(/\$\$([\s\S]*?)\$\$/g)];
      assert.equal((text.match(/\$/g) ?? []).length, matches.length * 4, `${seed.id}: unmatched delimiter`);
      for (const match of matches) assert.doesNotThrow(() => katex.renderToString(match[1], { displayMode: true, throwOnError: true, trust: false, strict: "error" }), `${seed.id}: ${match[1]}`);
    }
  }
});

test("check A: Parcel from a Rising Drone, stepping the parcel in time", () => {
  const fall = (u: number, h: number, g: number) => {
    const dt = 1e-6;
    let y = h, v = u, t = 0;
    while (y > 0) { v -= g * dt; y += v * dt; t += dt; }
    return { t, speed: Math.abs(v) };
  };
  const given = fall(5.5, 15, 9.8);
  close(given.t, keyValue("parcel-from-a-rising-drone", "b.time"), 1e-4, "b");
  close(given.speed, keyValue("parcel-from-a-rising-drone", "c.speed"), 1e-4, "c");
  for (const [u, h, g] of [[3.1, 7.4, 9.8], [12, 2, 1.6], [0.4, 40, 9.81]]) {
    close(fall(u, h, g).t, keyValue("parcel-from-a-rising-drone", "a.time", { u, h, g }), 1e-4, "a");
  }
  // The given answers to 2 significant figures still pass the key's tolerance.
  assert.equal(checkArchivePart(part("parcel-from-a-rising-drone", "b.time"), "2.4").status, "correct");
  assert.equal(checkArchivePart(part("parcel-from-a-rising-drone", "c.speed"), "18").status, "correct");
});

test("check A: Coin on a Speeding Turntable, the acceleration from finite differences of the coin’s path", () => {
  /** The coin's acceleration at time t, from second differences of its position on the circle. */
  const acceleration = (r: number, alpha: number, t: number) => {
    const at = (time: number) => { const angle = 0.5 * alpha * time * time; return [r * Math.cos(angle), r * Math.sin(angle)]; };
    const h = 1e-4, [x0, y0] = at(t - h), [x1, y1] = at(t), [x2, y2] = at(t + h);
    return Math.hypot((x2 - 2 * x1 + x0) / (h * h), (y2 - 2 * y1 + y0) / (h * h));
  };
  /** The first time friction is not enough, found by stepping forward and then halving. */
  const slip = (mu: number, g: number, r: number, alpha: number) => {
    let t = 0;
    while (acceleration(r, alpha, t) < mu * g) t += 1e-3;
    return root((time) => acceleration(r, alpha, time) - mu * g, Math.max(0, t - 1e-3), t);
  };
  close(slip(0.25, 9.8, 0.2, 8), keyValue("coin-on-a-speeding-turntable", "b.time"), 1e-4, "b");
  for (const [mu, g, r, alpha] of [[0.3, 9.8, 0.15, 3], [0.5, 9.5, 0.25, 1.2], [0.22, 9.81, 0.12, 0.7]]) {
    close(slip(mu, g, r, alpha), keyValue("coin-on-a-speeding-turntable", "a.time", { [S`\mu`]: mu, g, r, [S`\alpha`]: alpha }), 1e-4, "a");
  }
  for (const [mu, g, r, omega] of [[0.3, 9.8, 0.15, 1.5], [0.45, 9.6, 0.28, 1.1]]) {
    // The angular speed at the moment of slipping falls as alpha grows. Find the alpha that makes it omega.
    const best = root((alpha) => alpha * slip(mu, g, r, alpha) - omega, 0.05, 0.999 * mu * g / r);
    close(best, keyValue("coin-on-a-speeding-turntable", "c.acceleration", { [S`\mu`]: mu, g, r, [S`\omega_0`]: omega }), 1e-3, "c");
  }
});

/** Ray transfer through the lens and mirror, with the mirror unfolded. Heights stay the same way up in the unfolding. */
const lensMirror = (u: number, f: number, d: number) => {
  type M = [number, number, number, number];
  const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3]];
  const go = (x: number): M => [1, x, 0, 1], lens: M = [1, 0, -1 / f, 1];
  const system = [go(u), lens, go(d), go(d), lens].reduce<M>((total, step) => mul(step, total), [1, 0, 0, 1]);
  // After a further distance s the height no longer depends on the starting angle: B + s D = 0.
  const s = -system[1] / system[3];
  return { s, magnification: system[0] + s * system[2] };
};

test("check A: Light Through a Lens Twice, ray transfer matrices with the mirror unfolded", () => {
  const traced = lensMirror(30, 20, 50);
  close(traced.s, keyValue("light-through-a-lens-twice", "a.distance"), 1e-9, "a");
  close(traced.magnification, keyValue("light-through-a-lens-twice", "b.magnification"), 1e-9, "b");
  for (const [u, f] of [[30, 20], [4.5, 1.6], [7, 2.5]]) {
    // Scan the mirror distance for places where the final image lands on the object, then halve each bracket.
    const miss = (d: number) => lensMirror(u, f, d).s - u;
    const found: number[] = [];
    let before = miss(1.01 * f);
    for (let d = 1.01 * f + 0.001 * f; d < 20 * u; d += 0.001 * f) {
      const here = miss(d);
      if (Math.sign(here) !== Math.sign(before) && Math.abs(here - before) < u) found.push(root(miss, d - 0.001 * f, d));
      before = here;
    }
    assert.equal(found.length, 1, `one mirror position for u=${u}, f=${f}: ${found}`);
    close(found[0], keyValue("light-through-a-lens-twice", "c.distance", { u, f }), 1e-6, "c");
  }
});

/** Shooting along the string: y'' = -(ω² μ(x) / T) y from y = 0 at the left end, by RK4. */
const shoot = (omega: number, T: number, mu: number, L: number, steps = 4000) => {
  const density = (x: number) => (x < L / 2 ? mu : 4 * mu);
  const h = L / steps, shape: number[] = [0];
  let y = 0, p = 1;
  for (let i = 0; i < steps; i++) {
    // Each step lies wholly on one half, since L/2 is a grid point. Evaluate the density at the step's middle.
    const k = (omega * omega * density((i + 0.5) * h)) / T;
    const f = (yy: number, pp: number) => [pp, -k * yy];
    const [a1, b1] = f(y, p), [a2, b2] = f(y + (h / 2) * a1, p + (h / 2) * b1), [a3, b3] = f(y + (h / 2) * a2, p + (h / 2) * b2), [a4, b4] = f(y + h * a3, p + h * b3);
    y += (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4); p += (h / 6) * (b1 + 2 * b2 + 2 * b3 + b4);
    shape.push(y);
  }
  return shape;
};
/** The standing wave frequencies in order, from the sign changes of the far-end displacement. */
const modes = (T: number, mu: number, L: number, count: number) => {
  const found: number[] = [];
  const end = (omega: number) => shoot(omega, T, mu, L, 800).at(-1)!;
  const step = 0.02 * Math.sqrt(T / mu) / L;
  let omega = step, before = end(omega);
  while (found.length < count) {
    const here = end(omega + step);
    if (Math.sign(here) !== Math.sign(before)) found.push(root((w) => shoot(w, T, mu, L).at(-1)!, omega, omega + step));
    omega += step; before = here;
  }
  return found;
};

test("check A: Light and Heavy Strings Joined, shooting along the string for its standing waves", () => {
  const [T, mu, L] = [50, 0.002, 1.2];
  const omegas = modes(T, mu, L, 6);
  close(omegas[0] / (2 * Math.PI), keyValue("light-and-heavy-strings-joined", "b.frequency"), 1e-4, "b");
  // The fundamental's shape: largest displacement on each half.
  const shape = shoot(omegas[0], T, mu, L), half = shape.length >> 1;
  const light = Math.max(...shape.slice(0, half + 1).map(Math.abs)), heavy = Math.max(...shape.slice(half).map(Math.abs));
  close(light / heavy, keyValue("light-and-heavy-strings-joined", "c.ratio"), 1e-4, "c");
  // The lowest mode with the knot at rest, for a few strings.
  for (const [t, m, l] of [[50, 0.002, 1.2], [80, 0.0035, 0.65], [12, 0.0011, 2.1]]) {
    const knotStill = modes(t, m, l, 6).find((w) => { const y = shoot(w, t, m, l); return Math.abs(y[y.length >> 1]) < 1e-5 * Math.max(...y.map(Math.abs)); });
    assert.ok(knotStill, "a mode with the knot at rest");
    close(knotStill / (2 * Math.PI), keyValue("light-and-heavy-strings-joined", "a.frequency", { T: t, [S`\mu`]: m, L: l }), 1e-4, "a");
  }
});

test("check A: Lens, Mirror and Pool, each option worked out by tracing rays or stepping in time", () => {
  const key = (letter: string) => keyValue("lens-mirror-and-pool", `${letter}.option`);
  // (a) Trace the tip (+0.02) and the base (-0.02) of the flame. The card blocks every ray that meets the top half of
  // the lens, so only rays through the lower half reach the screen. The option follows from what the trace shows.
  {
    const f = 0.1, u = 0.3, v = 1 / (1 / f - 1 / u), aperture = 0.025, rays = 201;
    const heights = Array.from({ length: rays }, (_, i) => -aperture + (2 * aperture * i) / (rays - 1));
    /** Where a ray from an object point at height y, through the lens at height h, meets the screen. */
    const hit = (y: number, h: number) => h + ((h - y) / u - h / f) * v;
    /** The arrival points on the screen of the rays from one object point that get past a blocker. */
    const trace = (y: number, blocked: (y: number, h: number) => boolean) => heights.filter((h) => !blocked(y, h)).map((h) => hit(y, h));
    const spread = (list: number[]) => (list.length ? Math.max(...list) - Math.min(...list) : 0);
    /** The option number the trace points to, numbered as in the statement. */
    const classify = (blocked: (y: number, h: number) => boolean) => {
      const tip = trace(0.02, blocked), base = trace(-0.02, blocked);
      const tipShown = tip.length > 0, baseShown = base.length > 0;
      // The image is upside down, so a missing point is in the top half of the image when its image lies above the axis.
      const missingTop = (y: number) => hit(y, 0) > 0;
      if (!tipShown || !baseShown) return missingTop(!tipShown ? 0.02 : -0.02) ? 1 : 3;
      const sharp = spread(tip) < 1e-12 && spread(base) < 1e-12;
      if (!sharp) return 4;
      const kept = (tip.length + base.length) / (2 * rays);
      const dimmer = kept > 0.4 && kept < 0.6;
      return dimmer ? 2 : 0;
    };
    assert.equal(classify((_, h) => h > 0), key("a"), "the card over the top half of the lens");
    // Controls, so the classifier is known to reach the other options. No card leaves the image unchanged. A card at the
    // flame that hides its tip removes the bottom of the upside down image, and one that hides its base removes the top.
    assert.equal(classify(() => false), 0);
    assert.equal(classify((y) => y > 0), 3);
    assert.equal(classify((y) => y < 0), 1);
  }
  // (b) A thin biconvex lens traced with Snell's law at both curved faces, in air and in water.
  {
    const glass = 1.5, R = 0.1, y = 1e-4;
    /** Where a ray parallel to the axis at height y crosses the axis, for a lens in a medium of index n. */
    const focus = (n: number) => {
      // First face, centre at +R. The ray meets it at height y. Normal angle asin(y/R).
      const normal1 = Math.asin(y / R), inside = Math.asin((n / glass) * Math.sin(normal1));
      const slope = -(normal1 - inside);
      // Second face, centre at -R, so its outward normal at height y points up and along the axis. Thin lens, so the
      // ray leaves at the same height.
      const normal2 = Math.asin(y / R), incidence = slope - normal2;
      const out = Math.asin((glass / n) * Math.sin(incidence)) + normal2;
      return -y / Math.tan(out);
    };
    const ratio = focus(1.33) / focus(1);
    close(focus(1), 0.1, 1e-3, "this lens has f = 10 cm in air");
    const shown = ratio > 1 ? 4 : ratio < 0 ? 3 : Math.abs(ratio - 1) < 1e-3 ? 1 : 2;
    assert.equal(shown, key("b"));
  }
  // (c) Step Bob towards the mirror and keep his image as far behind it as he is in front.
  {
    let bob = -3, t = 0;
    const gap = () => Math.abs(-bob - bob);
    const start = gap();
    while (t < 2) { bob += 0.6 * 1e-4; t += 1e-4; }
    const speed = (start - gap()) / t;
    const listed = [1.2, 0.6, 0.3, 0];
    assert.equal(listed.indexOf(listed.reduce((best, value) => (Math.abs(value - speed) < Math.abs(best - speed) ? value : best))) + 1, key("c"));
  }
  // (d) Trace a ray from the coin at a small angle, refract it at the surface and trace it back down.
  {
    const n = 4 / 3, depth = 2, theta = 1e-4;
    const across = depth * Math.tan(theta), phi = Math.asin(n * Math.sin(theta));
    const seen = across / Math.tan(phi);
    const listed = [2.7, 2.0, 1.5, 1.0];
    assert.equal(listed.indexOf(listed.reduce((best, value) => (Math.abs(value - seen) < Math.abs(best - seen) ? value : best))) + 1, key("d"));
  }
});

// Check B. `right` holds forms from a second route and other ways a student may type the answer. `wrong` holds the
// usual mistakes. For the option problem every option number is tried and only the keyed one passes.
const secondRoute: Record<string, Record<string, { right: string[]; wrong: string[] }>> = {
  "parcel-from-a-rising-drone": {
    "a.time": { right: [S`\frac{u}{g}+\sqrt{\frac{u^2}{g^2}+\frac{2h}{g}}`, "(u+sqrt(u^2+2*g*h))/g"], wrong: [S`\sqrt{\frac{2h}{g}}`, S`\frac{-u+\sqrt{u^2+2gh}}{g}`, S`\frac{u+\sqrt{u^2+gh}}{g}`] },
    "b.time": { right: ["2.4", "2.40", "2.399"], wrong: ["1.7", "1.3", "4.8"] },
    "c.speed": { right: ["18", "18.0", "18.01"], wrong: ["17", "12.5", "23.5"] },
  },
  "coin-on-a-speeding-turntable": {
    "a.time": { right: [S`\left(\frac{\mu^2g^2-r^2\alpha^2}{r^2\alpha^4}\right)^{1/4}`, "((mu*g/r)^2-alpha^2)^(1/4)/alpha"], wrong: [S`\frac{1}{\alpha}\sqrt{\frac{\mu g}{r}}`, S`\frac{1}{\alpha}\left(\frac{\mu^2g^2}{r^2}+\alpha^2\right)^{1/4}`, S`\left(\frac{\mu^2g^2}{r^2}-\alpha^2\right)^{1/4}`] },
    "b.time": { right: ["0.38", "0.381", ".38"], wrong: ["0.44", "0.19", "3.0"] },
    "c.acceleration": { right: [S`\frac{1}{r}\sqrt{\mu^2g^2-r^2\omega_0^4}`, "sqrt((mu*g/r)^2-omega_0^4)"], wrong: [S`\frac{\mu g}{r}`, S`\frac{\mu g}{r}-\omega_0^2`, S`\sqrt{\frac{\mu^2g^2}{r^2}+\omega_0^4}`] },
  },
  "light-through-a-lens-twice": {
    "a.distance": { right: ["40", "40.0"], wrong: ["60", "10", "20"] },
    "b.magnification": { right: ["2", "+2", "2.0"], wrong: ["-2", "1", "-1"] },
    "c.distance": { right: [S`\frac{1}{\frac{1}{f}-\frac{1}{u}}`, "u*f/(u-f)"], wrong: [S`\frac{uf}{2(u-f)}`, S`\frac{uf}{u+f}`, "2f"] },
  },
  "light-and-heavy-strings-joined": {
    "a.frequency": { right: [S`\frac{2}{L}\sqrt{\frac{T}{4\mu}}`, "sqrt(T/mu)/L"], wrong: [S`\frac{1}{2L}\sqrt{\frac{T}{\mu}}`, S`\frac{1}{L}\sqrt{\frac{T}{4\mu}}`, S`\frac{2}{L}\sqrt{\frac{T}{\mu}}`] },
    "b.frequency": { right: ["40", "40.1", "40.07"], wrong: ["132", "33", "66", "49"] },
    "c.ratio": { right: ["0.94", "0.943", S`\frac{2\sqrt{2}}{3}`], wrong: ["1.06", "0.82", "1", "0.5"] },
  },
};

test("check B: a second route to each answer is marked correct and the usual mistakes are refused", () => {
  let parts = 0;
  for (const [problem, forms] of Object.entries(secondRoute)) {
    const id = `arena-${problem}`;
    assert.deepEqual(Object.keys(forms), keys12[id].map((item) => item.id), problem);
    for (const [partId, { right, wrong }] of Object.entries(forms)) {
      const key = part(problem, partId);
      for (const answer of right) assert.equal(checkArchivePart(key, answer, id).status, "correct", `${problem} ${partId}: ${answer}`);
      for (const answer of wrong) assert.equal(checkArchivePart(key, answer, id).status, "incorrect", `${problem} ${partId}: ${answer}`);
      parts++;
    }
  }
  assert.equal(parts, seeds.filter((seed) => seed.id !== optionProblem).reduce((sum, seed) => sum + keys12[seed.id].length, 0));
});

test("check B: in the option problem only the keyed option number passes, in every part", () => {
  const seed = seeds.find((item) => item.id === optionProblem)!;
  for (const key of keys12[optionProblem]) {
    assert.equal(key.kind, "numeric");
    if (key.kind !== "numeric") continue;
    const listed = options(section(seed.statement, key.sourcePart));
    for (const item of listed) {
      const status: string = checkArchivePart(key, String(item.number), optionProblem).status;
      assert.equal(status, item.number === key.target ? "correct" : "incorrect", `${key.id}: option ${item.number}`);
    }
    // Near misses and numbers outside the list fail too, and a spelled out decimal of the right number passes.
    for (const answer of [String(key.target + 0.5), String(key.target - 0.01), "0", String(listed.length + 1)]) assert.equal(checkArchivePart(key, answer, optionProblem).status, "incorrect", `${key.id}: ${answer}`);
    assert.equal(checkArchivePart(key, `${key.target}.0`, optionProblem).status, "correct", key.id);
  }
});
