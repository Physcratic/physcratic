"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Check } from "lucide-react";
import { useSWRConfig } from "swr";
import { LoadingLines } from "@/components/loading-lines";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { usePracticeSummary } from "@/hooks/use-practice-points";
import { authClient } from "@/lib/auth-client";
import { practiceGoals, type PracticeGoal } from "@/lib/practice-points";
import { practiceSummaryKey, savePracticeSetting } from "@/lib/practice-points-client";
import type { PracticeSummary } from "@/lib/practice-points-contracts";
import { cn } from "@/lib/utils";

const number = (value: number) => value.toLocaleString("en-US");
const unit = (value: number, one: string) => `${number(value)} ${value === 1 ? one : `${one}s`}`;
const weekday = (day: string, style: "short" | "long") => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });

function dayWords({ points, state }: PracticeSummary["week"][number]): { short: string; long: string } {
  if (points > 0) return { short: number(points), long: unit(points, "point") };
  if (state === "solved") return { short: "Solved", long: "a part solved" };
  if (state === "freeze") return { short: "Freeze", long: "covered by the freeze" };
  if (state === "today") return { short: "Today", long: "today, nothing solved yet" };
  if (state === "next") return { short: "Next", long: "still to come" };
  return { short: "None", long: "nothing solved" };
}

/** The student's private practice score. Shown only when practice points are on. */
export function PracticeCard() {
  const session = authClient.useSession();
  const user = session.data?.user;
  const account = !session.isPending && !session.error && user?.emailVerified ? user.id : undefined;
  const summary = usePracticeSummary(account);
  const failed = session.error || summary.error;
  const loading = session.isPending || (account && !summary.data && !summary.error);
  return (
    <Card className="min-w-0 shadow-none">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-4 space-y-0">
        <CardTitle><h2 className="text-base font-medium">Practice</h2></CardTitle>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/learn/how-to-use-physcratic#how-practice-points-work" className="inline-flex min-h-11 items-center rounded px-1 text-sm underline underline-offset-4">How points work</Link>
          {account && summary.data && !failed && <GoalDialog key={account} account={account} summary={summary.data} />}
        </div>
      </CardHeader>
      <CardContent>
        {failed ? (
          <div className="flex flex-col items-start gap-4">
            <p role="alert" className="text-sm text-destructive">Your practice points could not be loaded.</p>
            <Button variant="outline" onClick={() => { if (session.error) void session.refetch(); else void summary.mutate(); }}>Retry</Button>
          </div>
        ) : loading ? <LoadingLines label="Loading your practice points…" lines={3} />
          : summary.data && account ? <Summary summary={summary.data} />
          : user ? <p className="text-sm text-muted-foreground">Verify your email to earn practice points.</p>
          : (
            <div className="flex flex-col items-start gap-4">
              <p className="text-sm text-muted-foreground">Sign in to earn practice points and keep a daily streak.</p>
              <Button variant="outline" asChild><Link href="/sign-in?returnTo=%2Fdashboard">Sign in</Link></Button>
            </div>
          )}
      </CardContent>
    </Card>
  );
}

function Summary({ summary: { total, streak, freezeUsed, today, nextGoal, week } }: { summary: PracticeSummary }) {
  const todayId = useId();
  const reached = today.points >= today.goal;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <dl className="grid gap-4 sm:grid-cols-3">
        {[["Total", unit(total, "point")], ["Streak", unit(streak, "day")], ["Freeze", freezeUsed ? "Used this week" : "Available"]].map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-xl font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby={todayId} className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h3 id={todayId} className="text-sm font-medium">Today</h3>
          <p className="flex items-center gap-1 text-sm tabular-nums">
            {reached && <Check aria-hidden="true" className="size-4 text-success-ink" />}
            {number(today.points)} of {number(today.goal)} points{reached && ", goal reached"}
          </p>
        </div>
        {/* The line above says the same in words. */}
        <Progress aria-hidden="true" value={Math.min(100, (today.points / today.goal) * 100)} className="h-2 border border-input" />
        {nextGoal !== null && <p className="text-sm text-muted-foreground">Your goal changes to {nextGoal} points tomorrow.</p>}
      </section>
      <ol role="list" aria-label="This week" className="grid list-none grid-cols-4 gap-2 sm:grid-cols-7">
        {week.map(day => {
          const words = dayWords(day), current = day.day === today.day;
          return (
            <li key={day.day} aria-current={current ? "date" : undefined} className={cn("flex min-w-0 flex-col gap-1 rounded-md border p-2 text-center text-sm", current ? "border-foreground" : "border-input")}>
              <span aria-hidden="true" className={current ? "font-medium" : "text-muted-foreground"}>{weekday(day.day, "short")}</span>
              <span aria-hidden="true" className={cn("tabular-nums", day.points > 0 ? "font-medium" : "text-muted-foreground")}>{words.short}</span>
              <span className="sr-only">{weekday(day.day, "long")}, {words.long}</span>
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-muted-foreground">
        {total === 0 && "Solve every checked part of an Arena or community problem to earn points. "}
        One missed day a week does not end a streak. Private to you. Separate from your contest rating.
      </p>
    </div>
  );
}

function GoalDialog({ account, summary }: { account: string; summary: PracticeSummary }) {
  const { mutate } = useSWRConfig();
  const saved = summary.nextGoal ?? summary.today.goal;
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState<PracticeGoal>(saved);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const id = useId();
  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      await mutate(practiceSummaryKey(account), await savePracticeSetting(account, { dailyGoal: goal }), { revalidate: false });
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={next => { if (saving) return; setOpen(next); setGoal(saved); setFailed(false); }}>
      <DialogTrigger asChild><Button variant="outline">Edit goal</Button></DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-6 rounded-lg [&>button:last-child]:flex [&>button:last-child]:size-11 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:right-1 [&>button:last-child]:top-1 [&>button:last-child]:opacity-100">
        <DialogHeader className="space-y-2 pr-8 text-left">
          <DialogTitle>Daily goal</DialogTitle>
          <DialogDescription>A new goal starts tomorrow. Your streak needs one solved part a day, not the goal.</DialogDescription>
        </DialogHeader>
        <RadioGroup aria-label="Daily goal" value={String(goal)} onValueChange={value => setGoal(practiceGoals.find(item => String(item) === value) ?? goal)} disabled={saving} className="gap-2">
          {practiceGoals.map(item => (
            <label key={item} htmlFor={`${id}-${item}`} className="flex min-h-11 cursor-pointer items-center gap-4 rounded-md border border-input px-4 text-sm">
              <RadioGroupItem id={`${id}-${item}`} value={String(item)} className="border-foreground text-foreground" />
              {item} points a day
            </label>
          ))}
        </RadioGroup>
        {failed && <p role="alert" className="text-sm text-destructive">Your goal could not be saved. Try again.</p>}
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save goal"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
