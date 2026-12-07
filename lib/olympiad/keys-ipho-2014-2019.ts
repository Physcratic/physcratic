import "server-only";
import type { OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for IPhO 2014 to 2019, ids ipho-2014-t1 to ipho-2019-t3. Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// An entry is the plain parts array, as in keys-batch-5.ts, or { referenceNotation, parts } to show one short line
// above the boxes naming the symbols they use. Add an id here and run the build script. Nothing else needs editing.
export const iphoKeys2014to2019: Record<string, OlympiadKeyEntry> = {};
