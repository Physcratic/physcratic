import assert from "node:assert/strict";
import test from "node:test";
import { canonicalUnit, compareNumericUnits, NUMERIC_UNITS } from "./numeric-units";
import { evaluateNumericAnswer } from "./authored-numeric-grading";
import { normalizeNumericUnits } from "./authored-grading-contracts";
import { ACCEPTED, REJECTED, UNREAD } from "./numeric-units.cases";

// The rule before this change, kept here as the oracle for "only ever accepts more".
const listed = new Set<string>(["", ...NUMERIC_UNITS]);
function before(keyUnits: string, answerUnits: string) {
  const e = normalizeNumericUnits(keyUnits), a = normalizeNumericUnits(answerUnits);
  if (!listed.has(e)) return a === e ? null : "units-mismatch";
  if (!listed.has(a)) return "units-unsupported";
  return e === a ? null : "units-mismatch";
}
const answer = (units: string) => ({ kind: "numeric", value: 2, units });
const key = (units: string) => ({ kind: "numeric", value: 2, units, absTol: 0, relTol: 0 });

test("the same unit spelled another way is graded, both ways round", () => {
  for (const [k, s] of ACCEPTED) {
    assert.deepEqual(compareNumericUnits(k, s), { ok: true }, `${k} | ${s}`);
    assert.deepEqual(compareNumericUnits(s, k), { ok: true }, `${s} | ${k}`);
    assert.deepEqual(evaluateNumericAnswer(answer(s), key(k)), { status: "correct", reason: "within-tolerance" }, `${k} | ${s}`);
    assert.deepEqual(evaluateNumericAnswer({ ...answer(s), value: 3 }, key(k)), { status: "incorrect", reason: "outside-tolerance" }, `${k} | ${s}`);
  }
});

test("capitals, prefixes and different units still need review, with the reason of before", () => {
  for (const [k, s, reason] of REJECTED) {
    assert.deepEqual(compareNumericUnits(k, s), { ok: false, reason }, `${k} | ${s}`);
    assert.equal(before(k, s), reason, `the old rule agrees for ${k} | ${s}`);
    assert.deepEqual(evaluateNumericAnswer(answer(s), key(k)), { status: "needs-review", reason }, `${k} | ${s}`);
  }
});

test("a label that cannot be read falls back to the exact match", () => {
  for (const [label, why] of UNREAD) {
    assert.equal(canonicalUnit(label), null, `${JSON.stringify(label)}: ${why}`);
    assert.deepEqual(compareNumericUnits(label, label), { ok: true }, `same label ${JSON.stringify(label)}`);
    assert.deepEqual(compareNumericUnits(label, `${label}x`), { ok: false, reason: "units-mismatch" });
    assert.deepEqual(compareNumericUnits("m", label), { ok: false, reason: "units-unsupported" });
  }
  // kg/m s is not read as kg/(m s), so it does not match it, and only the same label does.
  assert.deepEqual(compareNumericUnits("kg/(m s)", "kg/m s"), { ok: false, reason: "units-mismatch" });
  assert.deepEqual(compareNumericUnits("kg/m s", "kg/m s"), { ok: true });
});

test("blank and 1 mean no unit, and nothing else does", () => {
  for (const blank of ["", " ", "1", " 1 "]) {
    assert.equal(canonicalUnit(blank), "");
    for (const other of ["m", "m/m", "1/s", "1*m", "s^0"]) assert.equal(compareNumericUnits(blank, other).ok, false, `${blank} | ${other}`);
  }
});

test("the rule only ever accepts more than before, and keeps the reason of before otherwise", () => {
  const labels = [...new Set([...NUMERIC_UNITS, "", "1", ...ACCEPTED.flat(), ...REJECTED.flatMap(([a, b]) => [a, b]), ...UNREAD.map(([l]) => l)])];
  for (const k of labels)
    for (const s of labels) {
      const old = before(k, s), now = compareNumericUnits(k, s);
      if (old === null) assert.deepEqual(now, { ok: true }, `${k} | ${s}`);
      else if (!now.ok) assert.equal(now.reason, old, `${k} | ${s}`);
      else assert.equal(canonicalUnit(k), canonicalUnit(s), `newly accepted only by spelling: ${k} | ${s}`);
    }
});

test("archive numeric checks are unchanged: they pass no unit on either side", () => {
  assert.deepEqual(compareNumericUnits("", ""), { ok: true });
});
