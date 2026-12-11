import assert from "node:assert/strict";
import test from "node:test";
import { checkArchivePart } from "./archive-grading";
import { olympiadDefinitions } from "./olympiad/keys";

// Olympiad numeric parts whose official solution prints two variants or an official error. Each case lists answers that
// must pass (the printed value and the second value), a value between the two, and clearly wrong values.
const cases: { problem: string; part: string; accepted: string[]; between: string; wrong: string[] }[] = [
  { problem: "ipho-2022-t2", part: "a.3", accepted: ["530", "320", "321", "310", "330"], between: "425", wrong: ["300", "340", "1380", "0"] },
  { problem: "ipho-2021-t3", part: "b.2", accepted: ["-129", "129", "128.9", "-128.9"], between: "0", wrong: ["647", "518", "100", "-100"] },
  { problem: "ipho-2010-t3", part: "4b.100", accepted: ["-33.95", "-29.37"], between: "-31.66", wrong: ["29.37", "-20", "0"] },
  { problem: "ipho-2010-t3", part: "4b.150", accepted: ["-30.93", "-24.94"], between: "-27.9", wrong: ["24.94", "-15", "0"] },
  { problem: "ipho-2010-t3", part: "4b.200", accepted: ["-14.10", "-6.84"], between: "-10.5", wrong: ["6.84", "-9", "0"] },
  { problem: "ipho-2010-t3", part: "4b.250", accepted: ["15.06", "23.48"], between: "19.3", wrong: ["-23.48", "30", "0"] },
  { problem: "ipho-2010-t3", part: "4b.threshold", accepted: ["227", "225", "214", "213"], between: "220", wrong: ["200", "250", "209"] },
  { problem: "ipho-2014-t2", part: "b8.value", accepted: ["1.2e-3", "0.11", "0.108", "0.117", "0.110"], between: "0.05", wrong: ["0.12", "0.107", "0.118", "1.2", "0.0011"] },
  { problem: "ipho-2017-t2", part: "b6", accepted: ["151.64", "184.06", "184"], between: "168", wrong: ["75", "86.9", "190", "145"] },
  { problem: "apho-2017-t2", part: "d3.value", accepted: ["10.8", "2.7", "2.69"], between: "6.75", wrong: ["27", "1.08", "0"] },
  { problem: "apho-2017-t2", part: "d5", accepted: ["0.018", "0.010", "0.0104"], between: "0.014", wrong: ["0.18", "0.001", "0.0108"] },
  { problem: "apho-2017-t2", part: "d6.t2", accepted: ["0.063", "0.0068", "0.00683"], between: "0.035", wrong: ["0.63", "0.068", "0.0063"] },
  { problem: "apho-2017-t2", part: "d6.t3", accepted: ["0.016", "0.0017", "0.00171"], between: "0.009", wrong: ["0.16", "0.017", "0.0015"] },
  { problem: "apho-2017-t2", part: "d7", accepted: ["0.20", "0.13", "0.1295"], between: "0.165", wrong: ["0.121", "2.0", "0.0"] },
  { problem: "apho-2024-t3", part: "e.2", accepted: ["5.7e39", "5.67e39", "2.83e39", "2.85e39"], between: "4.2e39", wrong: ["1.8e47", "2.5e39", "6.1e39", "0"] },
  { problem: "apho-2024-t3", part: "e.1.wavelength", accepted: ["2e-6", "2.43e-3", "2.4e-3", "0.0024"], between: "1e-4", wrong: ["1.2e-3", "4e-3", "2.43", "0"] },
  { problem: "apho-2023-t3", part: "a.1.value", accepted: ["0.1", "1.0e-4", "1.005e-4"], between: "0.01", wrong: ["1e-3", "1e-5", "0.13", "0"] },
  { problem: "apho-2023-t3", part: "a.2.q0", accepted: ["170", "113", "113.2"], between: "140", wrong: ["98.7", "101", "180", "0"] },
  { problem: "apho-2023-t3", part: "a.2.pc", accepted: ["700", "330", "331"], between: "500", wrong: ["2340", "270", "820", "0"] },
  { problem: "apho-2019-t2", part: "a.6.m1", accepted: ["2.8e10", "3e10", "2.8e19", "3e19"], between: "1e15", wrong: ["2.8e16", "5.2e10", "2.8e9", "0"] },
  { problem: "apho-2019-t2", part: "a.6.m2", accepted: ["5.2e10", "5e10", "5.2e19", "5e19"], between: "1e15", wrong: ["5.2e16", "2.8e19", "5.2e9", "0"] },
];

