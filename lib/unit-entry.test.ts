import assert from "node:assert/strict";
import test from "node:test";
import { UNIT_GROUPS, isListedUnit, prettyUnit, studentUnitHint, studioUnitHint, unitSuggestions } from "./unit-entry";

test("the groups are base SI, common derived, angle and other, with no label twice", () => {
  assert.deepEqual(UNIT_GROUPS.map((g) => g.heading), ["Base SI", "Common derived", "Angle", "Other"]);
  const labels = UNIT_GROUPS.flatMap((g) => g.units.map((u) => u.label));
  assert.equal(new Set(labels).size, labels.length);
});

test("prettyUnit writes powers and division the way print does", () => {
  assert.equal(prettyUnit("m/s^2"), "m·s⁻²");
  assert.equal(prettyUnit("kg/m^3"), "kg·m⁻³");
  assert.equal(prettyUnit("m^2"), "m²");
  assert.equal(prettyUnit("m/s"), "m·s⁻¹");
  assert.equal(prettyUnit("1/s"), "s⁻¹");
  assert.equal(prettyUnit("kg m^2/s"), "kg·m²·s⁻¹");
  assert.equal(prettyUnit("N*m"), "N·m");
  assert.equal(prettyUnit(String.raw`k\Omega`), "kΩ");
  assert.equal(prettyUnit("m s^-2"), "m·s⁻²");
});

test("prettyUnit leaves what it cannot read with confidence as written", () => {
  for (const unit of ["m", "Ω", "deg", "W/(m^2 K)", "10^19 J", "m/s²", "m/", "R_sun", "kg/m s"]) assert.equal(prettyUnit(unit), unit);
  assert.equal(prettyUnit("  "), "");
});

test("suggestions: a known label first, case ignored for finding, names searchable", () => {
  const all = unitSuggestions("");
  assert.equal(all.custom, null);
  assert.equal(all.groups.length, 4);
  const hz = unitSuggestions("hz");
  assert.equal(hz.custom, "hz", "a different capitalisation is a custom unit, the way the checker sees it");
  assert.equal(hz.groups[0].units[0].label, "Hz");
  const ohm = unitSuggestions("ohm");
  assert.deepEqual(ohm.groups.flatMap((g) => g.units.map((u) => u.label)), ["Ω"]);
  const m = unitSuggestions("m");
  assert.equal(m.custom, null);
  assert.equal(m.groups[0].units[0].label, "m", "the exact label leads its group");
  const custom = unitSuggestions("  furlong ");
  assert.equal(custom.custom, "furlong");
  assert.equal(custom.groups.length, 0);
  assert.equal(unitSuggestions("1").custom, null, "1 is no unit, not a custom one");
});

test("hints: any standard spelling for a unit the checker reads, exact only for one it cannot, nothing without a unit", () => {
  assert.equal(studioUnitHint(""), "");
  assert.equal(studioUnitHint("1"), "", "1 means no unit to the checker");
  assert.equal(studioUnitHint(" m/s^2 "), "Any standard spelling works, capitals count, for example m/s^2 or m s^-2");
  assert.equal(studioUnitHint("N"), "Any standard spelling works, capitals count, for example N");
  assert.equal(studioUnitHint("deg"), "Custom unit: any standard spelling works, capitals count, for example deg");
  assert.equal(studioUnitHint("J/K"), "Custom unit: any standard spelling works, capitals count, for example J/K or J K^-1");
  assert.equal(studioUnitHint("kg/m s"), "Custom unit: students must type it exactly, capitals included", "a label the rule cannot read keeps the exact match");
  assert.equal(studentUnitHint(""), null);
  assert.deepEqual(studentUnitHint("kg/m^3"), { spelling: "kg/m^3", other: "kg m^-3", exact: false });
  assert.deepEqual(studentUnitHint("Deg"), { spelling: "Deg", other: null, exact: false });
  assert.deepEqual(studentUnitHint("kg/m s"), { spelling: "kg/m s", other: null, exact: true });
  assert.equal(isListedUnit("hz"), false);
  assert.equal(isListedUnit("Hz"), true);
});
