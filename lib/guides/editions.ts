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
  /** 1 to 9, the order of the series. */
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
  /** The draft is written and being checked. It still has no file and stays a noindex preview, but its label says In review. */
  inReview?: true;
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
    topics: "Calculus, vectors, geometry, approximations, complex numbers, differential equations, vector calculus",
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
      "We designed the first volume to start from zero, but we assume basic algebra and maths knowledge. More details in the preface.",
  },
  {
    number: 2,
    slug: "mechanics-i",
    title: "Mechanics I",
    topics: "Kinematics, Newton's laws, constraints, statics, energy, momentum, collisions, rigid bodies, rolling",
    status: "available",
    version: "v1.0",
    updated: "2026-12-29",
    pages: 86,
    bytes: 910404,
    pdf: "/guides/mechanics-i/physcratic-physics-guides-volume-2-mechanics-i-v1.0.pdf",
    cover: {
      src: "/guides/mechanics-i/cover.webp",
      alt: "Cover of Physcratic Physics Guides Volume 2, Mechanics I, black serif title on a white page with Team Physcratic below.",
      width: 1280,
      height: 1811,
    },
    summary: "Olympiad mechanics from kinematics and force diagrams to strings, energy, collisions and rolling, with problems and solutions in every chapter.",
    chapters: [
      { title: "Kinematics", page: 5 },
      { title: "Newton's Laws", page: 14 },
      { title: "Constraints and Connected Systems", page: 23 },
      { title: "Equilibrium and Statics", page: 31 },
      { title: "Work, Energy and Power", page: 39 },
      { title: "Momentum and Collisions", page: 48 },
      { title: "Rigid-Body Kinematics and Moment of Inertia", page: 57 },
      { title: "Rotational Dynamics and Angular Momentum", page: 65 },
      { title: "Rolling and Combined Motion", page: 73 },
      { title: "Mixed Mechanics Problems", page: 82 },
    ],
    prerequisites: ["School algebra and geometry", "Volume 1 as a reference for calculus and vectors"],
    audience:
      "Students preparing for physics olympiads, from algebra based contests to national and international rounds. The physics starts from the beginning.",
  },
  {
    number: 3,
    slug: "mechanics-ii",
    title: "Mechanics II",
    topics: "Gravitation, orbital mechanics, non-inertial frames, drag, variable mass, elasticity, fluids, spatial rotation, Lagrangian mechanics",
    status: "coming-soon",
    inReview: true,
  },
  {
    number: 4,
    slug: "oscillations-and-waves",
    title: "Oscillations and Waves",
    topics: "SHM, small oscillations, damping, driving, resonance, coupled oscillators, normal modes, waves, dispersion",
    status: "coming-soon",
  },
  {
    number: 5,
    slug: "electricity-and-magnetism",
    title: "Electricity and Magnetism",
    topics: "Electrostatics, capacitors, DC circuits, magnetostatics, induction, AC circuits, electromagnetic fields",
    status: "coming-soon",
  },
  {
    number: 6,
    slug: "thermodynamics",
    title: "Thermodynamics",
    topics: "Kinetic theory, thermodynamic laws, processes, heat engines, entropy, phase transitions, elementary statistical physics",
    status: "coming-soon",
  },
  {
    number: 7,
    slug: "optics",
    title: "Optics",
    topics: "Geometrical optics, optical instruments, interference, diffraction, polarization",
    status: "coming-soon",
  },
  {
    number: 8,
    slug: "relativity-and-modern-physics",
    title: "Relativity and Modern Physics",
    topics: "Special relativity, quantum mechanics, atomic physics, nuclear and particle physics",
    status: "coming-soon",
  },
  {
    number: 9,
    slug: "experimental-physics",
    title: "Experimental Physics",
    topics: "Measurement, instruments, uncertainty, statistics, graphical analysis, regression, experimental design",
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

/** The status in words: Available, In review or Coming soon. Shown next to an icon, never as colour alone. */
export function statusText(edition: GuideEdition): "Available" | "In review" | "Coming soon" {
  if (edition.status === "available") return "Available";
  return edition.inReview ? "In review" : "Coming soon";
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

/**
 * What a coming soon volume covers, built only from its owner topic line. It names the title too when the sentence
 * still fits a 155 character description, and leaves the title to the page title when it does not.
 */
export function coverageSentence(edition: GuideEdition): string {
  const topics = topicsInSentence(edition.topics);
  const named = `${volumeLabel(edition)}, ${edition.title}, covers ${topics}.`;
  return named.length < 155 ? named : `${volumeLabel(edition)} covers ${topics}.`;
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
