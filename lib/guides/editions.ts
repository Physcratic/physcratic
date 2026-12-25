/**
 * Physcratic Physics Guides: the free PDF handout series, one record per numbered volume. The site calls each one a
 * Volume, to match the PDFs. In code a record is still an edition. To publish a volume see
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

/** Production data. A volume is coming soon until the owner sends its PDF. */
export const EDITIONS: readonly GuideEdition[] = [
  {
    number: 1,
    slug: "mathematical-prerequisites",
    title: "Mathematical Prerequisites",
    topics: "Functions, trigonometry, geometry, vectors, calculus, approximations, complex numbers, differential equations",
    status: "available",
    version: "v1.0",
    updated: "2026-12-22",
    pages: 114,
    bytes: 1222740,
    pdf: "/guides/mathematical-prerequisites/physcratic-physics-guides-volume-1-mathematical-prerequisites-v1.0.pdf",
    cover: {
      src: "/guides/mathematical-prerequisites/cover.webp",
      alt: "Cover of Physcratic Physics Guides Volume 1, Mathematical Prerequisites, black serif title on a white page with Team Physcratic below.",
      width: 1280,
      height: 1811,
    },
    summary: "The mathematics behind olympiad physics, from graphs and vectors to calculus and vector calculus, with problems and solutions in every chapter.",
    chapters: [
      { title: "Functions and Graphs", page: 6 },
      { title: "Trigonometric and Hyperbolic Functions", page: 18 },
      { title: "Geometry", page: 25 },
      { title: "Vectors and Linear Algebra", page: 33 },
      { title: "Differential Calculus", page: 41 },
      { title: "Integral Calculus", page: 48 },
      { title: "Approximation and Problem-Solving Techniques", page: 54 },
      { title: "Complex Numbers", page: 62 },
      { title: "Coordinate Systems and Vector Differentiation", page: 67 },
      { title: "Differential Equations", page: 73 },
      { title: "Multivariable Calculus", page: 85 },
      { title: "Integration over Curves, Surfaces and Volumes", page: 93 },
      { title: "Vector Calculus", page: 105 },
    ],
    prerequisites: [
      "School algebra, including quadratics, fractions and inequalities",
      "Exponentials and logarithms",
      "Elementary geometry",
    ],
    audience:
      "Students starting olympiad physics, for a first pass or for national and international preparation. No calculus or olympiad experience needed.",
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

/** Any volume, available or coming soon. Every volume has a page: an available one has the reader, a coming soon one a preview. */
export function findEdition(slug: string, env: GuidesEnv = process.env): GuideEdition | undefined {
  return guideEditions(env).find((edition) => edition.slug === slug);
}

export function findAvailableEdition(slug: string, env: GuidesEnv = process.env): AvailableEdition | undefined {
  return availableEditions(env).find((edition) => edition.slug === slug);
}

/** The lowest numbered volume that is out, the one a new reader starts with. */
export function firstAvailableEdition(env: GuidesEnv = process.env): AvailableEdition | undefined {
  return availableEditions(env)[0];
}

/** The lowest numbered volume that is not out yet, named on the hubs. */
export function nextEdition(env: GuidesEnv = process.env): ComingSoonEdition | undefined {
  return guideEditions(env).find((edition): edition is ComingSoonEdition => edition.status === "coming-soon");
}

/** Hub page title and description. The site template adds " | Physcratic" to the title. */
export const GUIDES_NAME = "Physcratic Physics Guides";
export const GUIDES_TITLE = "Physcratic Physics Guides, free PDF handouts";
export const GUIDES_DESCRIPTION =
  "Free physics handouts in PDF, written in LaTeX, from the basics to IPhO level. The series comes out one numbered volume at a time.";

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

/** "Volume 3". The name the PDFs use. */
export function volumeLabel(edition: Pick<GuideEdition, "number">): string {
  return `Volume ${edition.number}`;
}

/** The page title, before the site template adds " | Physcratic". */
export function editionPageTitle(edition: GuideEdition): string {
  return `${edition.title}, ${volumeLabel(edition)}`;
}

/** The topic line as the middle of a sentence: "Kinematics, statics" becomes "kinematics, statics". Acronyms such as SHM stay. */
export function topicsInSentence(topics: string): string {
  return /^[A-Z][a-z]/.test(topics) ? topics[0].toLowerCase() + topics.slice(1) : topics;
}

/** What a coming soon volume covers, built only from its owner topic line. */
export function coverageSentence(edition: GuideEdition): string {
  return `${volumeLabel(edition)}, ${edition.title}, covers ${topicsInSentence(edition.topics)}.`;
}

/** The page description: the summary of an available volume, the coverage sentence of a coming soon one. */
export function editionDescription(edition: GuideEdition): string {
  return edition.status === "available" ? edition.summary : coverageSentence(edition);
}

/**
 * A coming soon page is a preview with no file, so search engines skip it. An available volume's page is indexed.
 * The static sitemap and the llms files list the hub and every available volume, from lib/seo/public-routes.ts.
 */
export function editionIndexable(edition: GuideEdition): boolean {
  return edition.status === "available";
}
