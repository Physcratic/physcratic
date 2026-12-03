"use client";

import React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function DeletedAuthor() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="min-h-11 rounded px-1 text-foreground underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          [deleted]
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Deleted author" className="w-auto max-w-[calc(100vw-2rem)] text-sm">
        This account has been deleted.
      </PopoverContent>
    </Popover>
  );
}
