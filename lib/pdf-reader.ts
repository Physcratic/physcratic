/** Pure page logic for components/pdf/pdf-reader.tsx. */

/** A whole page number inside 1 to pages. Unknown page count only clamps the low end. */
export function clampPage(target: number, pages: number | null): number {
  const whole = Number.isFinite(target) ? Math.trunc(target) : 1;
  const low = Math.max(1, whole);
  return pages === null ? low : Math.min(low, Math.max(1, pages));
}

/** Digits only, inside the document. Anything else is null so the reader can say what to enter. */
export function parsePageInput(text: string, pages: number | null): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (value < 1 || (pages !== null && value > pages)) return null;
  return value;
}

/** #page=12 gives 12. Anything else gives null. */
export function pageFromHash(hash: string): number | null {
  const match = /^#page=(\d{1,6})$/.exec(hash);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 1 ? value : null;
}

/** Index of the chapter that contains the page, or null before the first chapter. Chapters are in page order. */
export function chapterAt(chapters: readonly { page: number }[], page: number): number | null {
  let found: number | null = null;
  chapters.forEach((chapter, index) => { if (chapter.page <= page) found = index; });
  return found;
}
