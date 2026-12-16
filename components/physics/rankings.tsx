"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { apiReadSWRConfig, ApiRequestError, fetchJson } from "@/lib/api-client";
import type { RankingsResponse } from "@/lib/rankings";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { CollectionState } from "@/components/system/collection-state";
import sample from "@/lib/design/contest-elo-sample.json";
import { isLocalCompetitionPreviewEnabled } from "@/lib/local-competition-preview";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";
import { spacing } from "@/lib/spacing";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RankingPublicationSettings } from "./ranking-publication-settings";
import { RankTitle } from "./rank-title";
import { LoadingLines } from "@/components/loading-lines";

export function RankingsList({
  search,
  onSearchChange,
}: {
  search: string;
  onSearchChange: (search: string) => void;
}) {
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
  const normalizedSearch = search.trim();
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(normalizedSearch), 300);
    return () => clearTimeout(timer);
  }, [normalizedSearch]);
  return (
    <RankingsPage
      key={debouncedSearch}
      search={debouncedSearch}
      searching={normalizedSearch !== debouncedSearch}
      onSearchChange={onSearchChange}
    />
  );
}

function RankingsPage({
  search,
  searching,
  onSearchChange,
}: {
  search: string;
  searching: boolean;
  onSearchChange: (search: string) => void;
}) {
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ search, page: String(page) });
  const { data, error, isLoading, isValidating, mutate } =
    useSWR<RankingsResponse>(`/api/rankings?${params}`, fetchJson, {
      ...apiReadSWRConfig,
      refreshInterval: 60_000,
    });
  const busy = isLoading || searching;
  const rows = data?.rankings ?? [];
  const pagination = data?.pagination;
  function goToPage(nextPage: number) {
    setPage(nextPage);
  }
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Card
        id="rankings-table"
        aria-busy={busy || isValidating}
        className="min-w-0 overflow-hidden shadow-none"
      >
        <CardContent className={!busy && (error || !rows.length) ? spacing.cardPadding : "p-0"}>
          {busy ? (
            <LoadingLines label={searching ? "Searching contestantsâ€¦" : "Loading rankingsâ€¦"} />
          ) : error ? (
            <CollectionState state="error" message={error instanceof ApiRequestError && error.status === 429
                ? "Rankings are busy. Try again in a minute." : "Published rankings could not be loaded."} action={
              <Button variant="outline" onClick={() => mutate()}>Retry rankings</Button>
            } />
          ) : rows.length ? (
            <Table>
              <TableCaption className="pb-5">
                Public contestants by their latest published rated result. Equal
                ratings share a rank. Ranks stay the same when searching.
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-20 pl-6">
                    Rank
                  </TableHead>
                  <TableHead scope="col">Contestant</TableHead>
                  <TableHead scope="col" className="text-right">
                    Elo
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Last round
                  </TableHead>
                  <TableHead scope="col" className="pr-6 text-right">
                    Contests
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, index) => (
                  <TableRow key={`${row.rank}-${row.handle}-${index}`}>
                    <TableCell className="pl-6 tabular-nums text-muted-foreground">
                      #{row.rank}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <span className="font-medium">{row.handle}</span>
                        <RankTitle rating={row.rating} />
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {row.rating.toLocaleString("en-US")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.change > 0 ? "+" : ""}
                      {row.change}
                    </TableCell>
                    <TableCell className="pr-6 text-right tabular-nums text-muted-foreground">
                      {row.contests}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <CollectionState state="empty"
              message={search ? "No matching contestants." : "No rated results yet."}
              action={search && <Button variant="outline" onClick={() => onSearchChange("")}>Clear search</Button>} />
          )}
        </CardContent>
      </Card>
      {!busy && !error && pagination && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p
            role="status"
            aria-atomic="true"
            className="text-sm text-muted-foreground"
          >
            Showing {(pagination.page - 1) * pagination.pageSize + 1} to{" "}
            {Math.min(pagination.page * pagination.pageSize, pagination.total)}{" "}
            of {pagination.total} contestants
          </p>
          <Pagination aria-label="Rankings pages" className="mx-0 w-auto">
            <PaginationContent>
              <PaginationItem>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => goToPage(pagination.page - 1)}
                  aria-controls="rankings-table"
                >
                  Previous
                </Button>
              </PaginationItem>
              <PaginationItem>
                <span className="px-2 text-sm tabular-nums">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
              </PaginationItem>
              <PaginationItem>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => goToPage(pagination.page + 1)}
                  aria-controls="rankings-table"
                >
                  Next
                </Button>
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}
    </div>
  );
}

export const RANKINGS_COMING_SOON = !isLocalCompetitionPreviewEnabled();

export function Rankings(props: {
  enabled?: boolean;
  search: string;
  onSearchChange: (search: string) => void;
}) {
  if (props.enabled ?? !RANKINGS_COMING_SOON) return <div className={ds.layout.sections}>
    <p className={`${typography.body} ${ds.text.secondary}`}>Elo tracks live rated contests. Solo practice does not change it.</p>
    <RankingPublicationSettings />
    <RankingsList {...props} />
    {isLocalCompetitionPreviewEnabled() && <details className={ds.layout.related}>
      <summary className={typography.label}>Sample contest results</summary>
      <Table>
        <TableCaption>Simulated players started at 1,200 Elo. {sample.registered} registered and {sample.noSubmission} did not submit. Elo weights each problem equally, so equal total marks can produce different ratings.</TableCaption>
        <TableHeader><TableRow>{["Elo rank", "Sample player", "Marks", "Elo", "Change"].map(label =>
          <TableHead scope="col" key={label}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{sample.results.map(row => <TableRow key={row.handle}>
          <TableCell>{row.rank}</TableCell><TableCell>{row.handle}</TableCell><TableCell>{row.marks}</TableCell>
          <TableCell>{row.elo}</TableCell><TableCell>{row.change > 0 ? "+" : ""}{row.change}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </details>}
  </div>;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Card id="rankings-table" className="min-w-0 overflow-hidden shadow-none">
        <CardContent className="p-0">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Coming soon</EmptyTitle>
            </EmptyHeader>
          </Empty>
        </CardContent>
      </Card>
    </div>
  );
}
