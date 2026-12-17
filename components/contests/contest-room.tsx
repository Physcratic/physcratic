"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ArrowLeft, Clock3 } from "lucide-react";
import { ApiRequestError, fetchJson, shouldRetryApiRead } from "@/lib/api-client";
import { requestFailureMessage } from "@/lib/request-failure";
import { failureCopy } from "@/lib/request-failure-copy";
import {
  contestPhase,
  formatContestDuration,
  type ContestProblemView,
  type ContestRoomData,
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
import { Progress } from "@/components/ui/progress";
import { CollectionState } from "@/components/system/collection-state";
import { ArenaDocument } from "@/components/physics/arena-document";
import { ContestAnswerForm } from "./contest-answer-form";
import { ContestAccountBoundary } from "./contest-account-boundary";

function utc(value: string) {
  return (
    new Date(value).toLocaleString("en-GB", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC"
  );
}
function remaining(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(seconds / 86400),
    hours = Math.floor((seconds % 86400) / 3600),
    minutes = Math.floor((seconds % 3600) / 60);
  return `${days}d ${hours}h ${minutes}m ${seconds % 60}s`;
}
function problemScore(problem: ContestProblemView, earned: Set<string>) {
  const parts = problem.metadata.parts.filter(part => part.kind !== "self-review");
  let score = 0, total = 0;
  for (const part of parts) {
    const value = problem.marksByPart?.[part.id] ?? 1;
    total += value;
    if (earned.has(`${problem.id}:${part.id}`)) score += value;
  }
  const unit = problem.marksByPart ? "mark" : "point";
  return `${score} / ${total} ${unit}${total === 1 ? "" : "s"} earned`;
}

export function ContestRoom({ id }: { id: string }) {
  const { mutate: mutateShared } = useSWRConfig();
  return <ContestAccountBoundary key={id}>
    <ContestWorkspace id={id} onJoined={() => mutateShared("/api/dashboard")} />
  </ContestAccountBoundary>;
}
function ContestWorkspace({ id, onJoined }: { id: string; onJoined: () => Promise<unknown> }) {
  const { data, error, isLoading, mutate } = useSWR<ContestRoomData>(
    `/api/contests/${id}`,
    fetchJson,
    { refreshInterval: 30000 },
  );
  const [now, setNow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendingProblems, setSendingProblems] = useState<Set<string>>(() => new Set());
  const [joinError, setJoinError] = useState("");
  const requestedRating = useRef(false);
  const [ratingError, setRatingError] = useState(false);
  const serverNow = data?.serverNow;
  const serverPhase = data?.phase;
  useEffect(() => {
    if (!serverNow) return;
    const received = performance.now(),
      server = Date.parse(serverNow);
    setNow(server);
    const timer = window.setInterval(
      () => setNow(server + performance.now() - received),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [serverNow]);
  const phase = data
    ? contestPhase(
        data.contest.startsAt,
        data.contest.durationMinutes,
        now ?? Date.parse(data.serverNow),
      )
    : null;
  useEffect(() => {
    if (serverPhase && phase !== serverPhase) void mutate();
  }, [phase, serverPhase, mutate]);
  const eligibleForRating = Boolean(data?.arenaStandings?.rank && data.contest.rated && !data.arenaRating);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !eligibleForRating || requestedRating.current || ratingError) return;
    requestedRating.current = true;
    async function finalize() {
      try {
        await fetchJson(`/api/contests/${id}/rating`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "finalize" }),
        });
      } catch {
        setRatingError(true);
        return;
      }
      await mutate();
    }
    void finalize();
  }, [eligibleForRating, ratingError, id, mutate]);
  async function join() {
    if (busy) return;
    setBusy(true);
    setJoinError("");
    try {
      await fetchJson("/api/contests/registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contestId: id, registered: true }),
      });
      await mutate();
      await onJoined();
    } catch (reason) {
      setJoinError(requestFailureMessage(reason, failureCopy.contestJoin));
    } finally {
      setBusy(false);
    }
  }
  // Only transient failures may retain the last private room snapshot.
  const stale = Boolean(data && (shouldRetryApiRead(error) ||
    (error instanceof ApiRequestError && error.status === 429)));
  const earned = new Set(data?.earnedParts ?? []);
  return (
    <div className="flex flex-col gap-7">
      <div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard?view=contests">
            <ArrowLeft aria-hidden="true" data-icon="inline-start" />
            All contests
          </Link>
        </Button>
      </div>
      {isLoading ? (
        <CollectionState state="loading" message="Loading contest." />
      ) : error instanceof ApiRequestError && error.status === 410 ? (
        <Alert>
          <AlertTitle>Contest cancelled</AlertTitle>
          <AlertDescription>The organizer cancelled this contest before it started. No Elo was awarded.</AlertDescription>
        </Alert>
      ) : error && !stale ? (
        <Alert variant="destructive">
          <AlertTitle>Contest unavailable</AlertTitle>
          <AlertDescription>
            {requestFailureMessage(error, failureCopy.contestLoad)}
            <Button variant="outline" onClick={() => mutate()}>
              Retry contest
            </Button>
          </AlertDescription>
        </Alert>
      ) : data ? (
        <>
          {stale && <Alert role="status">
            <AlertTitle>Showing the last loaded contest</AlertTitle>
            <AlertDescription>
              Your score may be out of date. Your answers are still in the form.
              <Button variant="outline" onClick={() => void mutate()}>Refresh contest</Button>
            </AlertDescription>
          </Alert>}
          <header className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={phase === "live" ? "default" : "outline"}>
                {phase === "live"
                  ? "Live"
                  : phase === "upcoming"
                    ? "Upcoming"
                    : "Ended"}
              </Badge>
              <Badge variant="outline">{data.contest.rated ? "Rated alpha" : data.alphaEloExcluded ? "Unrated alpha" : "Unrated archive test"}</Badge>
              <span className="text-sm text-muted-foreground">
                {formatContestDuration(data.contest.durationMinutes)}
              </span>
            </div>
            <h1 className="text-balance text-3xl font-medium tracking-tight sm:text-4xl">
              {data.contest.name}
            </h1>
            <p className="max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">
              {data.contest.description}
            </p>
          </header>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>
                  {phase === "ended"
                    ? "Contest ended"
                    : phase === "upcoming"
                      ? "Starts in"
                      : "Time remaining"}
                </CardTitle>
                <CardDescription>
                  Opens {utc(data.contest.startsAt)}. Closes {utc(data.endsAt)}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  <Clock3
                    className="size-5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <time
                    className="text-2xl tabular-nums"
                    dateTime={
                      phase === "upcoming" ? data.contest.startsAt : data.endsAt
                    }
                  >
                    {now === null
                      ? "…"
                      : phase === "ended"
                        ? "Submissions closed"
                        : remaining(
                            Date.parse(
                              phase === "upcoming"
                                ? data.contest.startsAt
                                : data.endsAt,
                            ) - now,
                          )}
                  </time>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{phase === "ended" ? "Your result" : "Your score"}</CardTitle>
                <CardDescription>
                  {data.contest.rated || data.alphaEloExcluded ? "Each part has a set number of marks. Your best result for each part counts." : "One point per correct final answer. Your best result for each part counts."}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-2xl tabular-nums">
                  {data.score} / {data.maxScore}
                </p>
                <Progress
                  value={data.maxScore ? (100 * data.score) / data.maxScore : 0}
                  aria-label={data.contest.rated || data.alphaEloExcluded ? "Marks earned" : "Correct final answer parts"}
                />
              </CardContent>
            </Card>
          </div>
          <Alert>
            <AlertTitle>{data.contest.rated || data.alphaEloExcluded ? "Arena alpha" : "About this test"}</AlertTitle>
            <AlertDescription>
              {data.contest.rated || data.alphaEloExcluded
                ? "Work independently. Scoring rules and difficulty may change during alpha. Elo may be recalculated or reset."
                : "These problems and their solutions already exist in the public archive. The results apply to this test only. Saved answers are private to your account. You can retry while the contest is live."}
            </AlertDescription>
          </Alert>
          {data.alphaEloExcluded && <p role="status">This round was excluded from Elo.</p>}
          {data.arenaStandings && <Card>
            <CardHeader>
              <CardTitle>Arena standings</CardTitle>
              <CardDescription>
                {data.arenaStandings.participants} scored participants.
                {data.arenaStandings.rank !== null && ` You placed ${data.arenaStandings.rank}.`}
                {data.arenaRating && ` Elo ${data.arenaRating.rating} (${data.arenaRating.change >= 0 ? "+" : ""}${data.arenaRating.change}).`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul aria-label="Top results">
                {data.arenaStandings.places.map((result, index) => <li key={index}>
                  Place {result.rank}, {result.marks} marks{result.you && " (you)"}
                </li>)}
              </ul>
              {eligibleForRating && !ratingError && <p role="status">Your Elo update is pending.</p>}
              {ratingError && <Button variant="outline" onClick={() => {
                requestedRating.current = false;
                setRatingError(false);
              }}>Retry Elo update</Button>}
            </CardContent>
          </Card>}
          {data.participationPaused && <p role="status">Contest participation is paused. Saved answers remain available.</p>}
          {!data.registered && !data.participationPaused && (
            <Card>
              <CardHeader>
                <CardTitle>
                  {phase === "ended"
                    ? "Registration closed"
                    : "Join this contest"}
                </CardTitle>
                <CardDescription>
                  {phase === "ended"
                    ? "This event has ended. Existing participants can still review their saved answers."
                    : "Register to open the problem statements when the contest starts."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {phase !== "ended" &&
                  (!data.signedIn ? (
                    <Button asChild>
                      <Link
                        href={`/sign-in?returnTo=${encodeURIComponent(`/dashboard/contests/${id}`)}`}
                      >
                        Sign in to join
                      </Link>
                    </Button>
                  ) : !data.emailVerified ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      Verify your email before joining this contest.
                    </p>
                  ) : (
                    <Button disabled={busy || !data.canJoin} onClick={join}>
                      {busy
                        ? "Joining…"
                        : data.canJoin
                          ? "Join contest"
                          : "Registration closed"}
                    </Button>
                  ))}
                {joinError && (
                  <p role="alert" className="text-sm text-destructive">
                    {joinError}
                  </p>
                )}
              </CardContent>
            </Card>
          )}
          {data.registered && phase === "upcoming" && (
            <p role="status" className="text-sm text-muted-foreground">
              You are registered. The problems will appear here at the start
              time.
            </p>
          )}
          {data.problems.length > 0 && (
            <nav aria-label="Contest problems" className="flex flex-wrap gap-2">
              {data.problems.map((problem, index) => (
                <Button key={problem.id} asChild variant="outline" size="sm">
                  <a href={`#problem-${problem.id}`}>
                    {index + 1}. {problem.title}
                  </a>
                </Button>
              ))}
            </nav>
          )}
          {data.problems.map((problem, index) => (
            <Card
              id={`problem-${problem.id}`}
              key={`${problem.id}-${problem.metadata.version}`}
              className="min-w-0 scroll-mt-6"
            >
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">
                    Problem {index + 1}, {problem.topic}
                  </span>
                  <Badge variant="outline">
                    {problemScore(problem, earned)}
                  </Badge>
                </div>
                <CardTitle>
                  <h2 className="text-balance text-2xl font-medium">
                    {problem.title}
                  </h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex min-w-0 flex-col gap-8">
                <ArenaDocument content={problem.statement} />
                <ContestAnswerForm
                  contestId={id}
                  problem={problem}
                  latest={data.attempts.find(
                    (attempt) => attempt.problemId === problem.id,
                  )}
                  disabled={Boolean(data.participationPaused) || !data.emailVerified || phase === "upcoming"}
                  closed={phase === "ended"}
                  earned={earned}
                  onSending={sending => setSendingProblems(current => {
                    const next = new Set(current);
                    if (sending) next.add(problem.id);
                    else next.delete(problem.id);
                    return next;
                  })}
                  onSaved={attempt => mutate(room => {
                    if (!room || room.attempts.some(item => item.id === attempt.id)) return room;
                    // A replay outside the loaded history may already be in the total.
                    if (attempt.replayed && room.attempts.length < room.submissionCount) return room;
                    return {
                      ...room,
                      attempts: [...room.attempts, attempt].sort((a, b) =>
                        Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id)),
                      submissionCount: room.submissionCount + 1,
                    };
                  })}
                />
              </CardContent>
            </Card>
          ))}
          {data.registered && (
            <details className="rounded-lg border border-border p-5">
              <summary className="cursor-pointer text-sm font-medium">
                Submissions ({data.submissionCount} saved{sendingProblems.size > 0 && `, ${sendingProblems.size} sending`})
              </summary>
              <ol className="flex flex-col gap-3 pt-4">
                {data.problems.filter(problem => sendingProblems.has(problem.id)).map(problem => (
                  <li key={problem.id}>{problem.title}: sending answers…</li>
                ))}
                {data.attempts.slice(0, 50).map((attempt) => (
                  <li
                    key={attempt.id}
                    className="flex flex-wrap justify-between gap-2 text-sm"
                  >
                    <span>
                      {data.problems.find(
                        (problem) => problem.id === attempt.problemId,
                      )?.title ?? attempt.problemId}
                    </span>
                    <span className="text-muted-foreground">
                      {
                        attempt.results.filter(
                          (part) => part.status === "correct",
                        ).length
                      }{" "}
                      correct. {utc(attempt.createdAt)}
                    </span>
                  </li>
                ))}
                {!data.attempts.length && !sendingProblems.size && (
                  <li className="text-sm text-muted-foreground">
                    No answers submitted yet.
                  </li>
                )}
                {data.submissionCount > 50 && (
                  <li className="text-sm text-muted-foreground">
                    Showing the latest 50 submissions. Your score includes all
                    saved submissions.
                  </li>
                )}
              </ol>
            </details>
          )}
        </>
      ) : null}
    </div>
  );
}
