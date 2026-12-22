/**
 * Physcratic Guides: the free PDF handout series, one record per numbered edition. To add an edition see
 * docs/guides/ADDING_AN_EDITION.md. This file and the PDF and cover under public/guides/<slug>/ are the only changes.
 */
import { fixtureEdition, guidesFixtureEnabled, type GuidesEnv } from "./fixture";

export interface GuideChapter {
  title: string;
  /** 1-based page in the PDF where the chapter starts. */
  page: number;
}

interface EditionBase {
  /** 1 to 8, the order of the series. */
  number: number;
  /** Lower case with hyphens, used in /guides/<slug> and public/guides/<slug>/. */
  slug: string;
  /** Exact title as the owner wrote it. Under 47 characters so the page title stays under 60. */
  title: string;
  /** The owner's topic line, shown on the card. */
  topics: string;
}

export interface ComingSoonEdition extends EditionBase {
  status: "coming-soon";
}

export interface AvailableEdition extends EditionBase {
  status: "available";
  /** For example "v1.0". Also part of the PDF file name. */
  version: string;
  /** ISO date (YYYY-MM-DD) of this version. */
  updated: string;
  /** Real page count of the PDF. */
  pages: number;
  /** Real size of the PDF in bytes. */
  bytes: number;
  /** Public path: /guides/<slug>/<name>-<version>.pdf */
  pdf: string;
  /** Page 1 as WebP, 1280 px wide, under 200 KB, at /guides/<slug>/cover.webp. */
  cover: { src: string; alt: string; width: number; height: number };
  /** One or two sentences, under 155 characters. Also the page description. */
  summary: string;
  chapters: GuideChapter[];
  /** What a reader should know first. Empty when the edition starts from nothing. */
  prerequisites: string[];
  /** One line. */
  audience: string;
}

export type GuideEdition = ComingSoonEdition | AvailableEdition;

/** Production data. Every edition is coming soon until the owner sends its PDF. */
export const EDITIONS: readonly GuideEdition[] = [
  {
    number: 1,
    slug: "mathematical-prerequisites",
    title: "Mathematical Prerequisites",
    topics: "Functions, trigonometry, geometry, vectors, calculus, approximations, complex numbers, differential equations",
    status: "coming-soon",
  },
  {
    number: 2,
    slug: "classical-mechanics",
    title: "Classical Mechanics",
    topics: "Kinematics, statics, dynamics, constraints, energy, momentum, rigid-body rotation, gravitation, fluids",
    status: "coming-soon",
  },
  {
    number: 3,
    slug: "oscillations-and-waves",
    title: "Oscillations and Waves",
    topics: "SHM, damping, forcing, resonance, coupled oscillators, travelling and standing waves, dispersion",
    status: "coming-soon",
  },
  {
    number: 4,
    slug: "electricity-and-magnetism",
    title: "Electricity and Magnetism",
    topics: "Electrostatics, capacitance, DC and AC circuits, magnetostatics, induction, electromagnetic fields",
    status: "coming-soon",
  },
  {
    number: 5,
    slug: "thermodynamics",
    title: "Thermodynamics",
    topics: "Kinetic theory, thermodynamic processes, heat engines, entropy, phase transitions, statistical physics",
    status: "coming-soon",
  },
  {
    number: 6,
    slug: "optics",
    title: "Optics",
    topics: "Geometrical optics, optical instruments, interference, diffraction, polarization",
    status: "coming-soon",
  },
  {
    number: 7,
    slug: "relativity-and-modern-physics",
    title: "Relativity and Modern Physics",
    topics: "Special relativity, quantum physics, atomic, nuclear and particle physics",
    status: "coming-soon",
  },
  {
    number: 8,
    slug: "experimental-physics",
    title: "Experimental Physics",
    topics: "Measurement, instrumentation, uncertainty, probability, statistics, regression, experimental design",
    status: "coming-soon",
  },
];

/** The editions this build shows. The test fixture joins only in a flagged local or CI test build, never on Vercel. */
export function guideEditions(env: GuidesEnv = process.env): readonly GuideEdition[] {
  return guidesFixtureEnabled(env) ? [...EDITIONS, fixtureEdition] : EDITIONS;
}

export function availableEditions(env: GuidesEnv = process.env): AvailableEdition[] {
  return guideEditions(env).filter((edition): edition is AvailableEdition => edition.status === "available");
}

export function findAvailableEdition(slug: string, env: GuidesEnv = process.env): AvailableEdition | undefined {
  return availableEditions(env).find((edition) => edition.slug === slug);
}

/** The lowest numbered edition that is not out yet, for the Learn hub panel. */
export function nextEdition(env: GuidesEnv = process.env): ComingSoonEdition | undefined {
  return guideEditions(env).find((edition): edition is ComingSoonEdition => edition.status === "coming-soon");
}

/** Hub page title and description. The site template adds " | Physcratic" to the title. */
export const GUIDES_TITLE = "Physcratic Guides, free physics handouts";
export const GUIDES_DESCRIPTION =
  "Free physics handouts in PDF, written in LaTeX, from the basics to IPhO level. The series comes out one numbered edition at a time.";

export function guidesPath(slug?: string): string {
  return slug ? `/guides/${slug}` : "/guides";
}

/** "236 KB" or "4.2 MB", in decimal units as file managers show them. */
export function formatBytes(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** "21 December 2026". Fixed to UTC so the server and the browser agree. */
export function formatGuideDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The page title, before the site template adds " | Physcratic". */
export function editionPageTitle(edition: GuideEdition): string {
  return `${edition.title}, Edition ${edition.number}`;
}
