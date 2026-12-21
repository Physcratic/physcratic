"use client";

import { useEffect, useState } from "react";
import { ACCENT_BUTTON_SELECTOR, WATCHED_HEADING_SELECTOR, hideMobileCta, mobileCtaBandMargin, type MobileCtaScreen } from "@/lib/coaching/mobile-cta";

/**
 * The fixed "Get a consultation" bar for small screens. It steps aside while another orange button or the footer is
 * on screen, and while a heading passes through the band it sits on, so it is never a second orange button and never
 * covers a heading or the footer text.
 */
export function CoachingMobileCta({ label }: { label: string }) {
  const [onScreen, setOnScreen] = useState<MobileCtaScreen>({ hero: false, footer: false, button: false, heading: false });
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    // Each watcher keeps the set of its elements on screen, so one leaving never clears another still there.
    const watch = (key: "footer" | "button" | "heading", elements: Element[], rootMargin?: string) => {
      const seen = new Set<Element>();
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) seen.add(entry.target);
          else seen.delete(entry.target);
        }
        setOnScreen((current) => ({ ...current, [key]: seen.size > 0 }));
      }, rootMargin ? { rootMargin } : undefined);
      for (const element of elements) observer.observe(element);
      return observer;
    };
    const footer = watch("footer", [...document.querySelectorAll("footer")]);
    const buttons = watch("button", [...document.querySelectorAll(ACCENT_BUTTON_SELECTOR)]);
    let headings = watch("heading", [...document.querySelectorAll(WATCHED_HEADING_SELECTOR)], mobileCtaBandMargin(window.innerHeight));
    const onResize = () => {
      headings.disconnect();
      headings = watch("heading", [...document.querySelectorAll(WATCHED_HEADING_SELECTOR)], mobileCtaBandMargin(window.innerHeight));
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      footer.disconnect();
      buttons.disconnect();
      headings.disconnect();
    };
  }, []);
  const hidden = hideMobileCta(onScreen);
  return (
    <a
      href="#hero-cta"
      className="coaching-mobile-cta"
      data-hidden={hidden ? "" : undefined}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
    >
      {label}
    </a>
  );
}
