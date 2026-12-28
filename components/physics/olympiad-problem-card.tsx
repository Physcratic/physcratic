"use client";

import * as React from "react";
import type { CatalogProblem } from "@/lib/corpus-catalog";
import { getProblemTags } from "@/lib/problem-tags";
import { getEstimatedProblemElo } from "@/lib/problem-archive";
import { olympiadHost } from "@/lib/olympiad-hosts"
import { ProblemCard } from "./problem-card";

export function OlympiadProblemCard({
  problem,
  onOpen,
  headingLevel = 4,
}: {
  problem: CatalogProblem;
  onOpen?: (id: string) => void;
  headingLevel?: 3 | 4;
}) {
  const description = [
    problem.titleLanguage === "ru" && "Source title in Russian",
    problem.titleOrigin === "problem-identifier" &&
      "Original paper has no descriptive title",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <ProblemCard
      id={problem.id}
      title={problem.title}
      titleLanguage={problem.titleLanguage}
      headingLevel={headingLevel}
      source={problem.competition}
      competition={problem.competition}
      host={olympiadHost(problem.competition, problem.year)}
      year={problem.year}
      task={problem.code}
      statementLanguage={problem.importLanguage}
      elo={getEstimatedProblemElo(problem.id)}
      description={description}
      tags={getProblemTags(problem)}
      href={`/dashboard/problems/${problem.id}`}
      onOpen={onOpen ? () => onOpen(problem.id) : undefined}
    />
  );
}
