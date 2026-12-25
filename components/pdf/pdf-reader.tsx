"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Download } from "lucide-react";
import { field, primaryAction, secondaryAction } from "@/components/guides/styles";
import { Skeleton } from "@/components/ui/skeleton";
import { chapterAt, clampPage, pageFromHash, parsePageInput } from "@/lib/pdf-reader";
import { cn } from "@/lib/utils";

const PdfPageViewer = dynamic(() => import("@/components/physics/pdf-page-viewer"), {
  ssr: false,
  loading: () => <Skeleton className="aspect-[3/4] w-full" />,
});

export interface PdfReaderChapter {
  title: string;
  /** 1-based start page. */
  page: number;
}

export interface PdfReaderProps {
  /** Same origin URL of the PDF. Open PDF and Download PDF link here too. */
  file: string;
  /** Names the document for screen readers, for example the handout title. */
  label: string;
  /** Optional chapter starts, in page order. Adds the chapter jump. */
  chapters?: PdfReaderChapter[];
  /** Page count when it is known before the PDF loads. The PDF's own count replaces it. */
  pages?: number;
  /** Keep the page in the address as #page=N, and follow links to #page=N on the same page. */
  syncHash?: boolean;
  /** Download PDF is the main action of the page and gets the accent colour. */
  downloadIsPrimary?: boolean;
  /** Below 640 px the page controls and Download PDF sit in a bar at the bottom of the screen. */
  mobileBar?: boolean;
  /** Show Open PDF and Download PDF above the reader. Off when the page shows them beside it. */
  showActions?: boolean;
  /** Called with the page shown, for a chapter list outside the reader. */
  onPageChange?: (page: number) => void;
  /** Extra classes for the chapter jump, for example to hide it where the page shows a chapter list instead. */
  chapterJumpClassName?: string;
}

const iconAction = `${secondaryAction} size-11 shrink-0 px-0 disabled:border-border disabled:bg-muted disabled:text-muted-foreground`;

/**
 * One page at a time on top of PdfPageViewer, so a document of hundreds of pages keeps a single canvas. Previous and
 * next, a go to page field, an optional chapter jump, the left and right arrow keys inside the reader, and Open PDF
 * and Download PDF that always stay visible as the fallback.
 */
