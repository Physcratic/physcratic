/**
 * Old volume pages that were public and have moved. Volume 2 was planned as Classical Mechanics at
 * /guides/classical-mechanics, a public preview, and came out as Mechanics I. Kept apart from editions.ts so
 * next.config.ts imports only this list. An entry stays here for good, because old links and search results keep it.
 */
export const GUIDE_SLUG_MOVES: Readonly<Record<string, string>> = {
  "classical-mechanics": "mechanics-i",
};

export function guideRedirects() {
  return Object.entries(GUIDE_SLUG_MOVES).map(([from, to]) => ({
    source: `/guides/${from}`,
    destination: `/guides/${to}`,
    permanent: true,
  }));
}
