/**
 * Unit entry for Problem Studio and the community answer box. Display only. Grading never reads anything here.
 *
 * The groups hold the same labels as NUMERIC_UNITS in lib/numeric-units.ts, which tests/unit-entry.test.ts checks.
 * The checker matches any standard spelling of a unit it can read, from the list or custom, capitals counting
 * (compareNumericUnits). A label it cannot read, such as kg/m s, still needs the exact spelling. The hints follow that.
 */
import { normalizeNumericUnits } from "./authored-grading-contracts";
import { canonicalUnit } from "./numeric-units";
import { displayUnit } from "./unit-display";

export type UnitOption = { label: string; name: string };
export type UnitGroup = { heading: string; units: readonly UnitOption[] };

export const UNIT_GROUPS: readonly UnitGroup[] = [
  {
    heading: "Base SI",
    units: [
      { label: "m", name: "metre" }, { label: "s", name: "second" }, { label: "kg", name: "kilogram" }, { label: "A", name: "ampere" },
      { label: "K", name: "kelvin" }, { label: "mol", name: "mole" }, { label: "cd", name: "candela" },
    ],
  },
  {
    heading: "Common derived",
    units: [
      { label: "m/s", name: "metre per second" }, { label: "m/s^2", name: "metre per second squared" }, { label: "m^2", name: "square metre" },
      { label: "m^3", name: "cubic metre" }, { label: "kg/m^3", name: "kilogram per cubic metre" }, { label: "Hz", name: "hertz" },
      { label: "N", name: "newton" }, { label: "Pa", name: "pascal" }, { label: "J", name: "joule" }, { label: "W", name: "watt" },
      { label: "C", name: "coulomb" }, { label: "V", name: "volt" }, { label: "F", name: "farad" }, { label: "Ω", name: "ohm" },
      { label: "S", name: "siemens" }, { label: "Wb", name: "weber" }, { label: "T", name: "tesla" }, { label: "H", name: "henry" },
      { label: "lm", name: "lumen" }, { label: "lx", name: "lux" }, { label: "Bq", name: "becquerel" }, { label: "Gy", name: "gray" },
      { label: "Sv", name: "sievert" }, { label: "kat", name: "katal" },
    ],
  },
  { heading: "Angle", units: [{ label: "rad", name: "radian" }, { label: "sr", name: "steradian" }] },
  {
    heading: "Other",
    units: [
      { label: "cm", name: "centimetre" }, { label: "mm", name: "millimetre" }, { label: "km", name: "kilometre" },
      { label: "ms", name: "millisecond" }, { label: "g", name: "gram" },
    ],
  },
];

const known = new Set(UNIT_GROUPS.flatMap((g) => g.units.map((u) => u.label)));

/** A label the list has, after the same trim the checker does. Empty means no unit. */
export function isListedUnit(units: string): boolean {
  const label = normalizeNumericUnits(units);
  return label !== "" && known.has(label);
}

/**
 * The suggestions for what the author typed. An exact label comes first in its group, then labels and names that start
 * with the text, then ones that contain it. Case is ignored for finding, never for the label that is saved.
 * `custom` is the typed text when the list does not have it, for the "Use ... as a custom unit" option.
 */
export function unitSuggestions(query: string): { custom: string | null; groups: UnitGroup[] } {
  const text = query.trim();
  const q = text.toLowerCase();
  const rank = (u: UnitOption) => {
    if (!q) return 0;
    if (u.label === text) return 0;
    const label = u.label.toLowerCase(), name = u.name.toLowerCase();
    if (label === q) return 1;
    if (label.startsWith(q) || name.startsWith(q)) return 2;
    if (label.includes(q) || name.includes(q)) return 3;
    return -1;
  };
  // A group with a closer match moves up, so the exact label is always the first suggestion.
  const groups = UNIT_GROUPS.map((g, at) => {
    const found = g.units
      .map((u, i) => ({ u, r: rank(u), i }))
      .filter((x) => x.r >= 0)
      .sort((a, b) => a.r - b.r || a.i - b.i);
    return { at, best: found[0]?.r ?? 9, group: { heading: g.heading, units: found.map((x) => x.u) } };
  })
    .filter((g) => g.group.units.length > 0)
    .sort((a, b) => a.best - b.best || a.at - b.at)
    .map((g) => g.group);
  // "1" means no unit to the checker, so it is never offered as a custom unit.
  return { custom: normalizeNumericUnits(text) && !known.has(text) ? text : null, groups };
}

const superscript: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const factorShape = /^([^\s^*·/()0-9⁰¹²³⁴⁵⁶⁷⁸⁹⁻][^\s^*·/()⁰¹²³⁴⁵⁶⁷⁸⁹⁻]*)(?:\^(-?\d+))?$/;

/**
 * The unit as it reads in print: m/s^2 becomes m·s⁻² and m^2 becomes m². A label this cannot read with confidence,
 * such as one with brackets or a number, is returned as displayUnit shows it, so nothing is guessed.
 * It is a preview next to the exact spelling, never a replacement for it.
 */
export function prettyUnit(units: string): string {
  const shown = displayUnit(units.trim());
  if (!shown) return "";
  // A label the checker cannot read (kg/m s reads two ways) is shown as written, so the preview never picks a reading.
  if (canonicalUnit(units) === null) return shown;
  const [top, ...bottom] = shown.split("/");
  if (bottom.some((b) => b.trim() === "") || (top.trim() === "" && bottom.length === 0)) return shown;
  const factors: { symbol: string; power: number }[] = [];
  const read = (side: string, sign: 1 | -1) => {
    for (const piece of side.trim().split(/[\s*·]+/).filter(Boolean)) {
      if (sign === 1 && piece === "1" && bottom.length > 0) continue;
      const m = factorShape.exec(piece);
      if (!m) return false;
      const power = m[2] === undefined ? 1 : Number(m[2]);
      if (power === 0) return false;
      factors.push({ symbol: m[1], power: sign * power });
    }
    return true;
  };
  if (!read(top, 1) || !bottom.every((b) => read(b, -1)) || factors.length === 0) return shown;
  return factors.map((f) => f.symbol + (f.power === 1 ? "" : [...String(f.power)].map((c) => superscript[c]).join(""))).join("·");
}

/**
 * How a unit is matched, for the hints. `other` is a second spelling the checker accepts (m s^-2 for m/s^2), or null
 * when the label has no other plain spelling. `exact` is a label the spelling rule cannot read, matched only as written.
 */
export function unitSpellings(units: string): { spelling: string; other: string | null; exact: boolean; listed: boolean } | null {
  const label = normalizeNumericUnits(units);
  if (!label) return null;
  const canonical = canonicalUnit(label);
  return { spelling: label, other: canonical && canonical !== label ? canonical : null, exact: canonical === null, listed: isListedUnit(label) };
}

/** The line under the Studio unit box once a unit is set. Empty when there is no unit. */
export function studioUnitHint(units: string): string {
  const u = unitSpellings(units);
  if (!u) return "";
  if (u.exact) return "Custom unit: students must type it exactly, capitals included";
  const example = u.other ? `${u.spelling} or ${u.other}` : u.spelling;
  return `${u.listed ? "Any" : "Custom unit: any"} standard spelling works, capitals count, for example ${example}`;
}

/**
 * The line under the student's unit box. `unit` is the public unit of the part, which is empty both when the part has
 * no unit and when the author hid it, so both show nothing.
 */
export function studentUnitHint(unit: string): { spelling: string; other: string | null; exact: boolean } | null {
  const u = unitSpellings(unit);
  return u && { spelling: u.spelling, other: u.other, exact: u.exact };
}
