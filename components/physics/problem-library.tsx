"use client";

import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { SlidersHorizontal, X } from "lucide-react";
import { activeFilterChips } from "@/lib/active-library-filters";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { libraryFilterHref, parseLibraryFilters, SEARCH_FIELD_ID, wantsSearchFocus, withoutSearchRequest } from "@/lib/problem-library-route";
import { corpusProblems } from "@/lib/corpus-pilot";
import {
  filterProblemsByTag,
  getTagOptions,
} from "@/lib/problem-tags";
import { Input } from "@/components/ui/input";
import { physicsTopicLabels } from "@/lib/physics-taxonomy";
import { solveTokens } from "./solve-ui";
import { TopicChips } from "./topic-chips";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { type Problem } from "@/lib/physics";
import { ratingBands } from "@/lib/rating-bands";
import { RatingBandsPopover } from "./rating-bands-popover";
import { TagFilterContext } from "./tag-filter";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CorpusCollection } from "./corpus-collection";
import { OlympiadCatalog } from "./olympiad-catalog";
import { catalogProblems } from "@/lib/corpus-catalog";
import arena from "@/lib/arena/index.json";
import { UnifiedArenaCollection } from "./unified-arena-collection";

export function ProblemLibrary({
  onReadingChange,
  readerTitleAs,
  navigateToReader = false,
  completionsEnabled = false,
  favouritesEnabled = false,
}: {
  topic?: string;
  query?: string;
  onOpen?: (problem: Problem) => void;
  /** Public library keeps its server-rendered page heading while a guided exercise is open. */
  readerTitleAs?: "h1" | "h2";
  /** Keep public archive entries as ordinary reader navigation. Dashboard inline reading is unchanged. */
  navigateToReader?: boolean;
  completionsEnabled?: boolean;
  favouritesEnabled?: boolean;
  /** Tells the page when a guided problem is open, so its title can be the page heading. */
  onReadingChange?: (reading: boolean) => void;
}) {
  const params = useSearchParams();
  const { collection, search, topic: selectedTopic, tagInput, competition, difficulty, exercise, page } = parseLibraryFilters(params);
  const pilotProblemId = corpusProblems.find(problem => problem.id === exercise)?.id;

  function updateFilters(changes: Parameters<typeof libraryFilterHref>[1], replace = false) {
    const href = libraryFilterHref(window.location.href, changes);
    if (href === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    window.history[replace ? "replaceState" : "pushState"](null, "", href);
  }
  function changeCollection(value: string) {
    updateFilters({ collection: value, exercise: "" });
  }
  function chooseTag(value: string) {
    updateFilters({ tag: value.trim().slice(0, 80) || "all" });
  }
  // While a guided problem is open, the collection tabs and filters are not shown, only the problem.
  const reading = collection === "pilot" && Boolean(pilotProblemId);
  useEffect(() => {
    onReadingChange?.(reading);
    return () => onReadingChange?.(false);
  }, [reading, onReadingChange]);
  const difficultyForCollection = (collection === "arena" || collection === "authored" || difficulty !== "unrated") ? difficulty : "all";
  const tagOptions = getTagOptions([
    ...catalogProblems,
    ...arena.problems,
    ...corpusProblems,
  ]);

  // The page of the open list is in the URL, so back, reload and a shared link keep it. Page 1 has no parameter.
  function changePage(value: number, replace = false) {
    updateFilters({ page: String(value) }, replace);
  }

  // The header's Search opens the library with search=1. Put the cursor in the box, then drop the request from the URL.
  const searchRequested = wantsSearchFocus(params);
  useEffect(() => {
    if (!searchRequested) return;
    document.getElementById(SEARCH_FIELD_ID)?.focus();
    window.history.replaceState(null, "", withoutSearchRequest(window.location.href));
  }, [searchRequested]);

  function reset() {
    updateFilters({ q: "", tag: "all", difficulty: "all", competition: "" });
  }

  // Under 640px the filters live in a bottom sheet behind one Filters button, so the list starts near the top. The
  // fields are drawn in one place at a time, the card or the sheet, so every id and label stays unique.
  const [sheetOpen, setSheetOpen] = useState(false);
  const filtersButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!sheetOpen) return;
    const wide = window.matchMedia("(min-width: 640px)");
    const close = () => { if (wide.matches) setSheetOpen(false); };
    close();
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [sheetOpen]);
  const chips = activeFilterChips({ topic: selectedTopic, competition, difficulty: difficultyForCollection, catalog: collection === "catalog" });

  const filterFields = (
    <>
      {collection === "catalog" && (
        <Field className="sm:w-48">
          <FieldLabel htmlFor="competition-filter">
            Competition
          </FieldLabel>
          <Input
            id="competition-filter"
            className="h-11"
            type="search"
            placeholder="e.g. IPhO 2025"
            aria-controls="catalog-results"
            value={competition}
            maxLength={100}
            onChange={(event) => updateFilters({ competition: event.target.value }, true)}
          />
        </Field>
      )}
      <Field className="sm:w-48">
        <FieldLabel htmlFor="topic-filter">Tag</FieldLabel>
        <Input id="topic-filter" className="h-11" list="problem-tag-options" maxLength={80} value={tagInput === "all" ? "" : tagInput} placeholder="All tags" onChange={e => updateFilters({ tag: e.target.value.slice(0, 80) || "all" }, true)} />
        <datalist id="problem-tag-options">{tagOptions.map(tag => <option key={tag} value={tag} />)}</datalist>
      </Field>
      <Field className="sm:w-60">
        <FieldLabel htmlFor="difficulty-filter">
          Rating band
        </FieldLabel>
        <Select value={difficultyForCollection} onValueChange={value => updateFilters({ difficulty: value })}>
          <SelectTrigger id="difficulty-filter" className="h-11">
            <SelectValue>
              {difficultyForCollection === "unrated" ? "Unrated" : ratingBands.find((band) => band.id === difficultyForCollection)?.name ?? (difficultyForCollection === "all" ? "All ratings" : "Rating band")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All ratings</SelectItem>
              {(collection === "arena" || collection === "authored") && <SelectItem value="unrated">Unrated</SelectItem>}
              {ratingBands.map((band) => (
                <SelectItem key={band.id} value={band.id}>
                  {band.name}, {band.range}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    </>
  );
  const tagStatus = selectedTopic !== "all" && (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <p role="status" className="text-base">Showing problems tagged <strong>{selectedTopic}</strong>.</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => chooseTag("all")}>
        Clear tag filter
      </Button>
    </div>
  );

  return (
    <TagFilterContext.Provider value={{ active: selectedTopic, toggle: chooseTag }}>
    <div className={`flex min-w-0 flex-col gap-7 ${solveTokens}`}>
      <Tabs
        value={collection}
        onValueChange={changeCollection}
        className="flex min-w-0 flex-col gap-6"
      >
        {!reading && <>
        <div className="flex min-w-0 flex-col gap-3">
          <TabsList
            aria-label="Problem collections"
            className="h-auto w-fit max-w-full flex-wrap"
          >
            <TabsTrigger className="min-h-11" value={collection === "authored" ? "authored" : "arena"}>
              Physcratic Arena
            </TabsTrigger>
            <TabsTrigger className="min-h-11 gap-2" value="catalog">
              <span>Olympiad archive</span>{" "}
              <span className="tabular-nums">{filterProblemsByTag(catalogProblems, selectedTopic).length}</span>
            </TabsTrigger>
            <TabsTrigger className="min-h-11 gap-2" value="pilot">
              <span>Guided exercises</span>{" "}
              <span className="tabular-nums">{filterProblemsByTag(corpusProblems, selectedTopic).length}</span>
            </TabsTrigger>
          </TabsList>
        </div>
        {/* Under 640px the card loses its frame and heading, and only the search box, the Filters button and the chips show. */}
        <Card className="shadow-none max-sm:border-0 max-sm:bg-transparent max-sm:!shadow-none">
          <CardHeader className="pb-4 max-sm:sr-only">
            <CardTitle>
              <h2 className="text-lg font-medium">Search & filters</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex min-w-0 flex-col gap-5 max-sm:gap-3 max-sm:p-0">
            {!sheetOpen && <div className="flex min-w-0 flex-col max-sm:hidden"><TopicChips topics={physicsTopicLabels} value={selectedTopic} onChange={chooseTag} /></div>}
            <FieldGroup className="max-sm:flex-row max-sm:items-end max-sm:gap-2 sm:flex-row sm:flex-wrap sm:items-end">
              <Field className="min-w-0 flex-1">
                <FieldLabel htmlFor={SEARCH_FIELD_ID}>Find a problem</FieldLabel>
                <Input
                  id={SEARCH_FIELD_ID}
                  className="h-11"
                  maxLength={200}
                  placeholder="Search by problem or tag…"
                  value={search}
                  onChange={(event) => updateFilters({ q: event.target.value }, true)}
                />
              </Field>
              <Button
                ref={filtersButton}
                type="button"
                variant="outline"
                className="min-h-11 shrink-0 gap-2 sm:hidden"
                aria-haspopup="dialog"
                aria-expanded={sheetOpen}
                onClick={() => setSheetOpen(true)}
              >
                <SlidersHorizontal aria-hidden="true" />
                Filters
                {/* The name is the visible words, "Filters 2 on", so voice control matches what is on screen. */}
                {chips.length > 0 && <><span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 text-xs font-semibold tabular-nums text-background">{chips.length}</span><span className="sr-only"> on</span></>}
              </Button>
              {!sheetOpen && <div className="contents max-sm:hidden">{filterFields}</div>}
            </FieldGroup>
            {chips.length > 0 && (
              <ul aria-label="Filters on" className="flex flex-wrap gap-2 sm:hidden">
                {chips.map((chip) => (
                  <li key={chip.key}>
                    <button
                      type="button"
                      aria-label={`Remove filter ${chip.label}`}
                      onClick={() => updateFilters(chip.clear)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-input bg-background pl-3 pr-2 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      {chip.label}
                      <X aria-hidden="true" className="size-4 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!sheetOpen && <div className="flex flex-col max-sm:hidden">
              {tagStatus}
              <div className="mt-2">
                <RatingBandsPopover />
              </div>
            </div>}
          </CardContent>
        </Card>
        <DialogPrimitive.Root open={sheetOpen} onOpenChange={setSheetOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:animate-none" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              // Focus goes back to the Filters button, which opened the sheet without being a Radix trigger.
              onCloseAutoFocus={(event) => { if (filtersButton.current?.offsetParent) { event.preventDefault(); filtersButton.current.focus(); } }}
              className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-xl border-t bg-card text-card-foreground shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom motion-reduce:animate-none ${solveTokens}`}
            >
              <div className="flex items-center justify-between gap-3 border-b px-4 py-2">
                <DialogPrimitive.Title className="text-lg font-medium">Filters</DialogPrimitive.Title>
                <DialogPrimitive.Close asChild>
                  <Button type="button" variant="ghost" size="icon" aria-label="Close filters">
                    <X aria-hidden="true" />
                  </Button>
                </DialogPrimitive.Close>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
                <TopicChips topics={physicsTopicLabels} value={selectedTopic} onChange={chooseTag} />
                <FieldGroup>{filterFields}</FieldGroup>
                {tagStatus}
                <RatingBandsPopover />
              </div>
              <div className="flex gap-3 border-t px-4 py-3">
                <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={chips.length === 0} onClick={() => updateFilters({ tag: "all", difficulty: "all", competition: "" })}>
                  Clear filters
                </Button>
                <DialogPrimitive.Close asChild>
                  <Button type="button" className="min-h-11 flex-1">Show problems</Button>
                </DialogPrimitive.Close>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
        </>}
        {favouritesEnabled && (collection === "arena" || collection === "authored") && <Button asChild variant="outline" className="min-h-11 w-fit"><Link href="/dashboard#problem-favourites">View your favourites</Link></Button>}
        <TabsContent value="authored" className="min-w-0">
          <UnifiedArenaCollection query={search} topic={selectedTopic} difficulty={difficultyForCollection} source="authored" onReset={reset} completionsEnabled={completionsEnabled} page={page} onPageChange={changePage} />
        </TabsContent>
        <TabsContent value="arena" className="min-w-0">
          <UnifiedArenaCollection
            query={search}
            topic={selectedTopic}
            difficulty={difficultyForCollection}
            completionsEnabled={completionsEnabled}
            onReset={reset}
            page={page}
            onPageChange={changePage}
          />
        </TabsContent>
        <TabsContent value="catalog" className="min-w-0">
          <OlympiadCatalog
            navigateToReader={navigateToReader}
            query={search}
            topic={selectedTopic}
            competition={competition}
            difficulty={difficultyForCollection}
            onReset={reset}
            page={page}
            onPageChange={changePage}
            onOpenImported={(id) => {
              updateFilters({ collection: "pilot", exercise: id });
            }}
          />
        </TabsContent>
        <TabsContent
          value="pilot"
          forceMount
          hidden={collection !== "pilot"}
          className="min-w-0"
        >
          <CorpusCollection
            titleAs={readerTitleAs ?? (reading ? "h1" : "h2")}
            activeProblemId={pilotProblemId}
            onActiveProblemChange={id => updateFilters({ exercise: id ?? "" })}
            query={search}
            topic={selectedTopic}
            difficulty={difficultyForCollection}
            onReset={reset}
            // This tab stays mounted while hidden, and must not read or correct another tab's page.
            page={collection === "pilot" ? page : 1}
            onPageChange={changePage}
          />
        </TabsContent>
      </Tabs>
    </div>
    </TagFilterContext.Provider>
  );
}
