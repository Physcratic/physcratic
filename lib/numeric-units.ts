import { normalizeNumericUnits } from "./authored-grading-contracts";

// Client-safe. The one unit rule for community number answers, used by the server grader
// (lib/authored-numeric-grading.ts) and the Studio preview (components/authoring/simple-model.ts).

/** The unit labels the checker knows. Any other label an author types is a custom unit. */
export const NUMERIC_UNITS = [
  "m", "cm", "mm", "km", "s", "ms", "kg", "g", "A", "K", "mol", "cd", "rad", "sr", "Hz", "N", "Pa", "J", "W", "C",
  "V", "F", "Ω", "S", "Wb", "T", "H", "lm", "lx", "Bq", "Gy", "Sv", "kat", "m/s", "m/s^2", "m^2", "m^3", "kg/m^3",
] as const;
const listed = new Set<string>(["", ...NUMERIC_UNITS]);
export const isListedUnit = (units: string) => listed.has(normalizeNumericUnits(units));

// Spelling only. A unit is a product of symbols with whole number powers. Symbols are compared exactly,
// capitals included, so ms is not mS and m is not M. No prefixes, no conversions, no Unicode folding.
// Multiplication: a space, *, · (U+00B7) or ⋅ (U+22C5). Division: /. Powers: ^2, ^-2, ^(-2), or superscripts ²  ⁻².
// "1/" may start a label (1/s). Parentheses group, and a group may take a power.
// A label is not read (and falls back to the exact rule) when it is ambiguous or odd: a product after a division
// at the same level (kg/m s), a symbol that cancels (m/m), a power of 0 or above 99, digits in a symbol (m2),
// anything outside these characters, or nesting deeper than 4.
const SUPERSCRIPT: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
type Token = { t: "sym"; v: string } | { t: "pow"; v: number } | { t: "*" | "/" | "^" | "(" | ")" | "one" | "num" | " "; v?: number };
type Unit = Map<string, number>;

function tokenize(label: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  while (i < label.length) {
    const c = label[i];
    if (c === " " || c === "\t" || c === "\u00a0" || c === "\u202f") {
      while (i < label.length && /[ \t\u00a0\u202f]/.test(label[i])) i++;
      out.push({ t: " " });
      continue;
    }
    if (c === "*" || c === "·" || c === "⋅") out.push({ t: "*" });
    else if (c === "/" || c === "^" || c === "(" || c === ")") out.push({ t: c });
    else if (c in SUPERSCRIPT || c === "⁻" || c === "⁺") {
      let sign = 1;
      if (c === "⁻" || c === "⁺") { sign = c === "⁻" ? -1 : 1; i++; }
      let digits = "";
      while (i < label.length && label[i] in SUPERSCRIPT) digits += SUPERSCRIPT[label[i++]];
      if (!digits) return null;
      out.push({ t: "pow", v: sign * Number(digits) });
      continue;
    } else if (c === "-" || c === "−" || c === "+" || /[0-9]/.test(c)) {
      // Digits only ever form an exponent after ^, or the 1 of a leading 1/. The parser checks where they sit.
      let sign = 1;
      if (!/[0-9]/.test(c)) { sign = c === "+" ? 1 : -1; i++; }
      let digits = "";
      while (i < label.length && /[0-9]/.test(label[i])) digits += label[i++];
      if (!digits) return null;
      out.push({ t: "num", v: sign * Number(digits) });
      continue;
    } else if (/[\p{L}°]/u.test(c)) {
      let symbol = "";
      while (i < label.length && /[\p{L}°]/u.test(label[i])) symbol += label[i++];
      out.push({ t: "sym", v: symbol });
      continue;
    } else return null;
    i++;
  }
  // A space next to an operator or a bracket is only spacing. Any other space multiplies.
  const tight = new Set(["*", "/", "^"]);
  const result: Token[] = [];
  out.forEach((token, k) => {
    if (token.t !== " ") return result.push(token);
    const before = out[k - 1], after = out[k + 1];
    if (!before || !after || tight.has(before.t) || tight.has(after.t) || before.t === "(" || after.t === ")") return;
    result.push({ t: "*" });
  });
  return result;
}

