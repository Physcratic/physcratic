"use client";

import { useMemo, useState } from "react";
import { ChevronDown, PenLine } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ForumText } from "./forum-text";
import { forumBodyLimit, forumCategories, forumTitleLimit, type ForumCategory } from "@/lib/forums";

export function ForumComposer() {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ForumCategory>("physics");
  const [body, setBody] = useState("");
  const preview = useMemo(() => body.trim() && <ForumText value={body} />, [body]);

  return (
    <details className="group/composer">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
        <PenLine aria-hidden="true" className="size-4" />
        Try the composer
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/composer:rotate-180" />
      </summary>
      <div className="mt-4 grid gap-5 rounded-lg bg-muted/50 p-4 sm:p-5 md:grid-cols-2">
        <fieldset className="min-w-0 space-y-4">
          <legend className="sr-only">Post draft</legend>
          <div className="space-y-1.5">
            <label htmlFor="forum-title" className="text-sm font-medium">Title</label>
            <Input id="forum-title" className="min-h-11 border-ring/70 bg-background" value={title} maxLength={forumTitleLimit} onChange={event => setTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="forum-category" className="text-sm font-medium">Category</label>
            <select id="forum-category" value={category} onChange={event => setCategory(event.target.value as ForumCategory)} className="block min-h-11 w-full rounded-md border border-ring/70 bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {Object.entries(forumCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="forum-body" className="text-sm font-medium">Body</label>
            <Textarea id="forum-body" className="min-h-28 border-ring/70 bg-background" value={body} maxLength={forumBodyLimit} onChange={event => setBody(event.target.value)} aria-describedby="forum-body-help" />
            <p id="forum-body-help" className="text-sm text-muted-foreground">Put <kbd>$$</kbd> before and after an equation.</p>
          </div>
        </fieldset>
        <section aria-labelledby="forum-preview" className="min-w-0 space-y-2 rounded-md bg-background p-4">
          <h2 id="forum-preview" className="font-semibold">Preview</h2>
          <p className="text-sm text-muted-foreground">This draft is only shown here. Posting is unavailable.</p>
          {(title.trim() || preview) && (
            <div className="min-w-0 space-y-2 border-t pt-3">
              <p className="text-sm text-muted-foreground">{forumCategories[category]}</p>
              {title.trim() && <p className="font-semibold [overflow-wrap:anywhere]">{title}</p>}
              {preview}
            </div>
          )}
        </section>
      </div>
    </details>
  );
}
