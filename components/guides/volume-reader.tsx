"use client";

import { useState } from "react";
import { PdfReader } from "@/components/pdf/pdf-reader";
import { Rail, RailItem } from "@/components/guides/rail";
import { asideArea, mainArea, railArea, railSticky } from "@/components/guides/styles";
import { chapterAt } from "@/lib/pdf-reader";
import type { GuideChapter } from "@/lib/guides/editions";
import { cn } from "@/lib/utils";

/**
 * The frame of an available volume: the chapter jump list on the left, sticky, with the chapter being read marked,
 * the reader in the middle, and the details passed in from the server on the right.
 */
export function VolumeReader({ file, label, chapters, pages, aside }: { file: string; label: string; chapters: GuideChapter[]; pages: number; aside: React.ReactNode }) {
  const [page, setPage] = useState(1);
  const current = chapterAt(chapters, page);
  return (
    <>
      <div data-area="rail" className={railArea}>
        <div className={cn(railSticky, "md:-mx-1 md:max-h-[calc(100dvh-64px)] md:overflow-y-auto md:px-1")}>
          {/* From 768 px. On a phone the reader's own chapter jump does this job in less room. */}
          <Rail title="Chapters" count={chapters.length} phone="hidden">
            <ol data-chapter-rail="" className="flex flex-col gap-1">
              {chapters.map((chapter, index) => (
                <RailItem
                  key={`${chapter.page}-${chapter.title}`}
                  number={index + 1}
                  href={`#page=${chapter.page}`}
                  title={chapter.title}
                  detail={String(chapter.page)}
                  detailLabel={`page ${chapter.page}`}
                  detailInline
                  current={current === index}
                  currentKind="location"
                />
              ))}
            </ol>
          </Rail>
        </div>
      </div>
      <div data-area="main" className={mainArea}>
        <PdfReader file={file} label={label} chapters={chapters} pages={pages} syncHash downloadIsPrimary mobileBar showActions={false} onPageChange={setPage} chapterJumpClassName="md:hidden" />
      </div>
      <div data-area="aside" className={asideArea}>{aside}</div>
    </>
  );
}
