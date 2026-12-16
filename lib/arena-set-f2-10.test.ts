import assert from "node:assert/strict";
import test from "node:test";
import { checkArchivePart } from "./archive-grading";
import { publicArchiveMetadata } from "./archive-grading/catalog";
import type { ArchiveDefinition, ArchiveKeyPart } from "./archive-grading/definitions";
import { keys10 } from "./archive-grading/source-10";
import { readExpression, SymbolTable } from "./answer-reader";
import { arenaProblemSchema } from "./arena-schema";
import { arenaSeeds } from "./arena/sources";
import { source10 } from "./arena/source-10";
import { findBannedWords, findCopyProblems } from "./copy-rules";
import { resolvePhysicsTag } from "./physics-taxonomy";

// Arena set F2, batch 10. This file is not yet wired into lib/arena/sources.ts, so it builds the grading definitions
// from keys10 itself. Three kinds of test, as for set F1:
// 1. Shape and copy: one answer box and three hints for each lettered part, tags that resolve, and the copy rules.
// 2. Check A, numerical: every key is recomputed by a simulation, a scan or a numerical solve that does not use the
//    algebra of the worked solution.
// 3. Check B, second derivation: a form reached by another route is marked correct by the site's checker, and the
//    usual mistakes are refused. For the option problem every option number is tried.
const S = String.raw;

/** Proposed ratings, for the integrator to copy into the owner ratings. */
const proposedRatings: Record<string, number> = {
  "arena-heater-on-a-long-lead": 550,
  "arena-electron-and-photon-wavelengths": 650,
  "arena-a-magnet-and-a-ring": 700,
  "arena-photon-hits-a-free-electron": 900,
  "arena-sliding-rod-and-capacitor": 1050,
};
const optionProblem = "arena-a-magnet-and-a-ring";

