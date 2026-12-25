// The real Appearance section on its own, for tests/colour-themes.browser.mjs, with the three places Effects shows: a tour card, its
// target ring (the same classes as components/tour/guided-tour.tsx) and the real Solved note.
import React from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { AppearanceSettings } from "../components/community/appearance-settings";
import { SolvedBanner } from "../components/physics/part-progress";
import { SnowLayer } from "../components/snow-layer";
import { tourCardEffect, tourTargetEffect } from "../components/tour/tour-effects";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <main className="mx-auto max-w-3xl space-y-6 p-4"><h1 className="sr-only">Colour themes test</h1><AppearanceSettings />
        <div className="relative"><p className="p-2">Tour target</p><div aria-hidden="true" data-test-ring="" className={`pointer-events-none absolute inset-0 rounded-md ring-2 ring-primary ring-offset-2 ring-offset-background ${tourTargetEffect}`} /></div>
        <div role="dialog" aria-label="Tour card" data-test-card="" className={`space-y-3 rounded-xl border-2 border-primary p-4 text-card-foreground ${tourCardEffect}`}>
          <p className="text-lg font-semibold">The main question</p><p className="text-base">Write the question here.</p>
          <span className="text-sm text-muted-foreground">1 of 12</span>
        </div>
        <SnowLayer />
        <div data-test-banner=""><SolvedBanner /></div>
      </main>
    </ThemeProvider>
  </React.StrictMode>,
);
