/**
 * One model of every public problem page: Arena and imported archive problems. The sitemap, llms.txt, the library pages, metadata and structured data all read from it, so a
 * problem cannot be listed in one place and missing from another. Authored discovery uses the live publication projection separately from this static registry.
 */
import { existsSync, readFileSync } from "node:fs";
import { importedProblemSchema, type ImportedProblem } from "../imported-corpus-schema"
import path from "node:path";
import arena from "../arena/index.json";
import { catalogProblems, type CatalogProblem } from "../corpus-catalog";
import { physicsTopics, physicsTagLabel } from "../physics-taxonomy";
import { archiveTitle, arenaMetaTitle, plainPunctuation } from "./problem-titles";
import { sentences, sharedSection, statementDescription, statementParagraphs } from "./statement-text";

export type ProblemKind = "practice" | "arena" | "archive";

export interface ProblemPage {
  id: string;
  kind: ProblemKind;
  /** The one canonical path. Archive problems keep their existing /dashboard/problems/<id> URL. */
  path: string;
  /** Heading shown on the page, the official title for archive problems. */
  title: string;
  /** The <title> without the site suffix, short enough that "<metaTitle> | Physcratic" is 60 characters or fewer. */
  metaTitle: string;
  /** 70 to 160 characters, says what the problem asks. */
  description: string;
  topic: string;
  topicSlug: string;
  tags: string[];
  competition?: "IPhO" | "APhO" | "EuPhO";
  year?: number;
  code?: string;
  number?: number;
  /** YYYY-MM-DD from the data. Missing when the data holds no date. */
  lastmod?: string;
  /** Archive only. Plain-text source line and the link to the official file. */
  source?: { line: string; officialUrl: string; officialLabel: string };
  /** False when the page is kept out of search results and the sitemap. */
  indexable: boolean;
  /** True when the page has too little statement text to be worth indexing even when archive indexing is on. */
  thin: boolean;
}

/**
 * Owner decision, 7 November 2026: archive problem pages are indexable. The owner confirmed that reuse of the IPhO,
 * APhO and EuPhO problems is allowed (see rightsStatus in lib/corpus-catalog.ts). Set this to false to put every
 * archive page back to noindex and out of the sitemap, llms.txt and llms-full.txt. Pages with almost no statement
 * text (`thin`) stay noindex either way.
 */
export const ARCHIVE_INDEXABLE = true;

export { META_TITLE_BUDGET, archiveMetaTitle, displayTitle, plainPunctuation } from "./problem-titles";

export const topicSlug = (name: string): string =>
  physicsTopics.find((topic) => topic.label === name || (topic.aliases as readonly string[]).includes(name))?.id ??
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export const topicName = (slug: string): string | undefined => physicsTopics.find((topic) => topic.id === slug)?.label;

export const problemPath = (id: string) => `/dashboard/problems/${id}`;

export interface PdfStatement {
  native?: ImportedProblem
  importedOn?: string;
  /** The text for this problem only. For a shared PDF it is the part between this problem's number and the next. */
  text: string;
  shared: boolean;
  pdf?: string;
  /** Page numbers of the shared PDF that hold this problem. */
  sourcePages: number[];
  /** True when a shared PDF could not be split, so the text would repeat on several pages. */
  unsplit: boolean;
}

export function pdfStatement(problem: CatalogProblem): PdfStatement {
  const file = path.join(process.cwd(), "public", problem.importPath);
  const parsed = JSON.parse(readFileSync(file, "utf8")) as {
    importedOn?: string;
    statement: {
      text?: string
      pdf?: string
      referencePdf?: string
      format: string
      shared?: boolean
      sourcePages?: number[]
    }
  };
  const raw = parsed.statement.text ?? "";
  const shared = Boolean(parsed.statement.shared);
  const section = shared ? sharedSection(raw, Number(problem.code.slice(1))) : raw;
  return { importedOn: parsed.importedOn, text: section ?? "", shared, pdf: parsed.statement.pdf ?? parsed.statement.referencePdf, sourcePages: parsed.statement.sourcePages ?? [], unsplit: shared && section === undefined, ...(parsed.statement.format === "html" ? { native: importedProblemSchema.parse(parsed) } : {}) }
}

