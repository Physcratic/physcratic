import "server-only";
import type { OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for IPhO 2004 to 2013, ids ipho-2004-t1 to ipho-2013-t3 (ipho-2010-t2 and ipho-2012-t2 are already keyed in older files). Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// An entry is the plain parts array, as in keys-batch-5.ts, or { referenceNotation, parts } to show one short line
// above the boxes naming the symbols they use. Add an id here and run the build script. Nothing else needs editing.
export const iphoKeys2004to2013: Record<string, OlympiadKeyEntry> = {};
