"use client";
import { Input } from "@/components/ui/input";
import { designSystem as ds } from "@/lib/design-system";
import { typography } from "@/lib/typography";

export function StudioProblemSearch({ query, change, more }: { query: string; change: (value: string) => void; more: boolean }) {
  return <div className={ds.layout.field}>
    <label htmlFor="studio-problem-search" className={typography.label}>Find a saved problem</label>
    <Input id="studio-problem-search" type="search" placeholder="Search by title" maxLength={200} value={query}
      aria-describedby={more ? "studio-search-scope" : undefined} onChange={e => change(e.target.value)} />
    {more && <p id="studio-search-scope" className={typography.meta}>Search covers loaded problems. Load more to include older work.</p>}
  </div>;
}
export function matchingProblems<T extends { title: string }>(items: T[], query: string): T[] {
  const term = query.trim().toLowerCase();
  return term ? items.filter(item => (item.title || "Untitled problem").toLowerCase().includes(term)) : items;
}