export function PdfReader({ file, label, chapters = [], pages: knownPages, syncHash = false, downloadIsPrimary = false, mobileBar = false, showActions = true, onPageChange, chapterJumpClassName }: PdfReaderProps) {
  const id = useId();
  const top = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState<number | null>(knownPages ?? null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const go = useCallback((target: number, scroll = true) => {
    setPage((current) => {
      const next = clampPage(target, pages);
      return next === current ? current : next;
    });
    setError("");
    if (scroll && top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start" });
  }, [pages]);

  // Start on #page=N and follow later links to #page=N.
  useEffect(() => {
    if (!syncHash) return;
    const follow = () => {
      const target = pageFromHash(window.location.hash);
      if (target !== null) {
        setPage(clampPage(target, pages));
        top.current?.scrollIntoView({ block: "start" });
      }
    };
    const initial = pageFromHash(window.location.hash);
    if (initial !== null) setPage(clampPage(initial, pages));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [syncHash, pages]);

  useEffect(() => {
    if (!syncHash) return;
    const hash = page === 1 ? "" : `#page=${page}`;
    if (window.location.hash !== hash) window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${hash}`);
  }, [syncHash, page]);

  useEffect(() => { onPageChange?.(page); }, [page, onPageChange]);

  function onKeyDown(event: React.KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (target.closest("input, select, textarea") || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" && page > 1) { event.preventDefault(); go(page - 1, false); }
    if (event.key === "ArrowRight" && (pages === null || page < pages)) { event.preventDefault(); go(page + 1, false); }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const target = parsePageInput(draft, pages);
    if (target === null) {
      setError(pages === null ? "Enter a page number." : `Enter a page from 1 to ${pages}.`);
      return;
    }
    setDraft("");
    go(target);
  }

  const current = chapterAt(chapters, page);
  const status = pages === null ? `Page ${page}` : `Page ${page} of ${pages}`;
  const download = (
    <a href={file} download data-control="" className={downloadIsPrimary ? primaryAction : secondaryAction}>
      <Download aria-hidden="true" />
      Download PDF
    </a>
  );

  return (
    <section aria-label={`${label} reader`} className="flex min-w-0 flex-col gap-4" onKeyDown={onKeyDown}>
      <div ref={top} className="scroll-mt-4" />
      {showActions && (
        <div className="flex flex-wrap gap-2">
          <a href={`${file}#page=${page}`} target="_blank" rel="noopener noreferrer" data-control="" className={secondaryAction}>
            <ArrowUpRight aria-hidden="true" />
            Open PDF
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <div className={cn(mobileBar && "hidden sm:block")}>{download}</div>
        </div>
      )}

      {/* One toolbar: the pager, then the chapter jump, then go to page. Every control is 44 px tall. */}
      <div className="flex flex-wrap items-end gap-4">
        <nav
          aria-label={`${label} pages`}
          data-mobile-bar={mobileBar ? "" : undefined}
          className={cn(
            "flex items-center gap-2",
            mobileBar && "fixed inset-x-0 bottom-0 z-40 border-t bg-background px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] sm:static sm:border-0 sm:p-0",
          )}
        >
          <button type="button" className={iconAction} aria-label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}>
            <ArrowLeft aria-hidden="true" />
          </button>
          <p aria-live="polite" className="min-w-0 whitespace-nowrap px-2 text-sm font-medium tabular-nums">{status}</p>
          <button type="button" className={iconAction} aria-label="Next page" disabled={pages !== null && page >= pages} onClick={() => go(page + 1)}>
            <ArrowRight aria-hidden="true" />
          </button>
          {mobileBar && <div className="ml-auto shrink-0 sm:hidden">{download}</div>}
        </nav>
        {chapters.length > 0 && (
          <div className={cn("flex min-w-0 flex-1 basis-48 flex-col gap-1", chapterJumpClassName)}>
            <label htmlFor={`${id}-chapter`} className="text-sm font-medium">Chapter</label>
            <select
              id={`${id}-chapter`}
              className={cn(field, "w-full min-w-0")}
              value={current === null ? "" : String(current)}
              onChange={(event) => go(event.target.value === "" ? 1 : chapters[Number(event.target.value)].page)}
            >
              <option value="">Start of the document</option>
              {chapters.map((chapter, index) => (
                <option key={`${chapter.page}-${chapter.title}`} value={String(index)}>
                  {chapter.title}, page {chapter.page}
                </option>
              ))}
            </select>
          </div>
        )}
        <form className="flex flex-col gap-1" onSubmit={submit} noValidate>
          <label htmlFor={`${id}-page`} className="text-sm font-medium">Go to page</label>
          <div className="flex gap-2">
            <input
              id={`${id}-page`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              className={cn(field, "w-24")}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setError(""); }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            <button type="submit" className={secondaryAction}>Go</button>
          </div>
        </form>
      </div>
      <p id={`${id}-error`} role="alert" className={cn("text-sm text-destructive", !error && "sr-only")}>{error}</p>

      {/* A named group, because a label on a plain div is not allowed and is lost while the page is still loading. The
          PDF's own links (its contents and title page) are not drawn here: pdf.js gives them no name and they are far
          smaller than 44 by 44. The chapter jump covers the contents, and they still work in Open PDF and the download. */}
      <div role="group" tabIndex={0} aria-label={`${status}. Use the left and right arrow keys to turn pages.`} className="[&_.annotationLayer]:hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background">
        <PdfPageViewer file={file} page={page} label={`${label}, page ${page}`} onPages={setPages} />
      </div>
    </section>
  );
}
