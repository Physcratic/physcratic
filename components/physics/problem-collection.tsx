"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function CollectionPagination({
  page,
  pageCount,
  onPageChange,
  label,
  placement,
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  label: string;
  placement: "top" | "bottom";
}) {
  const controls = (
    <>
      <span className="text-sm text-muted-foreground" aria-live="polite">
        Page {page} of {pageCount}
      </span>
      <nav
        className="flex items-center gap-2"
        aria-label={`${label} pages (${placement})`}
      >
        <Button
          variant="outline"
          size="sm"
          disabled={page === 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ArrowLeft data-icon="inline-start" /> Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page === pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next <ArrowRight data-icon="inline-end" />
        </Button>
      </nav>
    </>
  );

  return placement === "top" ? (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
      {controls}
    </div>
  ) : (
    <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      {controls}
    </CardFooter>
  );
}

export function ProblemCollection<T extends { id: string }>({
  id,
  title,
  paginationLabel,
  items,
  totalCount,
  filterKey,
  pagination,
  status,
  renderProblem,
  emptyMessage,
  onReset,
}: {
  id: string;
  title: string;
  paginationLabel: string;
  items: readonly T[];
  totalCount: number;
  filterKey: string;
  /** The page from the URL, counted from 1. `replace` corrects a page past the end without a new history entry. Without this the list keeps its own page. */
  pagination?: { page: number; onChange: (page: number, replace?: boolean) => void };
  status?: string;
  renderProblem: (problem: T) => React.ReactNode;
  /** One plain line that says what happened, for example "No Arena problems match these filters." */
  emptyMessage: string;
  onReset: () => void;
}) {
  const [internalPagination, setInternalPagination] = React.useState({ key: filterKey, page: 1 });
  const ownPage = internalPagination.key === filterKey ? internalPagination.page : 1;
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(pagination?.page ?? ownPage, pageCount);
  const visible = items.slice((page - 1) * pageSize, page * pageSize);
  const headingId = `${id}-heading`;

  const pastEnd = pagination !== undefined && pagination.page > pageCount;
  const correctPage = pagination?.onChange;
  React.useEffect(() => {
    if (pastEnd) correctPage?.(pageCount, true);
  }, [pastEnd, pageCount, correctPage]);

  function changePage(next: number) {
    if (pagination) pagination.onChange(next);
    else setInternalPagination({ key: filterKey, page: next });
    document.getElementById(headingId)?.focus({ preventScroll: true });
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "instant", block: "start" });
  }

  return (
    <section
      className="flex min-w-0 flex-col gap-6"
      aria-labelledby={headingId}
    >
      <Card
        id={id}
        className="min-w-0 scroll-mt-6 overflow-hidden shadow-none"
      >
        {items.length > 0 && (
          <CollectionPagination
            page={page}
            pageCount={pageCount}
            onPageChange={changePage}
            label={paginationLabel}
            placement="top"
          />
        )}
        <CardHeader>
          <CardTitle>
            <h3
              id={headingId}
              tabIndex={-1}
              className="text-base font-medium outline-none"
            >
              {title}
            </h3>
          </CardTitle>
          <CardDescription aria-live="polite" className="flex flex-wrap gap-x-4 gap-y-1">
            <span>{items.length} of {totalCount} problems</span>
            {items.length > 0 && <span>Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, items.length)}</span>}
            {status && <span>{status}</span>}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {visible.length ? (
            <ul className="flex min-w-0 flex-col gap-4 px-4 pb-5 sm:px-6">
              {visible.map((problem) => (
                <li key={problem.id} className="min-w-0">
                  {renderProblem(problem)}
                </li>
              ))}
            </ul>
          ) : (
            // The same left edge as the heading above it, which sits 24px in.
            <div className="flex flex-col items-start gap-4 px-6 pb-6">
              <p>{emptyMessage}</p>
              <Button variant="outline" onClick={onReset}>
                <RotateCcw data-icon="inline-start" /> Clear filters
              </Button>
            </div>
          )}
        </CardContent>
        {items.length > 0 && (
          <CollectionPagination
            page={page}
            pageCount={pageCount}
            onPageChange={changePage}
            label={paginationLabel}
            placement="bottom"
          />
        )}
      </Card>
    </section>
  );
}
