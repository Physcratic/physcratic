import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { olympiadDefinitions } from "./olympiad/keys";
import { aphoKeys2006to2016Remaining } from "./olympiad/keys-apho-2006-2016-remaining";
import { aphoKeys2026 } from "./olympiad/keys-apho-2026";
import { euphoKeys2026 } from "./olympiad/keys-eupho-2026";
import { publicArchiveMetadata } from "./archive-grading/catalog";
import { checkArchivePart } from "./archive-grading";
import { readExpression, SymbolTable } from "./answer-reader";

// Keys for the 16 APhO and EuPhO problems that had no answer key. Each numeric target is recomputed here from the
// statement's own data, and each printed error or second official value is checked to be accepted on purpose.
const t = String.raw;
const batches = { ...aphoKeys2006to2016Remaining, ...aphoKeys2026, ...euphoKeys2026 };
const ids = Object.keys(batches);
const definition = (id: string) => olympiadDefinitions.find(d => d.problemId === id)!;
const part = (id: string, partId: string) => {
  const found = definition(id).parts.find(p => p.id === partId);
  assert.ok(found, `${id} ${partId} exists`);
  return found;
};
const status = (id: string, partId: string, answer: string) => checkArchivePart(part(id, partId), answer, id).status;
const accepts = (id: string, partId: string, answers: string[]) => { for (const a of answers) assert.equal(status(id, partId, a), "correct", `${id} ${partId} accepts ${a}`); };
const rejects = (id: string, partId: string, answers: string[]) => { for (const a of answers) assert.equal(status(id, partId, a), "incorrect", `${id} ${partId} rejects ${a}`); };
const close = (a: number, b: number, rel: number) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${a} versus ${b}`);
const target = (id: string, partId: string) => { const p = part(id, partId); assert.equal(p.kind, "numeric"); return p.kind === "numeric" ? p.target : NaN; };
function value(id: string, partId: string, inputs: Record<string, number>) {
  const p = part(id, partId);
  if (p.kind !== "expression") throw Error("Expected expression");
  return readExpression(p.canonical, new SymbolTable(p.symbols.map(s => s.latex))).evaluate(p.symbols.map(s => inputs[s.latex]));
}

test("the 16 problems are keyed once, with public metadata that matches and carries no key", () => {
  assert.deepEqual(ids.sort(), ["apho-2006-t1", "apho-2006-t3", "apho-2009-t2", "apho-2009-t3", "apho-2011-t1", "apho-2011-t3", "apho-2012-t2", "apho-2013-t2", "apho-2014-t1", "apho-2016-t2",
    "apho-2026-t1", "apho-2026-t2", "apho-2026-t3", "eupho-2026-t1", "eupho-2026-t2", "eupho-2026-t3"]);
  const fieldIds = JSON.parse(readFileSync("lib/olympiad/answer-field-ids.json", "utf8")) as string[];
  let keyed = 0, review = 0;
  for (const id of ids) {
    assert.equal(olympiadDefinitions.filter(d => d.problemId === id).length, 1, id);
    assert.ok(fieldIds.includes(id), id);
    const metadata = JSON.parse(readFileSync(`public/corpus/grading/${id}.json`, "utf8"));
    assert.deepEqual(metadata, publicArchiveMetadata(definition(id)));
    assert.doesNotMatch(JSON.stringify(metadata), /"(?:canonical|alternatives|wrong|target|absTol|relTol)"\s*:/);
    for (const p of definition(id).parts) if (p.kind === "self-review") review++; else keyed++;
  }
  assert.equal(keyed, 133);
  assert.equal(review, 27);
});

test("every key form and listed alternative is correct and every default wrong form is not", () => {
  for (const id of ids) for (const p of definition(id).parts) {
    if (p.kind === "self-review") { assert.equal(checkArchivePart(p, "anything", id).status, "self-review"); continue; }
    for (const answer of [p.canonical, ...p.alternatives]) assert.equal(checkArchivePart(p, answer, id).status, "correct", `${id} ${p.id} ${answer}`);
    for (const answer of p.wrong) assert.notEqual(checkArchivePart(p, answer, id).status, "correct", `${id} ${p.id} wrong ${answer}`);
  }
});

test("help text follows the copy rules", () => {
  for (const id of ids) for (const p of definition(id).parts) {
    const text = p.label + " " + p.help + " " + ("reason" in p ? String(p.reason) : "");
    assert.doesNotMatch(text, /[–—;·•]/, `${id} ${p.id}`);
  }
});

test("APhO 2006 numbers follow from the statement data", () => {
  const hbar = 1.05e-34, kB = 1.38e-23, m = 3.81e-26, w0 = 2 * Math.PI * 5.08e14, gamma = 2 * Math.PI * 9.8e6, n = 1e20, c = 3e8;
  const tq = hbar ** 2 * n ** (2 / 3) / (kB * m);
  close(tq, 4.52e-7, 0.01);
  // Part c asks for an order of magnitude. The other valid routes are the thermal wavelength h/sqrt(2 pi m k T)
  // and hbar/sqrt(3 m k T), and all three are accepted.
  const tqThermal = 2 * Math.PI * tq, tqRms = tq / 3;
  close(tqThermal, 2.84e-6, 0.01);
  close(tqRms, 1.5e-7, 0.01);
  accepts("apho-2006-t1", "c", [String(tq), "1e-6", "1.0e-6", String(tqThermal), String(tqRms), "2.8e-6", "1.5e-7", "5e-6", "1e-5"]);
  rejects("apho-2006-t1", "c", ["1e-4", "1e-3", "5e-8", "1e-9", "0", "-1e-6"]);
  accepts("apho-2006-t1", "d", [String((hbar * w0 / c) ** 2), "1e-54"]);
  rejects("apho-2006-t1", "d", ["1e-27", "1e-53", "2.5e-54"]);
  close(hbar * gamma / (2 * kB), 2.34e-4, 0.002);
  accepts("apho-2006-t1", "f.t", [String(hbar * gamma / (2 * kB)), "2.4e-4", "2.3e-4", "2.34e-4", "2.25e-4", "2.45e-4"]);
  rejects("apho-2006-t1", "f.t", ["2.2e-4", "2.5e-4", "4.7e-4", "1.2e-4", "2.4e-3"]);
  accepts("apho-2006-t1", "e", [t`-2\delta/\gamma`, t`2|\delta|/\gamma`, t`\gamma/(2|\delta|)`]);
  rejects("apho-2006-t1", "e", [t`\delta/\gamma`, t`2\delta/\gamma`]);
  // Compressible ocean: the exact solution K(exp(g rho_0 H/K)-1) and the official two term series both pass, the incompressible value does not.
  const z = 9.81 * 1025 * 10920 / 2.1e9;
  accepts("apho-2006-t3", "a2", [String(2.1e9 * Math.expm1(z)), String(9.81 * 1025 * 10920 * (1 + z / 2))]);
  rejects("apho-2006-t3", "a2", [String(9.81 * 1025 * 10920)]);
  const n1 = 1.5, n2 = 0.5, T = (n1 * 300 + n2 * 400) / (n1 + n2);
  assert.equal(T, 325);
  const q = n2 * 8.31 * (400 - T) + n2 * 2.5 * 8.31 * (400 - T);
  accepts("apho-2006-t3", "b3", [String(q), "1091"]);
  rejects("apho-2006-t3", "b3", ["779", "312"]);
});

test("APhO 2012 T2 keys its printed values and accepts the speeds its own formulas give", () => {
  const h = 6.63e-34, hbar = h / (2 * Math.PI), c = 3e8, G = 6.67e-11, me = 9.11e-31, mp = 1.67e-27, Ms = 2e30;
  const R = hbar ** 2 * Math.PI ** 3 / (6 * G * me * 4 ** (2 / 3)) * (3 / Math.PI) ** (7 / 3) * 2 / (Ms ** (1 / 3) * mp ** (5 / 3));
  close(R / 1e3, target("apho-2012-t2", "ii.3"), 0.01);
  close(R * (mp / Ms) ** (1 / 3), target("apho-2012-t2", "ii.4"), 0.01);
  const rsep = 2.13e-12;
  const v = h / (2 * me * rsep), vRel = h / Math.sqrt(4 * me ** 2 * rsep ** 2 + h ** 2 / c ** 2);
  accepts("apho-2012-t2", "ii.5", ["1.08e8", "1.06e8", String(v), String(vRel)]);
  rejects("apho-2012-t2", "ii.5", ["1.3e8", "1.2e8", "2e8", "3e8", "5e7"]);
  const Mc = 3 * Math.sqrt(125 * Math.PI) / (16 * mp ** 2) * (hbar * c / G) ** 1.5;
  close(Mc / Ms, target("apho-2012-t2", "ii.8"), 0.02);
  accepts("apho-2012-t2", "ii.6", [t`3\sqrt{125\pi}(\hbar c/G)^{3/2}/(16m_p^2)`, t`3\sqrt{125\pi}(hc/(2\pi G))^{3/2}/(16m_p^2)`]);
});

test("APhO 2013 T2 GPS numbers and an equivalent relativistic form", () => {
  const g = 9.78, R = 6.38e6, T = 12 * 3600, c = 3e8, day = 86400;
  const r = (g * R ** 2 * T ** 2 / (4 * Math.PI ** 2)) ** (1 / 3), v = (2 * Math.PI * g * R ** 2 / T) ** (1 / 3);
  close(r, target("apho-2013-t2", "f.1.r"), 0.005);
  close(v, target("apho-2013-t2", "f.1.v"), 0.005);
  const dg = g * R ** 2 / c ** 2 * (r - R) / (R * r) * day, ds = -0.5 * v ** 2 / c ** 2 * day;
  close(dg, target("apho-2013-t2", "f.2.g"), 0.005);
  close(ds, target("apho-2013-t2", "f.2.s"), 0.005);
  close(dg + ds, target("apho-2013-t2", "f.2.total"), 0.005);
  close(c * (dg + ds), target("apho-2013-t2", "f.3"), 0.005);
  rejects("apho-2013-t2", "f.2.s", ["7.18e-6"]);
  accepts("apho-2013-t2", "a.2", ["F t/\\sqrt{m^2c^2+F^2t^2}"]);
  // Integrate dp/dt = F with p = m v/sqrt(1-v^2/c^2) and compare with the keyed x(t).
  const F = 1.3, m = 0.7, cc = 2;
  let p = 0, x = 0;
  const dt = 1e-5;
  for (let i = 0; i < 200000; i++) { const vNow = p / Math.sqrt(m * m + p * p / (cc * cc)); x += vNow * dt + 0.5 * F * dt * dt * (m * m) / Math.pow(m * m + p * p / (cc * cc), 1.5); p += F * dt; }
  close(x, value("apho-2013-t2", "a.3", { F, m, c: cc, t: 2 }), 1e-4);
});

test("APhO 2014 T1 winds, temperature and pressure follow from the statement data", () => {
  const omegaA = 7.27e-5 * 6.37e6, rad = Math.PI / 180;
  const u = (phi: number) => omegaA * (Math.cos(-8 * rad) ** 2 / Math.cos(phi * rad) - Math.cos(phi * rad));
  close(u(28), target("apho-2014-t1", "c.p"), 0.01);
  close(u(0), target("apho-2014-t1", "c.q"), 0.01);
  close(u(-20), target("apho-2014-t1", "c.r"), 0.01);
  const Tc = (225 / 1020) ** (2 / 7) * 300;
  accepts("apho-2014-t1", "g", [String(Tc), "195"]);
  // The exact value is 220.6 and the official printed T_C of 195 K gives 1000 (195/300)^3.5 = 221.4.
  const pBPrinted = 1000 * (195 / 300) ** 3.5;
  close(pBPrinted, 221.4, 0.001);
  accepts("apho-2014-t1", "h", [String(1000 / 1020 * 225), "220", "220.6", String(pBPrinted), "221.4", "221"]);
  rejects("apho-2014-t1", "h", ["225", "230", "215", "735", "750", "2.2"]);
  accepts("apho-2014-t1", "j", [String(1 - Tc / 300), "0.35"]);
});

test("APhO 2026 T1 accepts the printed normal force and the form its own line gives, and nothing else", () => {
  // The official final line (2) drops l^2 by mistake, so the form without it is dimensionally wrong and is rejected.
  accepts("apho-2026-t1", "b.6", [t`(M_T+m_R+m_L)g-(m_L-m_R)^2gl^2/(I_1+I_2+(2m+m_L+m_R)l^2)`]);
  rejects("apho-2026-t1", "b.6", [t`(M_T+m_R+m_L)g-(m_L-m_R)^2g/(I_1+I_2+(2m+m_L+m_R)l^2)`, t`(M_T+m_R+m_L)g`, t`(M_T+m_R+m_L)g+(m_L-m_R)^2gl^2/(I_1+I_2+(2m+m_L+m_R)l^2)`]);
  accepts("apho-2026-t1", "a.1", [t`m_1g(l\cos(\theta)-b\sin(\theta))`, t`m_1g(b\sin(\theta)-l\cos(\theta))`]);
  accepts("apho-2026-t1", "a.3", [t`\arctan(\frac{(m_1-m_2)l}{(m_1+m_2)b})`]);
});

test("APhO 2026 T2 ratios follow from the official formulas", () => {
  accepts("apho-2026-t2", "c.3", ["0.14", "0.135", String(Math.exp(-2))]);
  rejects("apho-2026-t2", "c.3", [String(Math.exp(-1)), "0.5"]);
  accepts("apho-2026-t2", "d.1.a", ["0.84", "0.837"]);
  rejects("apho-2026-t2", "d.1.a", ["0.5", "0.92", "1"]);
  // Layer by layer growth at q = pi/d: amplitude sum_{n<N}(-1)^n + theta(-1)^N.
  const amplitude = (N: number, theta: number) => Array.from({ length: N }, (_, n) => (-1) ** n).reduce((a, b) => a + b, 0) + theta * (-1) ** N;
  close(amplitude(0, 0.8) ** 2 / amplitude(3, 0.6) ** 2, target("apho-2026-t2", "e.1"), 1e-12);
  accepts("apho-2026-t2", "a.4", [t`4f_0^2\cos^2(x/2)`]);
});

test("APhO 2026 T3 A.1 matches a direct integration of the forced oscillator", () => {
  const A = 1.3, delta = 0.7, f0 = 0.9, w0 = 2.1, T0 = 2 * Math.PI / w0;
  let q = A * Math.sin(delta), v = A * w0 * Math.cos(delta);
  const steps = 400000, dt = T0 / steps;
  const acc = (time: number, x: number) => (time < T0 / 2 ? f0 : -f0) - w0 * w0 * x;
  for (let i = 0; i < steps; i++) {
    const s = i * dt;
    const k1x = v, k1v = acc(s, q), k2x = v + dt * k1v / 2, k2v = acc(s + dt / 2, q + dt * k1x / 2);
    const k3x = v + dt * k2v / 2, k3v = acc(s + dt / 2, q + dt * k2x / 2), k4x = v + dt * k3v, k4v = acc(s + dt, q + dt * k3x);
    q += dt * (k1x + 2 * k2x + 2 * k3x + k4x) / 6; v += dt * (k1v + 2 * k2v + 2 * k3v + k4v) / 6;
  }
  close(q, value("apho-2026-t3", "a.1.q", { A, [t`\delta`]: delta, f_0: f0, [t`\omega_0`]: w0 }), 1e-5);
  close(v, value("apho-2026-t3", "a.1.v", { A, [t`\delta`]: delta, [t`\omega_0`]: w0 }), 1e-5);
  accepts("apho-2026-t3", "b.5", [t`\pi/\sqrt{2}`, "2.221", String(Math.SQRT2 * Math.PI / 2)]);
  rejects("apho-2026-t3", "b.5", [String(Math.PI), String(Math.PI / 2)]);
});

test("EuPhO 2026 keys the official coefficient, both signs and the printed accepted ranges", () => {
  const f = (x: number) => (Math.PI ** 2 / 4 - x * x) * Math.cos(x) - x * Math.sin(x);
  let lo = 0, hi = Math.PI / 2;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  const coefficient = 0.75 * Math.sin(lo) ** 2 * (Math.PI ** 2 / 4 - lo * lo);
  close(lo, 0.987, 0.001);
  accepts("eupho-2026-t1", "answer", [String(coefficient), "0.780", "0.78"]);
  rejects("eupho-2026-t1", "answer", ["0.75", "0.8", "1.04"]);
  accepts("eupho-2026-t2", "a", [t`4\ell^2H_0M_0/(N^2I_i)`, t`-4\ell^2H_0M_0/(N^2I_i)`, t`I_i-\sqrt{I_i^2-8\ell^2H_0M_0/N^2}`]);
  rejects("eupho-2026-t2", "a", [t`2\ell^2H_0M_0/(N^2I_i)`, t`8\ell^2H_0M_0/(N^2I_i)`]);
  const Ts = 273.15 - 78.5, dTc = 8.3 * 0.01 * 10 * Ts ** 2 / (0.044 * 6e5 * 1e5 * Math.PI * 0.01 ** 2);
  accepts("eupho-2026-t3", "a", [String(dTc * 1000), "3", "300", "120"]);
  rejects("eupho-2026-t3", "a", ["2", "400", "0.04"]);
  const Lmax = 0.01 * (1500 * 8.3 * Ts * 0.01 ** 2 * 1e-3 / (0.044 * 1e-5 ** 2 * 1e5 * 10 * 0.01 ** 2)) ** 0.25;
  accepts("eupho-2026-t3", "b", [String(Lmax), "1.7", "0.1", "10"]);
  rejects("eupho-2026-t3", "b", ["0.05", "11", "100"]);
});