const THIN_STATEMENT = 400;

function fit(description: string, fallback: string): string {
  const text = description.replace(/\s+/g, " ").trim();
  if (text.length >= 70 && text.length <= 160) return text;
  if (text.length > 160) {
    const cut = text.slice(0, 159);
    const space = cut.lastIndexOf(" ");
    return `${cut.slice(0, space > 100 ? space : 159).replace(/[\s,;:(-]+$/, "")}…`;
  }
  return `${text} ${fallback}`.replace(/\s+/g, " ").trim().slice(0, 160);
}

function archivePage(problem: CatalogProblem): ProblemPage {
  const { number, title, metaTitle } = archiveTitle(problem);
  const imported = pdfStatement(problem);
  const text = imported.text;
  const body = statementParagraphs(text, problem.title).join(" ");
  const thin = body.length < THIN_STATEMENT;
  const concepts = problem.tags.slice(0, 3).map((tag) => physicsTagLabel(tag)).join(", ");
  const prefix = `${problem.competition} ${problem.year} problem ${number}, ${problem.primaryTopic.toLowerCase()}:`;
  const description = thin
    ? fit(`${problem.competition} ${problem.year} theory problem ${number} on ${concepts || problem.primaryTopic.toLowerCase()}. Open the official problem and check your own working.`, "")
    : plainPunctuation(statementDescription(text, prefix, problem.title));
  return {
    id: problem.id,
    kind: "archive",
    path: problemPath(problem.id),
    title,
    metaTitle,
    description,
    topic: problem.primaryTopic,
    topicSlug: topicSlug(problem.primaryTopic),
    tags: [...problem.tags],
    competition: problem.competition,
    year: problem.year,
    code: problem.code,
    number,
    lastmod: imported.importedOn ?? problem.checkedOn,
    source: {
      line: `${problem.competition} ${problem.year}, Problem ${number}.`,
      officialUrl: problem.statementUrl,
      officialLabel: "Official problem (PDF)",
    },
    indexable: ARCHIVE_INDEXABLE && !thin,
    thin,
  };
}

const arenaMetaDescriptions: Partial<Record<string, string>> = {
  "arena-cat-on-a-plank": "A cat walks onto the overhanging end of a uniform plank. Use moments about the table edge to find the tipping point and the effect of the cat's mass.",
  "arena-hosing-the-wall": "A hose sprays water at a vertical wall from ground level. Use projectile motion to find the launch angle that maximises the height the water reaches.",
  "arena-an-atom-with-stage-fright": "Model an excited atom with two nondegenerate levels. Use the evolving populations and electric dipole to describe the power radiated during the transition.",
  "arena-the-five-fold-collision": "A fast particle strikes a lighter one at rest. Use relativistic energy and momentum to analyse sticking, deflection and possible photon final states.",
  "arena-the-quantum-escape-room": "A particle meets a finite potential barrier at an angle. Use the Schrödinger equation to find its transmission and model escape from a square quantum box.",
};

function arenaPage(entry: (typeof arena.problems)[number]): ProblemPage {
  return {
    id: entry.id,
    kind: "arena",
    path: problemPath(entry.id),
    title: entry.title,
    metaTitle: arenaMetaTitle(entry.title),
    description: arenaMetaDescriptions[entry.id] ?? fit(entry.summary, `A Physcratic Arena ${entry.topic.toLowerCase()} problem with a worked solution.`),
    topic: entry.topic,
    topicSlug: topicSlug(entry.topic),
    tags: [...entry.tags],
    lastmod: entry.importedOn,
    indexable: true,
    thin: false,
  };
}

let cache: ProblemPage[] | undefined;

/** Every public problem page: Arena, then the archive in catalogue order. */
export function allProblemPages(): ProblemPage[] {
  cache ??= [...arena.problems.map(arenaPage), ...catalogProblems.map(archivePage)];
  return cache;
}

export function findProblemPage(id: string): ProblemPage | undefined {
  return allProblemPages().find((page) => page.id === id);
}

export function problemsInTopic(slug: string): ProblemPage[] {
  return allProblemPages().filter((page) => page.topicSlug === slug);
}

