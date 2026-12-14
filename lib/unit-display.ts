/**
 * A part's unit as students read it. Most units are plain text such as "m/s" or "Ω", but a key can write one in LaTeX, such as
 * "k\Omega". Shown as is, that reads as raw text, so each known LaTeX command becomes its symbol. Braces around a group and
 * \mathrm or \text wrappers are dropped. An unknown command is left as written, so nothing is lost or guessed.
 * This only changes what is shown. Grading never reads the unit.
 */

const symbols: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ",
  iota: "ι", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ",
  phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  circ: "°", degree: "°", AA: "Å", angstrom: "Å", ohm: "Ω", micro: "μ", hbar: "ħ", times: "×", cdot: " ", infty: "∞",
};
/** Commands that only change the font of what follows in braces. */
const wrappers = new Set(["mathrm", "text", "textrm", "mathit", "operatorname", "unit", "si"]);
/** Spacing commands, shown as one space. */
const spaces = new Set([",", ";", ":", "!", " ", "quad", "qquad", "thinspace", "enspace"]);

export function displayUnit(unit: string): string {
  if (!unit.includes("\\") && !unit.includes("{")) return unit;
  let out = unit.replace(/\\([a-zA-Z]+|[,;:! %])\s*/g, (match, command: string) => {
    if (command === "%") return "%";
    if (spaces.has(command)) return " ";
    if (wrappers.has(command)) return "";
    const symbol = symbols[command];
    return symbol ?? match;
  });
  // ^\circ is a degree sign, not a power of one.
  out = out.replace(/\^\{?°\}?/g, "°");
  // Braces only group, so they go. m^{-2} reads as m^-2, the way the other units write a power.
  out = out.replace(/[{}]/g, "");
  return out.replace(/\s+/g, " ").trim();
}