const definitions = new Map<string, ArchiveDefinition>(source10.map((seed) => [seed.id, {
  problemId: seed.id, keyVersion: 1, content: JSON.stringify(seed),
  parts: (keys10[seed.id] ?? []).map((item) => ({ ...item, sourceReference: `Physcratic worked solution, ${seed.id} § ${item.sourcePart}` })),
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
const h = 6.63e-34, me = 9.11e-31, e = 1.6e-19, c = 3e8;

test("shape: five problems, one answer box and three hints for each lettered part", () => {
  assert.equal(source10.length, 5);
  assert.deepEqual(source10.reduce<Record<string, number>>((count, seed) => ({ ...count, [seed.topic]: (count[seed.topic] ?? 0) + 1 }), {}),
    { Electromagnetism: 3, "Modern physics": 2 });
  assert.deepEqual(Object.keys(keys10).sort(), source10.map((seed) => seed.id).sort());
  for (const seed of source10) {
    arenaProblemSchema.parse(seed);
    assert.equal(seed.importedOn, "2026-12-08", seed.id);
    assert.equal(seed.original, true, seed.id);
    assert.equal(seed.statementFile, undefined, seed.id);
    assert.equal(seed.solutionFile, undefined, seed.id);
    assert.doesNotMatch(seed.statement, /!\[/, `${seed.id}: no figures in this pilot`);
    assert.doesNotMatch(seed.id, /\d/, seed.id);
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
    // Each solution section ends in a boxed result.
    for (const section of seed.solution.split(/^## \([a-z]\)$/m).slice(1)) assert.match(section.trim(), /\$\$\\boxed\{[^\n]*\}\$\$$/, seed.id);
    const rating = proposedRatings[seed.id];
    assert.ok(rating >= 500 && rating <= 1300 && rating % 25 === 0, `${seed.id}: rating`);
    // The answer panel reads the public metadata, so it must parse, including a numeric part with no unit.
    const metadata = publicArchiveMetadata(definition);
    assert.equal(metadata.parts.length, letters.length);
  }
  const ratings = Object.values(proposedRatings);
  assert.equal(ratings.filter((rating) => rating <= 800).length, 3);
  assert.ok(proposedRatings[optionProblem] >= 600 && proposedRatings[optionProblem] <= 1100);
});

test("shape: ids, titles and summaries are new across the whole Arena", () => {
  const others = arenaSeeds.filter((seed) => !source10.some((mine) => mine.id === seed.id));
  for (const seed of source10) {
    assert.ok(!others.some((other) => other.id === seed.id), `${seed.id}: id is new`);
    assert.ok(!others.some((other) => other.title === seed.title), `${seed.id}: title is new`);
    assert.ok(!others.some((other) => other.summary === seed.summary), `${seed.id}: summary is new`);
  }
  assert.equal(new Set(source10.map((seed) => seed.summary)).size, source10.length);
});

test("copy: no banned characters, words or separators, British spelling, curly apostrophes", () => {
  for (const seed of source10) {
    const keyText = (keys10[seed.id] ?? []).flatMap((item) => [item.label, item.help]);
    const all = [seed.title, seed.summary, seed.statement, seed.solution, ...Object.values(seed.hints ?? {}).flat(), ...keyText];
    for (const text of all) {
      // Display maths may hold semicolons and primes, so check the prose with the maths taken out.
      const prose = text.replace(/\$\$[\s\S]*?\$\$/g, " ");
      assert.deepEqual(findCopyProblems(prose), [], `${seed.id}: ${prose.slice(0, 80)}`);
      assert.deepEqual(findBannedWords(prose), [], `${seed.id}: ${prose.slice(0, 80)}`);
      assert.doesNotMatch(prose, /[·•‧∙]/, `${seed.id}: separator glyph`);
      assert.doesNotMatch(prose, /'/, `${seed.id}: straight apostrophe`);
      assert.doesNotMatch(prose, /\b(color|center|meter|meters|liter|behavior|favor|analyze|aluminum|toward)\b/i, `${seed.id}: American spelling`);
      assert.doesNotMatch(text, /[—–]/, `${seed.id}: dash`);
    }
    // Names: only Bob, with he and him.
    const prose = `${seed.statement}\n${seed.solution}`;
    assert.doesNotMatch(prose, /\b(she|her|hers|Ayu)\b/i, seed.id);
  }
});

test("options: the right option is never the longest, and only its number passes the checker", () => {
  const seed = source10.find((item) => item.id === optionProblem)!;
  const sections = seed.statement.split(/^## \([a-z]\)$/m).slice(1);
  const definition = definitions.get(optionProblem)!;
  assert.equal(sections.length, definition.parts.length);
  sections.forEach((section, index) => {
    const options = [...section.matchAll(/^(\d)\. (.+)$/gm)];
    assert.ok(options.length >= 3 && options.length <= 5, `part ${index}: 3 to 5 options`);
    assert.deepEqual(options.map((match) => Number(match[1])), options.map((_, i) => i + 1));
    const key = definition.parts[index];
    assert.equal(key.kind, "numeric");
    if (key.kind !== "numeric") return;
    assert.equal(key.unit, "");
    assert.equal(key.absTol, 0);
    assert.equal(key.relTol, 0);
    const right = key.target;
    assert.ok(Number.isInteger(right) && right >= 1 && right <= options.length);
    const longest = Math.max(...options.map((match) => match[2].length));
    assert.ok(options[right - 1][2].length < longest, `part ${index}: the right option is not the longest`);
    // The wording must not give the answer away: the right option is never the only one with, or the only one
    // without, a "because" clause.
    const reasoned = options.map((match) => /\bbecause\b/.test(match[2]));
    assert.ok(reasoned.filter((value, i) => i !== right - 1 && value === reasoned[right - 1]).length > 0, `part ${index}: because clauses`);
    for (let number = 1; number <= options.length; number++)
      assert.equal(checkArchivePart(key, String(number), optionProblem).status, number === right ? "correct" : "incorrect", `part ${index} option ${number}`);
    for (const near of [right + 0.5, right - 0.001, 0, 5]) assert.equal(checkArchivePart(key, String(near), optionProblem).status, "incorrect", `part ${index}: ${near}`);
    // The solution boxes the same number.
    const solutionSection = seed.solution.split(/^## \([a-z]\)$/m)[index + 1];
    assert.match(solutionSection, new RegExp(`\\\\boxed\\{${right}\\}`));
  });
});

test("check A: Heater on a Long Lead, solving the loop for the current", () => {
  const P_0 = 2300, V_0 = 230;
  const R = root((trial) => V_0 * (V_0 / trial) - P_0, 1, 1000);
  const heaterPower = (volts: number, heater: number, lead: number) => {
    const current = root((I) => volts - I * heater - I * lead, 0, volts / heater);
    return current * current * heater;
  };
  close(heaterPower(V_0, R, 1.0) / 1000, keyValue("heater-on-a-long-lead", "b.power"), 1e-9, "b");
  close(root((lead) => heaterPower(V_0, R, lead) / heaterPower(V_0, R, 0) - 0.64, 0, 100), keyValue("heater-on-a-long-lead", "c.resistance"), 1e-9, "c");
  for (const [volts, heater, lead] of [[12, 4.7, 0.3], [230, 50, 7], [5, 1, 1]])
    close(heaterPower(volts, heater, lead), keyValue("heater-on-a-long-lead", "a.power", { V_0: volts, R: heater, r: lead }), 1e-9, "a");
});

test("check A: A Magnet and a Ring, a dipole falling through a ring of wire and a loop pulled across a strip", () => {
  // Units with μ0/4π = 1. The ring has radius 1 at z = 0. The magnet is a point dipole on the axis at height z with
  // its moment pointing down, which is north pole down. Positive current is anticlockwise seen from above.
  const N = 2000;
  const ringPoints = Array.from({ length: N }, (_, i) => {
    const angle = (2 * Math.PI * (i + 0.5)) / N;
    return { x: Math.cos(angle), y: Math.sin(angle), dx: -Math.sin(angle) * (2 * Math.PI / N), dy: Math.cos(angle) * (2 * Math.PI / N) };
  });
  const moment = -1;
  /** Flux through the ring, upward positive, from the line integral of the dipole's vector potential A = m × r / r³. */
  const flux = (z: number) => {
    let total = 0;
    for (const p of ringPoints) {
      const rz = -z, r3 = (p.x * p.x + p.y * p.y + rz * rz) ** 1.5;
      // m = moment ẑ, so m × r = moment (-r_y, r_x, 0).
      total += (moment * -p.y / r3) * p.dx + (moment * p.x / r3) * p.dy;
    }
    return total;
  };
  /** Induced current for a magnet at height z moving with vertical velocity vz, ring resistance R. */
  const current = (z: number, vz: number, R: number) => -((flux(z + 1e-5) - flux(z - 1e-5)) / 2e-5) * vz / R;
  /** Vertical force on the magnet: minus the force on the ring, I ∮ dl × B with B the dipole field at the ring. */
  const forceOnMagnet = (z: number, vz: number, R: number) => {
    const I = current(z, vz, R);
    let fz = 0;
    for (const p of ringPoints) {
      const rx = p.x, ry = p.y, rz = -z, r = Math.hypot(rx, ry, rz);
      const mDotR = moment * rz;
      const Bx = (3 * mDotR * rx / (r * r)) / r ** 3, By = (3 * mDotR * ry / (r * r)) / r ** 3;
      // (dl × B)_z = dx By - dy Bx
      fz += I * (p.dx * By - p.dy * Bx);
    }
    return -fz;
  };
  // (a) Falling towards the ring from above.
  const above = current(0.8, -1, 1);
  const level = Math.abs(current(0, -1, 1));
  let peak = 0;
  for (let z = 0.05; z < 3; z += 0.05) peak = Math.max(peak, Math.abs(current(z, -1, 1)));
  const optionA = above === 0 ? 2 : above < 0 ? 1 : level >= peak ? 4 : 3;
  assert.ok(level < 1e-3 * peak, "no current when the magnet is level with the ring");
  assert.equal(optionA, keyValue("a-magnet-and-a-ring", "a.option"), "a");
  // (b) Below the ring, moving away. Upward force on the magnet means an acceleration below g.
  const below = forceOnMagnet(-0.8, -1, 1), onTheWayIn = forceOnMagnet(0.8, -1, 1);
  assert.ok(onTheWayIn > 0, "the ring holds the magnet back on the way in");
  assert.ok(current(-0.8, -1, 1) < 0, "the current has reversed");
  const optionB = Math.abs(below) < 1e-12 ? 1 : below > 0 ? 2 : 4;
  assert.equal(optionB, keyValue("a-magnet-and-a-ring", "b.option"), "b");
  // (d) Same point and speed, half the resistance.
  const ratio = forceOnMagnet(0.6, -1, 0.5) / forceOnMagnet(0.6, -1, 1);
  const optionD = ({ 2: 1, 1: 2, 4: 3, 0.5: 4 } as Record<number, number>)[Math.round(ratio * 1000) / 1000];
  assert.equal(optionD, keyValue("a-magnet-and-a-ring", "d.option"), `d: ratio ${ratio}`);
  // (c) A square loop of side 1 pulled at speed 1 across a field strip from x = 0 to x = 3. The hand's force balances
  // the magnetic force on the two edges at right angles to the motion.
  const side = 1, width = 3, B = 1, R = 1, speed = 1;
  const overlap = (front: number) => Math.max(0, Math.min(front, width) - Math.max(front - side, 0));
  const inField = (x: number) => x >= 0 && x <= width;
  const handForce = (front: number) => {
    const I = -B * side * ((overlap(front + 1e-6) - overlap(front - 1e-6)) / 2e-6) * speed / R;
    const magnetic = (inField(front) ? I * side * B : 0) - (inField(front - side) ? I * side * B : 0);
    return -magnetic;
  };
  const stage = (from: number, to: number) => {
    const values = Array.from({ length: 50 }, (_, i) => handForce(from + ((i + 0.5) / 50) * (to - from)));
    return Math.max(...values.map(Math.abs)) < 1e-9 ? 0 : Math.sign(values[25]);
  };
  const going = stage(0, side), inside = stage(side, width), leaving = stage(width, width + side), outside = stage(-2, 0);
  let optionC = 0;
  if (going === 0 && inside === 0 && leaving === 0) optionC = 1;
  else if (going === 0 && inside !== 0 && leaving === 0) optionC = 2;
  else if (going > 0 && leaving < 0 && inside === 0) optionC = 3;
  else if (going > 0 && leaving > 0 && inside === 0 && outside === 0) optionC = 4;
  assert.equal(optionC, keyValue("a-magnet-and-a-ring", "c.option"), "c");
});

test("check A: Sliding Rod and Capacitor, stepping the rod and the circuit in time", () => {
  /** Runs the rod until the current has died away. Returns the final speed, the heat and the stored energy. */
  const run = (m: number, v_0: number, B: number, L: number, C: number, R: number) => {
    const rate = B * B * L * L / (m * R) + 1 / (R * C), dt = 2e-4 / rate;
    let v = v_0, q = 0, heat = 0;
    const derivative = (speed: number, charge: number) => {
      const I = (B * L * speed - charge / C) / R;
      return { dv: -B * L * I / m, dq: I, power: I * I * R };
    };
    for (let t = 0; t < 30 / rate; t += dt) {
      // Fourth-order Runge-Kutta for the speed, the charge and the heat together.
      const k1 = derivative(v, q);
      const k2 = derivative(v + k1.dv * dt / 2, q + k1.dq * dt / 2);
      const k3 = derivative(v + k2.dv * dt / 2, q + k2.dq * dt / 2);
      const k4 = derivative(v + k3.dv * dt, q + k3.dq * dt);
      v += (k1.dv + 2 * k2.dv + 2 * k3.dv + k4.dv) * dt / 6;
      q += (k1.dq + 2 * k2.dq + 2 * k3.dq + k4.dq) * dt / 6;
      heat += (k1.power + 2 * k2.power + 2 * k3.power + k4.power) * dt / 6;
    }
    return { v, heat, stored: q * q / (2 * C) };
  };
  for (const [m, v_0, B, L, C, R] of [[0.3, 2, 0.8, 0.5, 1.7, 0.4], [1.1, 0.7, 1.5, 0.2, 9, 3]]) {
    const values = { m, v_0, B, L, C, R };
    const result = run(m, v_0, B, L, C, R);
    close(result.v, keyValue("sliding-rod-and-capacitor", "a.speed", values), 1e-6, "a");
    close(result.heat, keyValue("sliding-rod-and-capacitor", "b.heat", values), 1e-6, "b");
    // The heat does not depend on the resistance.
    close(run(m, v_0, B, L, C, 10 * R).heat, result.heat, 1e-6, "b, ten times the resistance");
  }
  // (c) Scan the capacitance for the largest stored energy, then refine by golden section.
  let best = 0, bestC = 0;
  for (let C = 0.25; C <= 40; C += 0.25) {
    const stored = run(0.2, 1, 0.5, 0.4, C, 0.5).stored;
    if (stored > best) { best = stored; bestC = C; }
  }
  let low = bestC - 0.5, high = bestC + 0.5;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) {
    const a = high - g * (high - low), b = low + g * (high - low);
    if (run(0.2, 1, 0.5, 0.4, a, 0.5).stored > run(0.2, 1, 0.5, 0.4, b, 0.5).stored) high = b; else low = a;
  }
  close((low + high) / 2, keyValue("sliding-rod-and-capacitor", "c.capacitance"), 1e-3, "c");
});

test("check A: Electron and Photon Wavelengths, from the electron's speed", () => {
  const wavelength = (volts: number) => {
    const speed = Math.sqrt(2 * e * volts / me);
    return h / (me * speed);
  };
  close(wavelength(150) * 1e9, keyValue("electron-and-photon-wavelengths", "a.wavelength"), 1e-9, "a");
  const ratioAt = (volts: number) => (h * c / wavelength(volts)) / (e * volts);
  close(root((volts) => ratioAt(volts) - 50, 1, 1e5), keyValue("electron-and-photon-wavelengths", "c.voltage"), 1e-9, "c");
  // (b) In made-up units, the photon energy hc/λ over the kinetic energy, with λ from the speed.
  for (const [m, light, K] of [[1.3, 40, 2.2], [0.4, 7, 0.05]]) {
    const planck = 0.37, speed = Math.sqrt(2 * K / m), photon = planck * light / (planck / (m * speed));
    close(photon / K, keyValue("electron-and-photon-wavelengths", "b.ratio", { m, c: light, K }), 1e-9, "b");
  }
});

test("check A: Photon Hits a Free Electron, solving the two conservation laws numerically", () => {
  /** Scattered photon energy for straight-back scattering, from momentum and relativistic energy conservation. */
  const scattered = (E: number, mass: number, light: number) => root((Eprime) => {
    const p = (E + Eprime) / light;
    return E + mass * light * light - Eprime - Math.sqrt(p * p * light * light + mass * mass * light ** 4);
  }, 1e-9 * E, E);
  for (const [lambda, planck, mass, light] of [[2.1, 1.3, 0.7, 1.9], [0.4, 0.2, 3.1, 1.1]]) {
    const E = planck * light / lambda;
    close(planck * light / scattered(E, mass, light), keyValue("photon-hits-a-free-electron", "a.wavelength", { [S`\lambda`]: lambda, h: planck, m: mass, c: light }), 1e-9, "a");
  }
  const E = h * c / 50e-12;
  close((E - scattered(E, me, c)) / e / 1000, keyValue("photon-hits-a-free-electron", "b.energy"), 1e-9, "b");
  const share = (lambda: number) => { const energy = h * c / lambda; return (energy - scattered(energy, me, c)) / energy; };
  close(root((pm) => share(pm * 1e-12) - 1 / 3, 1, 1000), keyValue("photon-hits-a-free-electron", "c.wavelength"), 1e-9, "c");
});

const secondRoute: Record<string, Record<string, { right: string[]; wrong: string[] }>> = {
  "heater-on-a-long-lead": {
    "a.power": { right: [S`\left(\frac{V_0}{R+r}\right)^2R`, S`\frac{V_0^2}{R}\cdot\frac{R^2}{(R+r)^2}`, "V_0^2*R/(R+r)^2"], wrong: [S`\frac{V_0^2}{R+r}`, S`\frac{V_0^2R}{R+r}`, S`\frac{V_0^2r}{(R+r)^2}`, S`\frac{V_0^2}{R}`] },
    "b.power": { right: ["2.1", "2.11", "2.112"], wrong: ["2.3", "2.2", "2112", "2.0"] },
    "c.resistance": { right: ["5.75", "5.8", S`\frac{23}{4}`], wrong: ["12.9", "8.28", "23", "2.6"] },
  },
  "sliding-rod-and-capacitor": {
    "a.speed": { right: [S`\frac{v_0}{1+\frac{CB^2L^2}{m}}`, S`v_0-\frac{CB^2L^2v_0}{m+CB^2L^2}`], wrong: [S`\frac{CB^2L^2v_0}{m+CB^2L^2}`, "0", S`\frac{mv_0}{m+CBL}`, S`\frac{mv_0}{m+RCB^2L^2}`] },
    "b.heat": { right: [S`\frac{1}{2}mv_0^2-\frac{1}{2}(m+CB^2L^2)\left(\frac{mv_0}{m+CB^2L^2}\right)^2`, S`\frac{mv_0^2}{2}\cdot\frac{1}{1+\frac{m}{CB^2L^2}}`], wrong: [S`\frac{1}{2}mv_0^2`, S`\frac{1}{2}mv_0^2-\frac{1}{2}m\left(\frac{mv_0}{m+CB^2L^2}\right)^2`, S`\frac{m^2v_0^2CB^2L^2}{2(m+CB^2L^2)^2}`] },
    "c.capacitance": { right: ["5", "5.0", "5.00"], wrong: ["2.5", "10", "0.05", "1.25"] },
  },
  "electron-and-photon-wavelengths": {
    "a.wavelength": { right: ["0.10", "0.100", "0.1003"], wrong: ["1.0", "0.071", "0.14", "100"] },
    "b.ratio": { right: [S`c\sqrt{\frac{2m}{K}}`, S`\frac{c\sqrt{2mK}}{K}`, "sqrt(2*m*c^2/K)"], wrong: [S`\frac{2mc^2}{K}`, S`\sqrt{\frac{mc^2}{2K}}`, S`c\sqrt{\frac{m}{2K}}`, S`\sqrt{\frac{K}{2mc^2}}`] },
    "c.voltage": { right: ["410", "409.9", "4.1\\times10^2"], wrong: ["20500", "205", "10250", "820"] },
  },
  "photon-hits-a-free-electron": {
    "a.wavelength": { right: [S`\lambda+2\cdot\frac{h}{mc}`, S`\frac{mc\lambda+2h}{mc}`], wrong: [S`\lambda+\frac{h}{mc}`, S`\lambda-\frac{2h}{mc}`, S`\lambda`, S`\lambda+\frac{2h}{mc^2}`] },
    "b.energy": { right: ["2.2", "2.20", "2.199"], wrong: ["24.9", "22.7", "1.1", "0"] },
    "c.wavelength": { right: ["9.7", "9.70", "9.704"], wrong: ["4.85", "2.43", "7.28", "14.6"] },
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
