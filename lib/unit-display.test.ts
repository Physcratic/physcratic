import assert from "node:assert/strict";
import test from "node:test";
import { displayUnit } from "./unit-display";

test("a LaTeX unit shows its symbol, not the command", () => {
  assert.equal(displayUnit(String.raw`\Omega`), "Ω");
  assert.equal(displayUnit(String.raw`k\Omega`), "kΩ");
  assert.equal(displayUnit(String.raw`\mu m`), "μm");
  assert.equal(displayUnit(String.raw`\mu\mathrm{s}`), "μs");
  assert.equal(displayUnit(String.raw`\Omega\,\mathrm{m}`), "Ω m");
  assert.equal(displayUnit(String.raw`^\circ C`), "°C");
  assert.equal(displayUnit(String.raw`^{\circ}`), "°");
  assert.equal(displayUnit(String.raw`\text{m}/\text{s}^{2}`), "m/s^2");
  assert.equal(displayUnit(String.raw`N\cdot m`), "N m");
  assert.equal(displayUnit(String.raw`\AA`), "Å");
  assert.equal(displayUnit(String.raw`\%`), "%");
});

test("a plain unit is unchanged", () => {
  for (const unit of ["", "m/s", "Ω", "kg m^2/s", "10^19 J", "μm", "°C", "m/s²", "W/(m^2 K)", "R_sun", "1/s"]) assert.equal(displayUnit(unit), unit);
});

test("an unknown command stays as written, so nothing is guessed", () => {
  assert.equal(displayUnit(String.raw`\foo m`), String.raw`\foo m`);
});

test("every unit in the Arena and Olympiad keys shows without a LaTeX command", async () => {
  // The keys are server only. The register stub lets this plain test load them.
  const { archiveDefinitions } = await import("./archive-grading/catalog");
  const { olympiadDefinitions } = await import("./olympiad/keys");
  const units = [...archiveDefinitions, ...olympiadDefinitions].flatMap((d) => d.parts.flatMap((p) => ("unit" in p && p.unit ? [p.unit] : [])));
  assert.ok(units.includes(String.raw`k\Omega`), "the voltmeter problem still writes its unit in LaTeX");
  for (const unit of units) assert.doesNotMatch(displayUnit(unit), /\\[a-zA-Z]|[{}]/, `${unit} shows as text`);
  assert.equal(displayUnit(String.raw`k\Omega`), "kΩ");
});