/** Topics that have at least one problem, in the taxonomy's order. */
export function topicsWithProblems(): { slug: string; name: string; count: number }[] {
  return physicsTopics
    .map((topic) => ({ slug: topic.id, name: topic.label, count: problemsInTopic(topic.id).length }))
    .filter((topic) => topic.count > 0);
}

/**
 * 3 to 5 related problems. Same olympiad and year first (other papers of that exam), then the same topic with the
 * most shared tags, then the same topic in catalogue order, wrapping round from this problem so that each page
 * links to different neighbours and no page is left out.
 */
export function relatedProblems(page: ProblemPage, limit = 5): ProblemPage[] {
  // Every page is public, so related links include archive pages even while they are noindex. Pages with no text are skipped.
  const all = allProblemPages().filter((other) => other.id !== page.id && !other.thin);
  const sameExam = page.competition
    ? all.filter((other) => other.competition === page.competition && other.year === page.year)
    : [];
  const sameTopic = all.filter((other) => other.topicSlug === page.topicSlug);
  const score = (other: ProblemPage) => other.tags.filter((tag) => page.tags.includes(tag)).length;
  const ranked = [...sameTopic].sort((a, b) => score(b) - score(a));
  const order = all.map((other) => other.id);
  const here = allProblemPages().findIndex((other) => other.id === page.id);
  const rest = all.filter((other) => !sameExam.includes(other) && !ranked.includes(other));
  rest.sort((a, b) => ((order.indexOf(a.id) - here + all.length) % all.length) - ((order.indexOf(b.id) - here + all.length) % all.length));
  const picked: ProblemPage[] = [];
  const take = (list: ProblemPage[], max: number) => {
    for (const other of list) {
      if (picked.length >= Math.min(limit, max)) return;
      if (!picked.includes(other)) picked.push(other);
    }
  };
  take(sameExam, 2);
  take(ranked, limit);
  take(rest, limit);
  return picked.slice(0, limit);
}

export function firstSentenceOf(page: ProblemPage, text: string): string {
  const paragraph = statementParagraphs(text, page.title)[0] ?? "";
  return sentences(paragraph)[0] ?? paragraph;
}

export interface ArchiveStatementView {
  native?: ImportedProblem
  /** The statement as paragraphs of text taken from the official PDF. */
  paragraphs: string[];
  /** Rendered pages of the official PDF that hold the problem, with alt text. Figures and equations are in these. */
  pageImages: { src: string; alt: string }[];
  /** The copy of the official PDF stored on this site. */
  pdfHref?: string;
}

export function archiveStatementView(page: ProblemPage): ArchiveStatementView | undefined {
  const problem = catalogProblems.find((item) => item.id === page.id);
  if (!problem) return undefined;
  const statement = pdfStatement(problem);
  const folder = statement.pdf?.replace(/\/document\.pdf$/, "");
  const label = `${page.title}, ${page.competition} ${page.year} Problem ${page.number}`;
  const numbers = statement.sourcePages.length ? statement.sourcePages.map((_, index) => index + 1) : [];
  const pageImages = folder
    ? numbers
        .filter((n) => existsSync(path.join(process.cwd(), "public", folder, `page-${n}.webp`)))
        .map((n) => ({ src: `${folder}/page-${n}.webp`, alt: `${label}, statement page ${n} of ${numbers.length}, with the figures and equations` }))
    : [];
  return { paragraphs: statementParagraphs(statement.text, problem.title), pageImages, pdfHref: statement.pdf, ...(statement.native ? { native: statement.native } : {}) }
}

/** The Arena statement as source text, read at build time so it is in the HTML. */
export function arenaStatementText(id: string): string | undefined {
  const entry = arena.problems.find((item) => item.id === id);
  if (!entry) return undefined;
  const parsed = JSON.parse(readFileSync(path.join(process.cwd(), "public", entry.path), "utf8")) as { statement?: string };
  return parsed.statement;
}

/** Title and description of a topic page, shared by the page and the metadata guard test. */
export function topicPageCopy(name: string, count: number) {
  return {
    title: `${name.endsWith("physics") ? name : `${name} physics`} olympiad problems`,
    description: `${count} ${name.toLowerCase()} problems from IPhO, APhO, EuPhO and Physcratic Arena, each with its own page and a checked answer where there is one.`,
  };
}
