"use client";

import { spacing } from "@/lib/spacing";

import { typography } from "@/lib/typography";

import Link from "next/link";
import { useState } from "react";
import {
  CalendarDays,
  Check,
  Clock3,
  Loader2,
  Trophy,
  Users,
} from "lucide-react";
import { useDashboard } from "@/hooks/use-dashboard";
import { fetchJson } from "@/lib/api-client";
import { contestStatus, type PublishedContest } from "@/lib/dashboard-data";
import { formatContestDuration } from "@/lib/contest-contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ContestCountdown } from "./contest-countdown";
import { solveTokens } from "./solve-ui";

export function PublishedContestCard({
  contest,
  featured = false,
  compact = false,
}: {
  contest: PublishedContest;
  featured?: boolean;
  compact?: boolean;
}) {
  const { data, mutate } = useDashboard();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const status = contestStatus(contest);
  const Heading = compact || featured ? "h3" : "h2";
  const Label = featured ? "h2" : "span";
  const registrationOpen = contest.registrationOpen && status === "upcoming";

  async function register() {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fetchJson("/api/contests/registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contestId: contest.id,
          registered: !contest.registered,
        }),
      });
      setNotice(
        contest.registered
          ? "Registration cancelled."
          : "Your registration is saved.",
      );
      await mutate();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Registration could not be saved. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      className={`flex min-w-0 flex-col shadow-none ${solveTokens}`}
    >
      <CardHeader className={compact ? `${spacing.related} ${spacing.cardHeader}` : "gap-3"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label className={`flex items-center gap-2 ${compact ? typography.sectionTitle : "text-sm font-medium"} ${featured ? "text-foreground" : "text-accent-foreground"}`}>
            <Trophy className="size-4" aria-hidden="true" />
            {featured
              ? "Featured contest"
              : status === "upcoming"
                ? "Upcoming contest"
                : status === "live"
                  ? "In progress"
                  : "Past contest"}
          </Label>
          <Badge variant="outline">{featured ? status === "upcoming" ? "Upcoming" : status === "live" ? "Live" : "Ended" : contest.rated ? "Rated" : "Unrated"}</Badge>
        </div>
        <div className={featured ? "flex min-w-0 items-start gap-3" : undefined}>
        {featured && <div aria-hidden="true" className="flex min-w-14 shrink-0 flex-col items-center rounded-md border bg-muted/40 px-2 py-2">
          <span className="text-xs font-normal text-muted-foreground">{new Date(contest.startsAt).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</span>
          <span className="text-2xl font-medium leading-tight tracking-tight tabular-nums">{new Date(contest.startsAt).getUTCDate()}</span>
        </div>}
        <div className="min-w-0 space-y-1.5">
        <CardTitle>
          <Heading className={compact ? `text-balance ${typography.itemTitle}` : "text-balance text-2xl font-medium tracking-tight"}>
            {contest.name}
          </Heading>
        </CardTitle>
        <CardDescription className={compact ? `line-clamp-3 ${typography.body}` : undefined}>{contest.description}</CardDescription>
        {(!compact || featured) && contest.creators.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Created by {contest.creators.join(", ")}
          </p>
        )}
        </div>
        </div>
      </CardHeader>
      <CardContent className={compact ? `flex flex-1 flex-col ${spacing.group} ${spacing.cardBody}` : "flex flex-1 flex-col gap-4"}>
        <div className={featured ? "flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground" : "flex flex-wrap gap-x-5 gap-y-3 text-sm text-muted-foreground"}>
          <span className="flex items-center gap-2">
            <CalendarDays className="size-4" aria-hidden="true" />
            {new Date(contest.startsAt).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "UTC",
            })}{" "}
            UTC
          </span>
          <span className="flex items-center gap-2">
            <Clock3 className="size-4" aria-hidden="true" />
            {formatContestDuration(contest.durationMinutes)}
          </span>
          <span className="flex items-center gap-2">
            <Users className="size-4" aria-hidden="true" />
            {contest.participants} registered
          </span>
          {featured && <span>{contest.rated ? "Rated" : "Unrated"}</span>}
        </div>
        {status === "upcoming" && (
          <ContestCountdown
            startsAt={contest.startsAt}
            durationMinutes={contest.durationMinutes}
          />
        )}
        {status === "past" && contest.problemIds.length > 0 && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
              Practice {contest.problemIds.length} problems
            </summary>
            <ul className="flex flex-col gap-2 pt-3">
              {contest.problemIds.map((id, index) => (
                <li key={id}>
                  <Link
                    href={`/dashboard/problems/${encodeURIComponent(id)}`}
                    className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                  >
                    Problem {index + 1}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
      <CardFooter className={featured && compact ? `flex-wrap items-center justify-between ${spacing.related} ${spacing.cardFooter}` : featured ? "flex-wrap items-center justify-between gap-2 px-4 pb-4" : compact ? `flex-col items-start ${spacing.inline} ${spacing.cardFooter}` : "flex-col items-start gap-3"}>
        {contest.interactive && <Button asChild variant={compact && status === "live" ? "default" : "outline"}><Link href={`/dashboard/contests/${encodeURIComponent(contest.id)}`}>{compact ? status === "live" ? contest.registered ? "Continue contest" : "Join contest" : status === "past" && contest.registered ? "Review your result" : "View contest" : status === "live" ? "Open live contest" : status === "past" ? "View saved contest answers" : "Contest details"}</Link></Button>}
        {registrationOpen ? (
          data?.user ? (
            <Button
              className="min-h-11"
              onClick={register}
              disabled={busy}
              variant={contest.registered ? "outline" : "default"}
            >
              {busy ? (
                <Loader2 className="animate-spin" data-icon="inline-start" />
              ) : contest.registered ? (
                <Check data-icon="inline-start" />
              ) : null}
              {contest.registered ? "Cancel registration" : "Join contest"}
            </Button>
          ) : (
            <Button className="min-h-11" asChild>
              <Link href="/sign-in?returnTo=%2Fdashboard%3Fview%3Dcontests">
                Sign in to register
              </Link>
            </Button>
          )
        ) : (
          <p className="text-sm text-muted-foreground">
            {contest.registered
              ? "You are registered."
              : status === "past"
                ? "This contest has ended."
                : contest.interactive && status === "live" && contest.registrationOpen
                  ? "Open the contest to join before it closes."
                  : "Registration is closed."}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardFooter>
    </Card>
  );
}
