"use client";
import React, { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { snowAllowed } from "@/lib/christmas-snow";
import { SnowLayer } from "@/components/snow-layer";

/** Puts the snow layer on the calm pages. Whether it shows at all is decided in CSS: Christmas colour theme, Effects Subtle, no reduced motion. */
function Snow() {
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  return snowAllowed(pathname, view) ? <SnowLayer /> : null;
}

export function SeasonalEffects() {
  return <Suspense fallback={null}><Snow /></Suspense>;
}
