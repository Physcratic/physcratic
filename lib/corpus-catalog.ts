import { z } from "zod";
import sources from "./corpus/catalog-sources.json";
import originalTitles from "./corpus/original-titles.json";
import englishTitleReferences from "./corpus/english-title-references.json";
import imports from "./corpus/import-index.json";
import translationIndex from "./corpus/translation-index.json";
import {
  catalogSelection,
  catalogTopics,
  type Competition,
} from "./corpus/catalog-selection";
import { corpusProblems } from "./corpus-pilot";
import { getProblemTags, tagLabel } from "./problem-tags";
import { matchesEstimatedDifficulty } from "./problem-archive";
import { physicsTagAliases } from "./physics-taxonomy";

const httpsUrl = z.string().url().startsWith("https://");
const catalogSourceSchema = z.object({
  id: z.string().regex(/^(ipho|apho|eupho)-\d{4}-t[1-9]\d*$/),
  checkedOn: z.string().date(),
  sourceTitle: z.string().nullable(),
  statementUrl: httpsUrl,
  solutionUrl: z.union([
    httpsUrl,
    z.string().regex(/^\/ipho\/\d{4}-t[123]-solutions\.pdf$/),
  ]),
  sourceHost: z.enum(["eupho.ee", "ipho-new.org", "ipho2025.fr", "pho.rs", "olimpicos.net", "physcratic.com", "raw.githubusercontent.com"]),
  language: z.enum(["en", "ru"]),
  sourceKind: z.enum([
    "official-pdf",
    "official-bundle",
    "imported-official",
    "mirror",
    "english-archive",
  ]),
  discoveryUrl: httpsUrl,
});

/** Owner decision. The IPhO, APhO and EuPhO problems are openly published and other sites reuse them. */
export const RIGHTS_NOTE = "The owner confirmed on 7 November 2026 that reuse of the IPhO, APhO and EuPhO problems is allowed." as const;

export const catalogProblemSchema = catalogSourceSchema
  .extend({
    competition: z.enum(["IPhO", "APhO", "EuPhO"]),
    year: z.number().int().min(1967).max(2026),
    code: z.string().regex(/^T[1-9]\d*$/),
    title: z.string().min(1),
    titleLanguage: z.enum(["en", "ru"]),
    titleOrigin: z.enum([
      "original-document",
      "source-title",
      "problem-identifier",
      "editorial",
    ]),
    titleSourceUrl: httpsUrl,
    searchAliases: z.array(z.string()),
    primaryTopic: z.enum(catalogTopics),
    topics: z.array(z.enum(catalogTopics)).min(1),
    tags: z.array(z.string().min(1)).min(2).max(5),
    availability: z.literal("imported"),
    hasPilotGuide: z.boolean(),
    importPath: z
      .string()
      .regex(/^\/corpus\/(?:problems|english-problems)\/(ipho|apho|eupho)-\d{4}-t\d+\.json$/),
    importLanguage: z.enum(["en", "ru"]),
    attribution: z.string().min(20),
    reviewStatus: z.literal("independent-review-pending"),
    rightsStatus: z.literal("reuse-allowed"),
    rightsNote: z.literal(RIGHTS_NOTE),
    rating: z.object({ status: z.literal("unrated"), elo: z.null() }),
  })
  .superRefine((problem, context) => {
    if (
      problem.id !==
      `${problem.competition.toLowerCase()}-${problem.year}-${problem.code.toLowerCase()}`
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Identity does not match competition, year and full problem code",
      });
    if (
      new Set(problem.tags).size !== problem.tags.length ||
      !problem.topics.includes(problem.primaryTopic)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Duplicate concepts or missing primary topic",
      });
  });

export type CatalogProblem = z.infer<typeof catalogProblemSchema>;
const sourceById = new Map(
  sources.problems.map((source) => [
    source.id,
    catalogSourceSchema.parse(source),
  ]),
);
const importedById = new Map(
  corpusProblems.map((problem) => [problem.id, problem]),
);
const documentById = new Map(
  imports.problems.map((problem) => [problem.id, problem]),
);

