"use client";
import React, { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { snowAllowed } from "@/lib/christmas-snow";
import { SnowLayer } from "@/components/snow-layer";

/**
 * Puts the snow layer on the calm pages, and marks them so the lights may twinkle there. Whether anything shows at all is decided in CSS:
 * Christmas colour theme, Effects Subtle, no reduced motion. While the tab is hidden the page says so, and CSS pauses the movement.
 */
function Calm() {
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  const calm = snowAllowed(pathname, view);
  useEffect(() => {
    if (!calm) return;
    const root = document.documentElement;
    const mark = () => root.toggleAttribute("data-tab-hidden", document.hidden);
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => {
      document.removeEventListener("visibilitychange", mark);
      root.removeAttribute("data-tab-hidden");
    };
  }, [calm]);
  return calm ? <><span hidden data-calm-page="" /><SnowLayer /></> : null;
}

export function SeasonalEffects() {
  return <Suspense fallback={null}><Calm /></Suspense>;
}
