"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ProblemCollection } from "./problem-collection";
import { catalogProblems, filterCatalog } from "@/lib/corpus-catalog";
import { OlympiadProblemCard } from "./olympiad-problem-card";
import { LoadingLines } from "@/components/loading-lines";

// The reader brings KaTeX and the answer editor. It loads when a problem opens here, not with the list.
const ImportedProblemReader = dynamic(() => import("./imported-problem-reader").then((m) => m.ImportedProblemReader), {
  loading: () => <LoadingLines label="Loading problem…" />,
});
import { filterProblemsByTag } from "@/lib/problem-tags";

export function OlympiadCatalog({
  query,
  topic,
  competition,
  difficulty,
  onReset,
  page,
  onPageChange,
  onOpenImported,
  navigateToReader = false,
}: {
  query: string;
  topic: string;
  competition: string;
  difficulty: string;
  onReset: () => void;
  /** The page from the URL, counted from 1. */
  page: number;
  onPageChange: (page: number, replace?: boolean) => void;
  onOpenImported: (id: string) => void;
  navigateToReader?: boolean;
}) {
  const topicProblems = filterProblemsByTag(catalogProblems, topic);
  const filtered = filterCatalog({
    query,
    topic,
    competition,
    difficulty,
  }).toSorted(
    (a, b) =>
      b.year - a.year ||
      a.competition.localeCompare(b.competition) ||
      a.code.localeCompare(b.code),
  );
  const filterKey = JSON.stringify([query, topic, competition, difficulty]);
  const [activeProblemId, setActiveProblemId] = useState<string | null>(null);
  const activeProblem = catalogProblems.find(
    (problem) => problem.id === activeProblemId,
  );
  if (activeProblem)
    return (
      <ImportedProblemReader
        key={activeProblem.id}
        problem={activeProblem}
        onBack={() => setActiveProblemId(null)}
        onOpenPilot={onOpenImported}
      />
    );

  return (
    <ProblemCollection
      id="catalog-results"
      title="Full theory problems"
      paginationLabel="Catalog"
      items={filtered}
      totalCount={topicProblems.length}
      filterKey={filterKey}
      pagination={{ page, onChange: onPageChange }}
      status="Self-review only"
      renderProblem={(problem) => (
        <OlympiadProblemCard problem={problem} onOpen={navigateToReader ? undefined : setActiveProblemId} />
      )}
      emptyMessage="No catalog problems match these filters."
      onReset={onReset}
    />
  );
}
