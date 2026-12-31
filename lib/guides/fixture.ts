/**
 * Test fixture for the Guides edition page and reader. It is added only when PHYSCRATIC_GUIDES_FIXTURE is "1" and the
 * build is not on Vercel, so Production never shows it. Its slug keeps the word edition, the test name it had before the
 * series called its parts volumes. Its PDF and cover live in
 * tests/fixtures/guides/fixture-edition/, never under public/, and the browser test serves them by request routing.
 * Regenerate with node tests/fixtures/guides/make-fixture.mjs and update pages and bytes here.
 */
import type { AvailableEdition } from "./editions";

export const FIXTURE_FLAG = "PHYSCRATIC_GUIDES_FIXTURE";

/** The environment variables the Guides data reads. */
export type GuidesEnv = Readonly<Record<string, string | undefined>>;

export function guidesFixtureEnabled(env: GuidesEnv): boolean {
  if (env[FIXTURE_FLAG] !== "1") return false;
  // Any Vercel build or Production run ignores the flag.
  return !env.VERCEL && !env.VERCEL_ENV;
}

export const fixtureEdition: AvailableEdition = {
  number: 10,
  slug: "fixture-edition",
  title: "Fixture Handout",
  topics: "Test pages, chapters and an outline for the reader",
  status: "available",
  version: "v0.1",
  updated: "2026-12-21",
  pages: 150,
  bytes: 235951,
  pdf: "/guides/fixture-edition/fixture-handout-v0.1.pdf",
  cover: {
    src: "/guides/fixture-edition/cover.webp",
    alt: "Cover of the fixture handout, a pale blue page with the title Fixture Handout above a teal rule.",
    width: 1280,
    height: 1657,
  },
  summary: "A 150 page test document used to check the Guides reader. It is not a real handout.",
  chapters: [
    { title: "Introduction", page: 3 },
    { title: "Vectors", page: 12 },
    { title: "Calculus", page: 30 },
    { title: "Series and approximations", page: 55 },
    { title: "Differential equations", page: 78 },
    { title: "Complex numbers", page: 101 },
    { title: "Probability", page: 120 },
    { title: "Answers", page: 141 },
  ],
  prerequisites: ["Nothing beyond reading a PDF"],
  audience: "Automated tests of the reader.",
};