export const catalogProblems: CatalogProblem[] = (
  Object.entries(catalogSelection) as [
    Competition,
    (typeof catalogSelection)[Competition],
  ][]
).flatMap(([competition, selection]) =>
  selection.map(([year, code, title, primaryTopic, tags]) => {
    const id = `${competition.toLowerCase()}-${year}-${code.toLowerCase()}`;
    const imported = importedById.get(id);
    const source = sourceById.get(id);
    if (!source) throw new Error(`Missing verified catalog source: ${id}`);
    const document = documentById.get(id);
    if (!document)
      throw new Error(`Missing imported statement and solution: ${id}`);
    const englishReference = (
      englishTitleReferences as Record<
        string,
        { title: string; url: string; untitled?: boolean; editorialTitle?: string }
      >
    )[id];
    const originalTitle =
      englishReference?.title ?? (originalTitles as Record<string, string>)[id];
    const sourceTitle = source.sourceTitle?.includes("�")
      ? null
      : source.sourceTitle;
    const usesOperatorPdf =
      source.sourceHost === "physcratic.com" ||
      source.sourceHost === "raw.githubusercontent.com";
    const displayTitle =
      englishReference?.editorialTitle ?? originalTitle ?? sourceTitle ?? `${competition} ${year} ${code}`;
    return catalogProblemSchema.parse({
      ...source,
      competition,
      year,
      code,
      title: displayTitle,
      titleLanguage: /[А-Яа-яЁё]/.test(displayTitle) ? "ru" : "en",
      titleOrigin: englishReference?.editorialTitle
        ? "editorial"
        : englishReference?.untitled
          ? "problem-identifier"
          : originalTitle
            ? "original-document"
            : sourceTitle
              ? "source-title"
              : "problem-identifier",
      titleSourceUrl: englishReference?.url ?? source.statementUrl,
      searchAliases: englishReference?.editorialTitle
        ? [...new Set([title, englishReference.title])]
        : [title],
      primaryTopic,
      tags,
      topics: [
        ...new Set([primaryTopic, ...(imported?.topics.map((value) => tagLabel(value)) ?? [])]),
      ],
      availability: "imported",
      hasPilotGuide: Boolean(imported),
      importPath: document.path,
      importLanguage: document.language,
      attribution: `${competition} ${year}, theoretical problem ${code}. Original problem credited to the competition organisers. ${source.sourceKind === "english-archive" ? "Original English Problem and Solution PDFs collected by Olimpicos from competition sources. See the PDFs for contributor credits. No public-domain license is inferred." : source.sourceKind === "mirror" ? "Russian statement and solution hosted by pho.rs. Translation and solution authorship require review." : usesOperatorPdf ? "Original English PDFs supplied by the operator. See the documents for contributor credits." : "Linked from the competition’s source archive. See the original documents for contributor credits."}`,
      reviewStatus: "independent-review-pending",
      rightsStatus: "reuse-allowed",
      rightsNote: RIGHTS_NOTE,
      rating: { status: "unrated", elo: null },
    });
  }),
);

export const competitions = ["IPhO", "APhO", "EuPhO"] as const;
export const coverageTargets = {
  Mechanics: 20,
  Electromagnetism: 20,
  Waves: 15,
  Thermodynamics: 15,
  Optics: 15,
  "Modern physics": 15,
};
export const catalogCoverage = catalogTopics.map((topic) => ({
  topic,
  target: coverageTargets[topic],
  count: catalogProblems.filter((problem) => problem.primaryTopic === topic)
    .length,
  byCompetition: Object.fromEntries(
    competitions.map((competition) => [
      competition,
      catalogProblems.filter(
        (problem) =>
          problem.primaryTopic === topic && problem.competition === competition,
      ).length,
    ]),
  ),
}));

export function filterCatalog({
  query = "",
  topic = "all",
  competition = "all",
  difficulty = "all",
}: {
  query?: string;
  topic?: string;
  competition?: string;
  difficulty?: string;
}) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const competitionQuery = competition.trim().toLocaleLowerCase();
  const competitionWords =
    competitionQuery === "all"
      ? []
      : competitionQuery.split(/[\s-]+/).filter(Boolean);
  return catalogProblems.filter((problem) => {
    const searchable = [
      problem.title,
      problem.sourceTitle,
      ...problem.searchAliases,
      problem.id,
      problem.competition,
      problem.year,
      problem.code,
      ...getProblemTags(problem).flatMap((tag) => physicsTagAliases(tag)),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return (
      competitionWords.every((word) =>
        `${problem.competition} ${problem.year}`
          .toLocaleLowerCase()
          .includes(word),
      ) &&
      matchesEstimatedDifficulty(problem.id, difficulty) &&
      (topic === "all" || getProblemTags(problem).includes(tagLabel(topic))) &&
      words.every((word) => searchable.includes(word))
    );
  });
}

export const catalogExport = {
  schemaVersion: "2.0.0",
  collection: "olympiad-imported-corpus-100",
  checkedOn: sources.checkedOn,
  verification: sources.verification,
  notes:
    `${catalogProblems.length} distinct imported theory statements: ${competitions.map((competition) => `${catalogProblems.filter((problem) => problem.competition === competition).length} ${competition}`).join(", ")}. IPhO 2026 T1, T2 and T3, IPhO 2012 T2, APhO 2012 T1 and T3, EuPhO 2018 T1, T2 and T3 and EuPhO 2019 T1, T2 and T3 use native text and equations with original PDF references. The nine newly transcribed problems also offer stateless final-answer checks. Other IPhO and APhO entries use original English problem and solution PDFs. Legacy mirror sources and translation drafts are retained only for historical provenance. Includes the original five structured pilot guides. No imported PDF is automatically an approved grading rubric. Independent physics review remains pending. Reuse of the problems is allowed, as the owner confirmed on 7 November 2026.`,
  publication: {
    mode: "imported-local-corpus",
    rightsStatus: "reuse-allowed",
    rightsNote: RIGHTS_NOTE,
    license: null,
  },
  grading: { mode: "self-review", rated: false, elo: null },
  counts: {
    total: catalogProblems.length,
    imported: imports.count,
    importedPilot: importedById.size,
    sourceLinked: 0,
  },
  coverage: catalogCoverage,
  problems: catalogProblems,
  checks: sources.checks,
  imports,
  translations: translationIndex,
};
