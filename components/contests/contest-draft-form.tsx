"use client";

import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Save, Send } from "lucide-react";
import { moveContestProblem } from "@/lib/contest-discovery";
import { requestFailureMessage } from "@/lib/request-failure";
import {
  contestAdminDraftSchema,
  testContestDraft,
  type ContestDraftInput,
  type ContestProblemOption,
  type ContestSummary,
} from "@/lib/contest-contracts";
import { fetchJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";

export function ContestDraftForm({
  contest,
  problems,
  onSaved,
  onCancel,
  onPublish,
}: {
  contest?: ContestSummary;
  problems: ContestProblemOption[];
  onSaved: (contest: ContestSummary) => Promise<unknown>;
  onPublish: (contest: ContestSummary) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ContestDraftInput>(
    contest
      ? {
          name: contest.name,
          description: contest.description,
          durationMinutes: contest.durationMinutes,
          launchOnPublish: contest.launchOnPublish,
          startsAt: contest.startsAt,
          problemIds: contest.problemIds,
          ...(contest.rated ? { rated: true } : {}),
        }
      : { name: "", description: "", durationMinutes: 60, launchOnPublish: true, startsAt: null, problemIds: [] },
  );
  const [savedContest, setSavedContest] = useState(contest);
  const [savedDraft, setSavedDraft] = useState(contest ? JSON.stringify(draft) : null);
  const dirty = JSON.stringify(draft) !== savedDraft;
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    const parsed = contestAdminDraftSchema.safeParse(draft);
    if (!parsed.success) {
      setInvalidFields(
        parsed.error.issues.map((issue) => String(issue.path[0])),
      );
      setError(parsed.error.issues.map((issue) => issue.message).join(" "));
      return;
    }
    setInvalidFields([]);
    setBusy(true);
    try {
      const response = await fetchJson<{ contest: ContestSummary }>(
        savedContest ? `/api/contests/admin/${savedContest.id}` : "/api/contests/admin",
        {
          method: savedContest ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            savedContest
              ? { version: savedContest.version, draft: parsed.data }
              : parsed.data,
          ),
        },
      );
      setSavedContest(response.contest);
      setSavedDraft(JSON.stringify(parsed.data));
      setNotice("Draft saved. Review it before publishing.");
      try { await onSaved(response.contest); } catch { setNotice("Draft saved. The contest list could not refresh."); }
    } catch (reason) {
      setError(requestFailureMessage(reason, {
        lead: "Couldn't save the draft.", uncertainLead: "Saving wasn't confirmed.",
        after: "Your changes are kept in this form.",
        ifUncertain: "Check your saved contests before trying again.",
      }));
    } finally {
      setBusy(false);
    }
  }
  const selected = draft.problemIds
    .map((id) => problems.find((problem) => problem.id === id))
    .filter((problem) => problem !== undefined);
  const available = problems.filter((problem) => Boolean(problem.rated) === Boolean(draft.rated));
  const filtered = available.filter((problem) =>
    `${problem.title} ${problem.topic}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  function reorderProblem(id: string, direction: -1 | 1) {
    const reordered = moveContestProblem(draft.problemIds, id, direction);
    setDraft({ ...draft, problemIds: reordered });
    const index = reordered.indexOf(id);
    const focusDirection = direction === -1 && index === 0 ? "down" : direction === 1 && index === reordered.length - 1 ? "up" : direction === -1 ? "up" : "down";
    window.requestAnimationFrame(() => document.getElementById(`order-${focusDirection}-${id}`)?.focus());
  }
  const fieldInvalid = (field: string) => invalidFields.includes(field);
  return (
    <form
      onSubmit={save}
      aria-label={savedContest ? "Edit contest draft" : "Create contest draft"}
      className="flex flex-col gap-6"
    >
      {!contest && draft.problemIds.length === 0 && testContestDraft.problemIds.every(id => problems.some(problem => problem.id === id)) && (
        <div><Button type="button" variant="outline" disabled={busy} onClick={() => {
          setDraft({ ...draft, durationMinutes: testContestDraft.durationMinutes, problemIds: [...testContestDraft.problemIds], rated: false });
          setNotice("Seven-day duration and archive problems added. You can edit both.");
        }}>Use seven-day archive set</Button></div>
      )}
      <FieldGroup>
        <Field data-invalid={fieldInvalid("name")}>
          <FieldLabel htmlFor="contest-name">Contest name</FieldLabel>
          <Input
            id="contest-name"
            value={draft.name}
            maxLength={120}
            required
            minLength={3}
            disabled={busy}
            aria-invalid={fieldInvalid("name")}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
          />
        </Field>
        <Field data-invalid={fieldInvalid("description")}>
          <FieldLabel htmlFor="contest-description">Description</FieldLabel>
          <Textarea
            id="contest-description"
            value={draft.description}
            required
            minLength={10}
            maxLength={2000}
            rows={3}
            disabled={busy}
            aria-invalid={fieldInvalid("description")}
            onChange={(event) =>
              setDraft({ ...draft, description: event.target.value })
            }
          />
        </Field>
        <Field data-invalid={fieldInvalid("durationMinutes")}>
          <FieldLabel htmlFor="contest-duration">
            Duration in minutes
          </FieldLabel>
          <Input
            id="contest-duration"
            type="number"
            min={5}
            max={43200}
            step={1}
            required
            value={draft.durationMinutes || ""}
            disabled={busy}
            aria-invalid={fieldInvalid("durationMinutes")}
            onChange={(event) =>
              setDraft({
                ...draft,
                durationMinutes: Number(event.target.value),
              })
            }
          />
          <FieldDescription>
            10080 minutes is exactly 7 days. Everyone shares the same closing
            time.
          </FieldDescription>
        </Field>
        {problems.some((problem) => problem.rated) && <Field orientation="horizontal">
            <Checkbox id="contest-rated" checked={draft.rated === true} disabled={busy}
              onCheckedChange={(checked) => setDraft({ ...draft, rated: checked === true, problemIds: [] })} />
            <FieldContent>
              <FieldLabel htmlFor="contest-rated">Rated alpha contest</FieldLabel>
              <FieldDescription>Uses fresh alpha problems and changes player Elo.</FieldDescription>
            </FieldContent>
        </Field>}
        <Field orientation="horizontal">
          <Checkbox
            id="contest-launch"
            checked={draft.launchOnPublish}
            disabled={busy}
            onCheckedChange={(checked) =>
              setDraft({ ...draft, launchOnPublish: checked === true })
            }
          />
          <FieldContent>
            <FieldLabel htmlFor="contest-launch">
              Start when published
            </FieldLabel>
            <FieldDescription>
              The timer starts only after the publication confirmation.
            </FieldDescription>
          </FieldContent>
        </Field>
        {!draft.launchOnPublish && (
          <Field data-invalid={fieldInvalid("startsAt")}>
            <FieldLabel htmlFor="contest-start">
              Start date and time in UTC
            </FieldLabel>
            <Input
              id="contest-start"
              type="datetime-local"
              required
              disabled={busy}
              aria-invalid={fieldInvalid("startsAt")}
              value={draft.startsAt?.slice(0, 16) ?? ""}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  startsAt: event.target.value
                    ? `${event.target.value}:00.000Z`
                    : null,
                })
              }
            />
          </Field>
        )}
        <FieldSet>
          <FieldLegend>{draft.rated ? "Fresh alpha problems" : "Archive problems"}</FieldLegend>
          <FieldDescription>
            Choose up to 12. Selection order is the contest order. Each checked
            answer part is 1 point.
          </FieldDescription>
          <Field>
            <FieldLabel htmlFor="contest-problem-search">
              {draft.rated ? "Search alpha problems" : "Search the archive"}
            </FieldLabel>
            <Input
              id="contest-problem-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </Field>
          <FieldGroup className="max-h-72 overflow-y-auto rounded-lg border border-border p-4">
            {filtered.map((problem) => (
              <Field key={problem.id} orientation="horizontal">
                <Checkbox
                  id={`pick-${problem.id}`}
                  checked={draft.problemIds.includes(problem.id)}
                  disabled={
                    busy ||
                    (draft.problemIds.length >= 12 &&
                      !draft.problemIds.includes(problem.id))
                  }
                  onCheckedChange={(checked) =>
                    setDraft({
                      ...draft,
                      problemIds:
                        checked === true
                          ? [...draft.problemIds, problem.id]
                          : draft.problemIds.filter((id) => id !== problem.id),
                    })
                  }
                />
                <FieldContent>
                  <FieldLabel htmlFor={`pick-${problem.id}`}>
                    {problem.title}
                  </FieldLabel>
                  <FieldDescription>
                    {problem.topic}, {problem.points}{" "}
                    {problem.points === 1 ? "point" : "points"}
                  </FieldDescription>
                </FieldContent>
              </Field>
            ))}
            {!filtered.length && (
              <p className="text-sm text-muted-foreground">
                No matching problems.
              </p>
            )}
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            {selected.length} selected,{" "}
            {selected.reduce((total, problem) => total + problem.points, 0)}{" "}
            points
          </p>
          <ol aria-label="Contest problem order" className="flex flex-col divide-y divide-border rounded-md border text-sm">
            {selected.map((problem, index) => (
              <li key={problem.id} className="flex items-center justify-between gap-3 px-3 py-1">
                <span className="min-w-0">{index + 1}. {problem.title}</span>
                <div className="flex shrink-0 gap-1">
                  <Button id={`order-up-${problem.id}`} type="button" variant="ghost" size="icon" disabled={busy || index === 0} aria-label={`Move ${problem.title} up`} onClick={() => reorderProblem(problem.id, -1)}><ArrowUp aria-hidden="true" /></Button>
                  <Button id={`order-down-${problem.id}`} type="button" variant="ghost" size="icon" disabled={busy || index === selected.length - 1} aria-label={`Move ${problem.title} down`} onClick={() => reorderProblem(problem.id, 1)}><ArrowDown aria-hidden="true" /></Button>
                </div>
              </li>
            ))}
          </ol>
        </FieldSet>
      </FieldGroup>
      {error && <FieldError>{error}</FieldError>}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || !draft.problemIds.length}>
          <Save aria-hidden="true" data-icon="inline-start" />
          {busy ? "Saving draft…" : "Save draft"}
        </Button>
        {savedContest && <Button type="button" disabled={busy || dirty} onClick={() => onPublish(savedContest)}><Send aria-hidden="true" data-icon="inline-start" />Review and publish</Button>}
        {savedContest && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={busy}
          >
            New draft
          </Button>
        )}
      </div>
      {savedContest && dirty && <p className="text-sm text-muted-foreground">Save your changes before publishing.</p>}
    </form>
  );
}
