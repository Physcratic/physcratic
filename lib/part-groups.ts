/**
 * Sub-parts, read from the labels alone. A sub-part is a parent letter with a roman numeral in brackets, such as a(ii),
 * directly after its parent in the same section. Nothing is stored about the group, so a renamed label simply leaves it.
 * Problem Studio and the community problem page both read groups through this file, so they agree on what a lead-in is.
 */

const ROMAN: [number, string][] = [[40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
/** 1 to 49 as a lower case roman numeral, enough for the 50 part cap. */
export function roman(n: number): string {
  let out = "";
  for (const [value, digits] of ROMAN) while (n >= value) { out += digits; n -= value; }
  return out;
}
/** The parent label and the number of a sub-part label such as a(ii), or null for any other label. */
export function subPartOf(label: string): { parent: string; n: number } | null {
  const m = /^([a-z]\d*)\(([ivxl]+)\)$/.exec(label);
  if (!m) return null;
  for (let n = 1; n < 50; n++) if (roman(n) === m[2]) return { parent: m[1], n };
  return null;
}
/** A label a sub-part can hang from: a letter, as Add part makes them. */
export const canParent = (label: string) => /^[a-z]\d*$/.test(label);

/**
 * True when the part at `index` of one section's parts has a sub-part directly after it. Such a part is a lead-in:
 * its text introduces the sub-parts, and only the sub-parts are answered.
 */
export function leadsSubParts(parts: readonly { label: string }[], index: number): boolean {
  const head = parts[index];
  const next = parts[index + 1];
  return !!head && !!next && canParent(head.label) && subPartOf(next.label)?.parent === head.label;
}

/** What a part's answer is, as the lead-in rule reads it. Null is no answer: no key yet, or a box the author cleared. */
export type LeadInAnswer = "numeric" | "expression" | "manual" | null;
/**
 * The one lead-in rule, for Problem Studio and the community problem page. A part is a lead-in when it has a sub-part
 * directly after it and its answer is empty or manual. A part with a numeric or expression answer keeps its answer box,
 * sub-parts or not, so a typed answer is never hidden and older problems keep every box.
 */
export function isLeadInPart(parts: readonly { label: string }[], index: number, answer: LeadInAnswer): boolean {
  return (answer === null || answer === "manual") && leadsSubParts(parts, index);
}

type PublishedPart = { label: string; answerMode: "numeric" | "expression" | "manual" };
/** A lead-in on a published problem, read from its answer type. Studio publishes a lead-in as a manual part. */
export function isPublishedLeadIn(parts: readonly PublishedPart[], index: number): boolean {
  return !!parts[index] && isLeadInPart(parts, index, parts[index].answerMode);
}
/** The ids of the lead-ins in a published problem, section by section. */
export function publishedLeadIns(sections: readonly { parts: readonly (PublishedPart & { id: string })[] }[]): Set<string> {
  return new Set(sections.flatMap((s) => s.parts.filter((_, i) => isPublishedLeadIn(s.parts, i)).map((p) => p.id)));
}
