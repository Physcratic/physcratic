"use client";
import React, { useLayoutEffect, useSyncExternalStore } from "react";

/** How many What's new headings are showing snow now. While there is one, the page has none, so two snowfalls never run together. */
let headings = 0;
const listeners = new Set<() => void>();
function change(by: 1 | -1) {
  headings += by;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The Christmas theme's snow over a calm page. It leaves while a What's new heading has the snow and comes back when that closes. */
function PageSnow() {
  const taken = useSyncExternalStore(subscribe, () => headings > 0, () => false);
  return taken ? null : <div aria-hidden="true" data-snow-layer="page" data-testid="christmas-snow" className="christmas-snow" />;
}

/** The snow over a What's new heading. It takes the layer before the first paint, so not one frame shows both. */
function HeadingSnow({ children }: { children: React.ReactNode }) {
  useLayoutEffect(() => {
    change(1);
    return () => change(-1);
  }, []);
  return <div aria-hidden="true" data-snow-layer="heading" data-changelog-snow="" className="changelog-snow pointer-events-none absolute inset-0 overflow-hidden">{children}</div>;
}

/**
 * The site's one snow layer. Every snowfall is drawn through it, on the page or, with children, over a What's new heading. The looks and the
 * switches (Effects Off and reduced motion, and the Christmas colour for the page) are in app/globals.css. It takes no clicks.
 */
export function SnowLayer({ children }: { children?: React.ReactNode }) {
  return children ? <HeadingSnow>{children}</HeadingSnow> : <PageSnow />;
}
