"use client";

import { useSyncExternalStore } from "react";
import { latestRelease } from "@/lib/changelog";
import { readSeenRelease, writeSeenRelease } from "@/lib/changelog-visit";

const SEEN_EVENT = "physcratic:changelog-seen";
const storage = () => window.localStorage;

/** Remembers the latest release as seen, and tells every dot on the page. */
export function markLatestSeen(): boolean {
  const kept = writeSeenRelease(latestRelease.id, storage);
  window.dispatchEvent(new Event(SEEN_EVENT));
  return kept;
}

function subscribe(onChange: () => void) {
  window.addEventListener(SEEN_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SEEN_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** With storage blocked it answers true, so the dot does not stay on for ever. */
function snapshot() {
  const seen = readSeenRelease(storage);
  return seen === undefined || seen === latestRelease.id;
}

export const useLatestSeen = () => useSyncExternalStore(subscribe, snapshot, () => true);
