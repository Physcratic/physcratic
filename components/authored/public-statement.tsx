"use client";
import { PartLabel, SolutionSection } from "@/components/physics/solution-frame";
import { bareLabel } from "@/lib/part-colors";
import { isPublishedLeadIn } from "@/lib/part-groups";
import type { PublicRevision } from "@/lib/authored-student";
import { StatementBlocks } from "./public-content";
import { StatementPdfs } from "./statement-pdfs";

/**
 * The statement of a published community problem. Each part of a problem with more than one part is the same bordered
 * card with a letter chip as an Arena part (SolutionSection and PartLabel). Sub-parts such as a(i) follow their parent in
 * order, each in its own card, and a lead-in has no Answer button because it asks for no answer.
 */
export function PublicStatement({
  revision,
  problemId,
  onAnswer,
}: {
  revision: PublicRevision | null;
  problemId: string;
  onAnswer?: (partId: string) => void;
}) {
  if (!revision) return null;
  const doc = revision.content;
  const multipart = doc.sections.reduce((n, section) => n + section.parts.length, 0) > 1;
  const titled = (title: string) => Boolean(title) || doc.sections.length > 1;
  return (
    <article aria-label="Published problem statement" className="flex min-w-0 flex-col gap-8">
      <StatementPdfs problemId={problemId} revisionId={revision.id} ids={doc.attachments.filter(a => a.purpose === "statement-pdf").map(a => a.id)} />
      <StatementBlocks blocks={doc.context} problemId={problemId} revisionId={revision.id} />
      {doc.sections.map((section, si) => (
        <section key={section.id} className="flex min-w-0 flex-col gap-6">
          {titled(section.title) && <h2 className="text-xl font-semibold">{section.title || `Section ${si + 1}`}</h2>}
          <StatementBlocks blocks={section.blocks} problemId={problemId} revisionId={revision.id} />
          <div className="flex min-w-0 flex-col gap-6">
            {section.parts.map((part, pi) => {
              const label = bareLabel(part.label) || String(pi + 1);
              const answer = onAnswer && !isPublishedLeadIn(section.parts, pi) ? (
                <button
                  type="button"
                  className="min-h-11 min-w-11 text-sm font-medium underline underline-offset-4"
                  onClick={() => onAnswer(part.id)}
                >
                  {multipart ? `Answer part ${label}` : "Answer question"}
                </button>
              ) : null;
              const Heading = titled(section.title) ? "h3" : "h2";
              const blocks = <StatementBlocks blocks={part.blocks} problemId={problemId} revisionId={revision.id} />;
              if (multipart) return (
                <SolutionSection
                  key={part.id}
                  sectionId={`part-${part.id}`}
                  id={`statement-part-heading-${part.id}`}
                  level={Heading}
                  heading={<PartLabel label={label} />}
                  action={answer}
                >
                  {blocks}
                </SolutionSection>
              );
              // One question needs no card or chip, as an Arena statement without part headings has none.
              return (
                <section key={part.id} id={`part-${part.id}`} aria-labelledby={`statement-part-heading-${part.id}`} className="flex min-w-0 scroll-mt-6 flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <Heading id={`statement-part-heading-${part.id}`} className="sr-only">Question</Heading>
                    {answer}
                  </div>
                  {blocks}
                </section>
              );
            })}
          </div>
        </section>
      ))}
    </article>
  );
}
