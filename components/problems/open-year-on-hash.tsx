"use client";

import { useEffect } from "react";

/** Opens the closed archive year an address points at, such as #ipho-2025. */
function openYear(id: string) {
  const target = id ? document.getElementById(id) : null;
  if (target instanceof HTMLDetailsElement && target.hasAttribute("data-archive-year")) target.open = true;
}

/**
 * Opens the archive year in the address on load, and the one a year chip jumps to. A chip is a client side link, which
 * changes the address without a hashchange event, so its click is caught here too.
 */
export function OpenYearOnHash() {
  useEffect(() => {
    const fromAddress = () => openYear(decodeURIComponent(window.location.hash.slice(1)));
    const fromClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (link) openYear(decodeURIComponent(link.getAttribute("href")!.slice(1)));
    };
    fromAddress();
    window.addEventListener("hashchange", fromAddress);
    document.addEventListener("click", fromClick, true);
    return () => {
      window.removeEventListener("hashchange", fromAddress);
      document.removeEventListener("click", fromClick, true);
    };
  }, []);
  return null;
}
