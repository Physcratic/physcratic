import "server-only";
import type { OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for APhO 2006 to 2017, ids apho-2006-t1 to apho-2017-t3 (apho-2012-t1, apho-2012-t3 and apho-2014-t2 are already keyed in older files). Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// An entry is the plain parts array, as in keys-batch-5.ts, or { referenceNotation, parts } to show one short line
// above the boxes naming the symbols they use. Add an id here and run the build script. Nothing else needs editing.
export const aphoKeys2006to2017: Record<string, OlympiadKeyEntry> = {};