function parseUnit(label: string): Unit | null {
  if (label.length > 80) return null;
  const tokens = tokenize(label);
  if (!tokens || tokens.length === 0) return null;
  let at = 0;
  const peek = () => tokens[at];
  const add = (into: Unit, from: Unit, times: number) => {
    for (const [symbol, power] of from) into.set(symbol, (into.get(symbol) ?? 0) + power * times);
  };
  const power = (): number | null => {
    const token = peek();
    if (token?.t === "pow") { at++; return token.v; }
    if (token?.t !== "^") return 1;
    at++;
    const next = peek();
    if (next?.t === "num") { at++; return next.v ?? null; }
    const inner = tokens[at + 1];
    if (next?.t === "(" && inner?.t === "num" && tokens[at + 2]?.t === ")") { at += 3; return inner.v ?? null; }
    return null;
  };
  // factor := symbol power? | "(" product ")" power?
  const factor = (depth: number): Unit | null => {
    const token = peek();
    let base: Unit | null;
    if (token?.t === "sym") { at++; base = new Map([[token.v, 1]]); }
    else if (token?.t === "(") {
      at++;
      base = product(depth + 1);
      if (!base || peek()?.t !== ")") return null;
      at++;
    } else return null;
    const p = power();
    if (p === null || p === 0 || Math.abs(p) > 99) return null;
    const scaled: Unit = new Map();
    add(scaled, base, p);
    return scaled;
  };
  // product := ("1" "/" factor | factor) (("*" factor)* ("/" factor)*)
  const product = (depth: number): Unit | null => {
    if (depth > 4) return null;
    const unit: Unit = new Map();
    const first = peek();
    if (first?.t === "num" && first.v === 1 && tokens[at + 1]?.t === "/") {
      at += 2;
      const f = factor(depth);
      if (!f) return null;
      add(unit, f, -1);
    } else {
      const f = factor(depth);
      if (!f) return null;
      add(unit, f, 1);
    }
    let divided = first?.t === "num";
    while (peek()?.t === "*" || peek()?.t === "/") {
      const op = tokens[at++].t;
      if (op === "*" && divided) return null; // kg/m s or a/b·c reads two ways. Not read.
      if (op === "/") divided = true;
      const f = factor(depth);
      if (!f) return null;
      add(unit, f, op === "/" ? -1 : 1);
    }
    return unit;
  };
  const unit = product(0);
  if (!unit || at !== tokens.length) return null;
  for (const p of unit.values()) if (p === 0 || Math.abs(p) > 99) return null;
  return unit;
}

/** A canonical spelling (symbols in code point order with their powers), or null when the label is not read. Dimensionless is "". */
export function canonicalUnit(units: string): string | null {
  const label = normalizeNumericUnits(units);
  if (label === "") return "";
  const unit = parseUnit(label);
  if (!unit) return null;
  return [...unit.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([symbol, p]) => (p === 1 ? symbol : `${symbol}^${p}`))
    .join(" ");
}

export type UnitCheck = { ok: true } | { ok: false; reason: "units-mismatch" | "units-unsupported" };
/**
 * The unit rule. Two labels match when they are the same after trimming (blank and 1 both mean no unit),
 * or when both are read as the same product of symbols. Otherwise the earlier exact rule decides the reason:
 * a key unit from the list needs a student unit from the list ("units-unsupported"), anything else is "units-mismatch".
 */
export function compareNumericUnits(keyUnits: string, answerUnits: string): UnitCheck {
  const expected = normalizeNumericUnits(keyUnits), actual = normalizeNumericUnits(answerUnits);
  if (expected === actual) return { ok: true };
  const a = canonicalUnit(expected), b = canonicalUnit(actual);
  if (a !== null && a === b) return { ok: true };
  if (!listed.has(expected)) return { ok: false, reason: "units-mismatch" };
  if (!listed.has(actual)) return { ok: false, reason: "units-unsupported" };
  return { ok: false, reason: "units-mismatch" };
}
