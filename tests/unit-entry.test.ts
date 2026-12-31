// Load the server-only shim first, as pnpm test:ui runs this file without --require.
import "./server-only-register.cjs";
import assert from "node:assert/strict";
import test from "node:test";
import { UNITS, checkNumberLikeStudent, knownUnit } from "../components/authoring/simple-model";
import { UNIT_GROUPS, isListedUnit, prettyUnit, studentUnitHint, unitSuggestions } from "../lib/unit-entry";

test("the unit groups hold exactly the labels Studio and the checker know", () => {
  const grouped = UNIT_GROUPS.flatMap((g) => g.units.map((u) => u.label));
  assert.deepEqual([...grouped].sort(), [...UNITS].sort());
  for (const unit of [...UNITS, "", "1", "deg", "hz", " m "]) assert.equal(isListedUnit(unit), knownUnit(unit) && unit.trim() !== "" && unit.trim() !== "1", unit);
});

// The unit box is display only. These are the outcomes of the grader on main (with PR 653), written out so any grading change shows here.
test("grading is unchanged: standard spellings match, capitals count, and an unreadable label keeps the exact match", async () => {
  const { evaluateNumericAnswer } = await import("../lib/authored-numeric-grading");
  const key = (units: string) => ({ kind: "numeric" as const, value: 9.8, units, absTol: 0, relTol: 0.01 });
  const cases: [expected: string, typed: string, status: string, reason: string][] = [
    ["m/s^2", "m/s^2", "correct", "within-tolerance"],
    ["m/s^2", " m/s^2 ", "correct", "within-tolerance"],
    ["m/s^2", prettyUnit("m/s^2"), "correct", "within-tolerance"],
    ["m/s^2", "m s^-2", "correct", "within-tolerance"],
    ["m/s^2", "M/S^2", "needs-review", "units-unsupported"],
    ["m/s^2", "m/s", "needs-review", "units-mismatch"],
    ["m/s^2", "", "needs-review", "units-mismatch"],
    ["Hz", "hz", "needs-review", "units-unsupported"],
    ["Ω", "Ω", "correct", "within-tolerance"],
    ["deg", "deg", "correct", "within-tolerance"],
    ["deg", "Deg", "needs-review", "units-mismatch"],
    ["deg", "", "needs-review", "units-mismatch"],
    ["", "", "correct", "within-tolerance"],
    ["", "1", "correct", "within-tolerance"],
    ["", "m", "needs-review", "units-mismatch"],
    ["J/K", "J K^-1", "correct", "within-tolerance"],
    ["kg/m s", "kg/m s", "correct", "within-tolerance"],
    ["kg/m s", "kg m^-1 s^-1", "needs-review", "units-mismatch"],
  ];
  for (const [expected, typed, status, reason] of cases) {
    const server = evaluateNumericAnswer({ kind: "numeric", value: 9.8, units: typed }, key(expected));
    assert.deepEqual(server, { status, reason }, `${JSON.stringify(typed)} for ${JSON.stringify(expected)}`);
    assert.deepEqual(checkNumberLikeStudent({ value: 9.8, units: typed }, key(expected)), server, `Studio agrees on ${JSON.stringify(typed)}`);
  }
});

test("choosing a suggestion saves the list label exactly as the checker spells it", () => {
  for (const unit of UNITS) {
    const shown = unitSuggestions(unit);
    assert.equal(shown.custom, null, unit);
    assert.equal(shown.groups.flatMap((g) => g.units)[0].label, unit, `${unit} is the first suggestion`);
  }
});

test("every spelling a hint names is one the grader accepts", async () => {
  const { evaluateNumericAnswer } = await import("../lib/authored-numeric-grading");
  for (const unit of [...UNITS, "deg", "J/K", "N m", "kg m^2/s", "kg/m s"]) {
    const hint = studentUnitHint(unit)!;
    for (const typed of [hint.spelling, hint.other, prettyUnit(unit)].filter((t): t is string => Boolean(t)))
      if (typed === hint.spelling || typed === hint.other || !hint.exact)
        assert.equal(evaluateNumericAnswer({ kind: "numeric", value: 1, units: typed }, { kind: "numeric", value: 1, units: unit, absTol: 0, relTol: 0 }).status, "correct", `${typed} for ${unit}`);
  }
});
