/**
 * Every release note, newest first. To announce a release, add one entry at the top. That is the whole change: the pop up, the dot on
 * the What's new link and the /changelog page all read this list.
 *
 * In intro, items and outro, **two stars** make text bold, *one star* makes it italic and [words](/path) make a link. Bold words at the
 * very start of the intro or an item are set larger. {tree} at the start of an item draws a small Christmas tree, which screen readers skip.
 */
export type Release = {
  /** Never reuse or change an id. Each browser remembers the last one it showed. The release day as YYYY-MM-DD is a good id. */
  id: string;
  /** Shown as written, DD/MM/YYYY. */
  date: string;
  title: string;
  intro: string;
  items: string[];
  outro: string;
  /** A small decoration on the pop up of this release only. Leave it out for a plain one. */
  accent?: "snow";
};

export const releases: Release[] = [
  {
    id: "2026-12-25",
    date: "25/12/2026",
    title: "waddup problem solvers 😎",
    intro: "Merry Christmas and happy new year 🎄 As a lil Christmas gift this year, here's some new stuff:",
    items: [
      "**Volume 1 of Physcratic Physics Guides** is out now ✨ Click Learn in the sidebar or head over to [physcratic.com/learn](/learn). We still highly recommend searching for more problems on related topics on your own.",
      "All IPhO, APhO and EuPhO problem archives have **answer checkers** now, *yay!* This took a lot of time to do so hope it helps all of you guys",
      "**Wayyyyy stronger servers.** We've finally hit **1000+ users** and y'all took our servers down. How amazing. So we've decided to spend a bit more money on this. Hope you guys contribute and collaborate on more problems :D",
      "Bug fixes in Problem Studio and problem solving, plus several UI tweaks",
      "{tree} **New Christmas theme!** (changeable in [Settings](/settings#appearance-settings))",
      "**Upcoming:** personal Elo, forums, way better Problem Studio UI",
    ],
    outro: "Let's start sharing more problems y'all, it's what this site is for 🔥 **Happy problem solving and go get that gold!**",
    accent: "snow",
  },
];

export const latestRelease = releases[0];
