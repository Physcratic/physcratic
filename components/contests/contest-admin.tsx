"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { ArrowLeft, ArrowUpRight, Pencil } from "lucide-react";
import { fetchJson, shouldRetryApiRead } from "@/lib/api-client";
import {
  contestEnd,
  formatContestDuration,
  type ContestAdminData,
  type ContestSummary,
} from "@/lib/contest-contracts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ContestDraftForm } from "./contest-draft-form";
import { ContestAccountBoundary } from "./contest-account-boundary";
import { designSystem as ds } from "@/lib/design-system";

function utc(value: string) {
  return (
    new Date(value).toLocaleString("en-GB", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC"
  );
}
export function ContestAdmin() {
  return <ContestAccountBoundary><ContestAdminWorkspace /></ContestAccountBoundary>;
}
export function ContestAdminWorkspace({ embedded = false }: { embedded?: boolean } = {}) {
  const { data, error, isLoading, mutate } = useSWR<ContestAdminData>(
    "/api/contests/admin",
    fetchJson,
    { revalidateOnFocus: false },
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<ContestSummary | null>(null);
  const [cancelling, setCancelling] = useState<ContestSummary | null>(null);
  const [excluding, setExcluding] = useState<ContestSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [publishError, setPublishError] = useState("");
  const followedAnchor = useRef("");
  useEffect(() => {
    if (!data) return;
    // Studio can link here before the account and contest requests finish.
    const anchor = location.hash.slice(1);
    if (!anchor || followedAnchor.current === anchor) return;
    const target = document.getElementById(anchor);
    if (!target || !target.matches("#new-contest, #your-contests, [data-contest-admin-row]")) return;
    followedAnchor.current = anchor;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }, [data]);
  const editing = data?.contests.find(
    (contest) => contest.id === editingId && !contest.published,
  );
  async function rememberSaved(contest: ContestSummary) {
    await mutate(current => current ? {
      ...current, contests: [contest, ...current.contests.filter(item => item.id !== contest.id)],
    } : current, { revalidate: false });
  }
  async function publish() {
    if (!publishing || busy) return;
    setBusy(true);
    setPublishError("");
    setNotice("");
    try {
      const response = await fetchJson<{ contest: ContestSummary }>(
        `/api/contests/admin/${publishing.id}/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            version: publishing.version,
            confirmed: true,
          }),
        },
      );
      setPublishing(null);
      setNotice(
        `Published. Opens ${utc(response.contest.startsAt)}. Closes ${utc(contestEnd(response.contest.startsAt, response.contest.durationMinutes))}.`,
      );
      if (editingId === response.contest.id) setEditingId(null);
      await rememberSaved(response.contest);
      void mutate();
    } catch (reason) {
      setPublishError(
        reason instanceof Error
          ? reason.message
          : "Publication failed. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function cancelScheduled() {
    if (!cancelling || busy) return;
    setBusy(true);
    setPublishError("");
    try {
      const result = await fetchJson<{ contest: ContestSummary }>(`/api/contests/admin/${cancelling.id}/cancel`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: cancelling.version, confirmed: true }),
      });
      await rememberSaved(result.contest);
      setNotice("Contest cancelled. Registration is closed.");
      setCancelling(null);
    } catch (reason) {
      setPublishError(reason instanceof Error ? reason.message : "The contest could not be cancelled.");
    } finally {
      setBusy(false);
    }
  }
  async function excludeFromElo() {
    if (!excluding || busy) return;
    setBusy(true);
    setPublishError("");
    try {
      await fetchJson(`/api/contests/${excluding.id}/rating`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "exclude" }),
      });
      await rememberSaved({ ...excluding, rated: false });
      setExcluding(null);
      setNotice("Round excluded. Arena Elo was recalculated.");
    } catch (reason) {
      setPublishError(reason instanceof Error ? reason.message : "The round could not be excluded.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-7">
      {!embedded && <header className="flex flex-col items-start gap-4">
        <div className={ds.layout.inline}>
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard?view=contests">
            <ArrowLeft aria-hidden="true" data-icon="inline-start" />
            All contests
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/author?tool=contest">Back to Studio</Link>
        </Button>
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="text-balance text-3xl font-medium tracking-tight">
            Manage contests
          </h1>
          <p className="text-pretty text-sm text-muted-foreground">
            Create a draft, select problems, then confirm publication.
          </p>
        </div>
      </header>}
      {isLoading ? (
        <p role="status">Checking contest access…</p>
      ) : error && (!data || !shouldRetryApiRead(error)) ? (
        <Alert variant="destructive">
          <AlertTitle>Contest management unavailable</AlertTitle>
          <AlertDescription>
            <div className="flex flex-col items-start gap-3">
              <p>{error instanceof Error ? error.message : "Please retry."}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline" onClick={() => mutate()}>
                  Retry
                </Button>
                <Link
                  href="/sign-in?returnTo=%2Fdashboard%2Fcontests%2Fmanage"
                  className="underline underline-offset-4"
                >
                  Sign in
                </Link>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      ) : data ? (
        <>
          {error && <Alert variant="destructive"><AlertTitle>Contest list could not refresh</AlertTitle><AlertDescription>Your saved draft remains available.<Button variant="outline" onClick={() => mutate()}>Retry contest list</Button></AlertDescription></Alert>}
          {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
          <Alert>
            <AlertTitle>{data.problems.some((problem) => problem.rated) ? "Contest types" : "Unrated archive test"}</AlertTitle>
            <AlertDescription>
              {data.problems.some((problem) => problem.rated) && "Rated alpha contests require fresh problems and affect Elo. "}
              Archive contests have public solutions and are unrated. Published dates, problems and answer keys are locked.
            </AlertDescription>
          </Alert>
          <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-2">
            <Card className="min-w-0" id="new-contest" tabIndex={-1}>
              <CardHeader>
                <CardTitle>{editing ? "Edit draft" : "New contest"}</CardTitle>
                <CardDescription>
                  {editing
                    ? "Changes stay private until publication."
                    : "Choose a name, duration and problems for this contest."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ContestDraftForm
                  key={editing ? `${editing.id}-${editing.version}` : "new"}
                  contest={editing}
                  problems={data.problems}
                  onSaved={async (saved) => { await rememberSaved(saved); setEditingId(saved.id); setNotice("Draft saved. Review it before publishing."); }}
                  onPublish={(draft) => { setPublishError(""); setPublishing(draft); }}
                  onCancel={() => { setEditingId(null); setNotice(""); }}
                />
              </CardContent>
            </Card>
            <section
              aria-labelledby="your-contests"
              className="flex min-w-0 flex-col gap-4"
            >
              <h2 id="your-contests" tabIndex={-1} className="text-xl font-medium">
                Your contests
              </h2>

              {data.contests.length ? (
                data.contests.map((contest) => (
                  <Card key={contest.id} id={`contest-${contest.id}`} data-contest-admin-row tabIndex={-1}>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Badge
                          variant={contest.published ? "secondary" : "outline"}
                        >
                          {contest.cancelledAt ? "Cancelled" : contest.published ? "Published" : "Draft"}
                        </Badge>
                        <span className="text-sm text-muted-foreground">
                          {formatContestDuration(contest.durationMinutes)}
                        </span>
                      </div>
                      <CardTitle>{contest.name}</CardTitle>
                      <CardDescription>{contest.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <p className="text-sm text-muted-foreground">
                        {contest.problemIds.length} problems.{" "}
                        {contest.cancelledAt ? `Cancelled ${utc(contest.cancelledAt)}` : contest.published || !contest.launchOnPublish
                          ? `Opens ${utc(contest.startsAt)}`
                          : "Starts when published."}
                      </p>
                      {contest.cancelledAt ? null : contest.published ? (
                        <Button asChild variant="outline">
                          <Link href={`/dashboard/contests/${contest.id}`}>
                            Open contest
                            <ArrowUpRight
                              aria-hidden="true"
                              data-icon="inline-end"
                            />
                          </Link>
                        </Button>
                      ) : (
                        <div className="flex flex-wrap gap-3">
                          <Button
                            variant="outline"
                            onClick={() => setEditingId(contest.id)}
                          >
                            <Pencil
                              aria-hidden="true"
                              data-icon="inline-start"
                            />
                            Edit draft
                          </Button>

                        </div>
                      )}
                      {contest.cancellationAvailable && contest.published && !contest.cancelledAt && !contest.rated && Date.parse(contest.startsAt) > Date.now() && (
                        <Button variant="outline" onClick={() => { setPublishError(""); setCancelling(contest); }}>
                          Cancel contest
                        </Button>
                      )}
                      {contest.rated && contest.published && Date.parse(contestEnd(contest.startsAt, contest.durationMinutes)) <= Date.now() && (
                        <Button variant="outline" onClick={() => { setPublishError(""); setExcluding(contest); }}>
                          Exclude from Elo
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))
              ) : (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No drafts yet</EmptyTitle>
                    <EmptyDescription>
                      Save a draft to review its schedule and problem selection
                      before publishing.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </section>
          </div>
        </>
      ) : null}
      <AlertDialog
        open={Boolean(publishing)}
        onOpenChange={(open) => {
          if (!open && !busy) setPublishing(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publish {publishing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {publishing?.launchOnPublish
                ? `This starts the timer immediately. The contest lasts ${formatContestDuration(publishing.durationMinutes)}.`
                : publishing
                  ? `This opens registration now and starts the contest on ${utc(publishing.startsAt)}.`
                  : ""}{" "}
              The schedule and answer keys cannot be edited after publication.
              {publishing?.rated ? "This event awards alpha Elo." : "This event is unrated."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {publishing && (
            <ol className="flex list-inside list-decimal flex-col gap-2 text-sm">
              {publishing.problemIds.map((id) => (
                <li key={id}>
                  {data?.problems.find((problem) => problem.id === id)?.title ??
                    id}
                </li>
              ))}
            </ol>
          )}
          {publishError && (
            <p role="alert" className="text-sm text-destructive">
              {publishError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep draft</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void publish();
              }}
            >
              {busy ? "Publishing…" : "Confirm publication"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(cancelling)} onOpenChange={open => { if (!open && !busy) setCancelling(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {cancelling?.name}?</AlertDialogTitle>
            <AlertDialogDescription>The contest will not start. Registration closes and the contest link will show that it was cancelled.</AlertDialogDescription>
          </AlertDialogHeader>
          {publishError && <p role="alert">{publishError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep scheduled</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); void cancelScheduled(); }}>
              {busy ? "Cancelling..." : "Confirm cancellation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(excluding)} onOpenChange={(open) => { if (!open && !busy) setExcluding(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Exclude {excluding?.name} from Elo?</AlertDialogTitle>
            <AlertDialogDescription>The standings stay available. Player Elo will be recalculated from the other rated rounds.</AlertDialogDescription>
          </AlertDialogHeader>
          {publishError && <p role="alert">{publishError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void excludeFromElo(); }}>
              {busy ? "Recalculating." : "Exclude round"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