const part = (problemId: string, partId: string) => {
  const found = olympiadDefinitions.find((definition) => definition.problemId === problemId)?.parts.find((candidate) => candidate.id === partId);
  assert.ok(found, `${problemId} ${partId} exists`);
  assert.equal(found.kind, "numeric", `${problemId} ${partId} is numeric`);
  return found;
};

for (const entry of cases) {
  test(`${entry.problem} ${entry.part} accepts both official values and rejects a value between them and wrong values`, () => {
    const key = part(entry.problem, entry.part);
    assert.equal(key.kind === "numeric" && key.alternatives.length, 1, "exactly one alternative");
    for (const answer of entry.accepted) assert.equal(checkArchivePart(key, answer, entry.problem).status, "correct", `accepts ${answer}`);
    assert.equal(checkArchivePart(key, entry.between, entry.problem).status, "incorrect", `rejects the value between, ${entry.between}`);
    for (const answer of entry.wrong) assert.equal(checkArchivePart(key, answer, entry.problem).status, "incorrect", `rejects ${answer}`);
  });
}

// APhO 2018 to 2025 parts widened to cover the unrounded official route, with no second value.
const widened: { problem: string; part: string; accepted: string[]; wrong: string[] }[] = [
  { problem: "apho-2024-t3", part: "f.2.energy", accepted: ["2.14e37", "1.93e37", "1.9e37", "2.3e37"], wrong: ["1.85e37", "2.45e37", "5e37", "0"] },
  { problem: "apho-2024-t3", part: "f.2.field", accepted: ["2.3e-7", "2.2e-7", "2.20e-7", "2.4e-7"], wrong: ["2.1e-7", "2.5e-7", "2.3e-6", "0"] },
  { problem: "apho-2022-t3", part: "e.1", accepted: ["0.093", "0.0937", "0.089", "0.097"], wrong: ["0.087", "0.099", "0.93", "0"] },
];
for (const entry of widened) {
  test(`${entry.problem} ${entry.part} accepts both official routes and rejects wrong values`, () => {
    const key = part(entry.problem, entry.part);
    assert.equal(key.kind === "numeric" && key.alternatives.length, 0, "no alternative");
    for (const answer of entry.accepted) assert.equal(checkArchivePart(key, answer, entry.problem).status, "correct", `accepts ${answer}`);
    for (const answer of entry.wrong) assert.equal(checkArchivePart(key, answer, entry.problem).status, "incorrect", `rejects ${answer}`);
  });
}

test("apho-2023-t1 e.3.h accepts the printed form and the form with n_ion, and rejects other forms", () => {
  const key = olympiadDefinitions.find((definition) => definition.problemId === "apho-2023-t1")?.parts.find((candidate) => candidate.id === "e.3.h");
  assert.ok(key && key.kind === "expression");
  const printed = String.raw`4\pi e B (S R_E)^{3/2}/(M_S\sqrt{g_0})(1+z_h)^{5/2}`;
  const withIon = String.raw`4\pi n_{ion} e B (S R_E)^{3/2}/(M_S\sqrt{g_0})(1+z_h)^{5/2}`;
  for (const answer of [printed, withIon, String.raw`\frac{4\pi n_{ion}eB(SR_E)^{3/2}(1+z_h)^{5/2}}{M_S\sqrt{g_0}}`]) assert.equal(checkArchivePart(key, answer, "apho-2023-t1").status, "correct", answer);
  for (const answer of [String.raw`2\pi n_{ion} e B (S R_E)^{3/2}/(M_S\sqrt{g_0})(1+z_h)^{5/2}`, String.raw`4\pi n_{ion}^2 e B (S R_E)^{3/2}/(M_S\sqrt{g_0})(1+z_h)^{5/2}`, String.raw`4\pi n_{ion} e B (S R_E)^{3/2}/(M_S\sqrt{g_0})(1+z_h)^{3/2}`]) assert.equal(checkArchivePart(key, answer, "apho-2023-t1").status, "incorrect", answer);
});

test("parts left alone keep no numeric alternative", () => {
  for (const partId of ["b2.direct", "b2.reflected"]) {
    const key = part("ipho-2017-t2", partId);
    assert.equal(key.kind === "numeric" && key.alternatives.length, 0, partId);
  }
  // APhO 2018 to 2025 parts that only gained a help note keep their single printed value.
  for (const [problemId, partId] of [["apho-2018-t2", "4.2.min"], ["apho-2018-t2", "4.2.max"], ["apho-2019-t2", "a.9"], ["apho-2023-t3", "b.3"]]) {
    const key = part(problemId, partId);
    assert.equal(key.kind === "numeric" && key.alternatives.length, 0, `${problemId} ${partId}`);
  }
});
