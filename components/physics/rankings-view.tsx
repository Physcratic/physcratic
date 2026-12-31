"use client";

import { useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RANKINGS_SEARCH_MAX_LENGTH } from "@/lib/rankings";
import { Rankings, RANKINGS_COMING_SOON } from "./rankings";

/** The Rankings page: its heading, the search box once the list is shown, and the list. */
export function RankingsView() {
  const [search, setSearch] = useState("");
  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-0.04em] sm:text-[27px]">Rankings</h1>
        {!RANKINGS_COMING_SOON && (
          <Field className="w-full sm:w-72">
            <FieldLabel htmlFor="ranking-search" className="sr-only">
              Search contestants
            </FieldLabel>
            <Input
              id="ranking-search"
              type="search"
              maxLength={RANKINGS_SEARCH_MAX_LENGTH}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search contestants…"
              aria-controls="rankings-table"
            />
          </Field>
        )}
      </div>
      <Rankings search={search} onSearchChange={setSearch} />
    </div>
  );
}
