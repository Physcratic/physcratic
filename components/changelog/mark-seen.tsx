"use client";

import { useEffect } from "react";
import { markLatestSeen } from "./use-latest-seen";

/** Opening the changelog page counts as seeing the latest release. */
export function MarkSeen() {
  useEffect(() => {
    markLatestSeen();
  }, []);
  return null;
}
