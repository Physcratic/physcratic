import { contestStatus, type PublishedContest } from "./dashboard-data";

export function groupPublishedContests(contests: readonly PublishedContest[], now: number) {
  const groups: Record<"live" | "upcoming" | "past", PublishedContest[]> = { live: [], upcoming: [], past: [] };
  for (const contest of contests) groups[contestStatus(contest, now)].push(contest);
  const start = (contest: PublishedContest) => Date.parse(contest.startsAt);
  const tie = (a: PublishedContest, b: PublishedContest) => a.id.localeCompare(b.id);
  groups.live.sort((a, b) => (start(a) + a.durationMinutes * 60000) - (start(b) + b.durationMinutes * 60000) || tie(a, b));
  groups.upcoming.sort((a, b) => start(a) - start(b) || tie(a, b));
  groups.past.sort((a, b) => start(b) - start(a) || tie(a, b));
  return groups;
}

export function moveContestProblem(ids: readonly string[], id: string, direction: -1 | 1) {
  const index = ids.indexOf(id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= ids.length) return [...ids];
  const reordered = [...ids];
  [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
  return reordered;
}
