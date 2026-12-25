"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetOverlay, SheetPortal, SheetTitle } from "@/components/ui/sheet";
import { readRunning } from "@/components/tour/tour-storage";
import { latestRelease as release } from "@/lib/changelog";
import { isoDate } from "@/lib/changelog-text";
import { announcesOn, onFirstVisit, readSeenRelease, shouldAnnounce } from "@/lib/changelog-visit";
import { ReleaseNotes } from "./release-notes";
import { Snow } from "./snow";
import { markLatestSeen } from "./use-latest-seen";

const local = () => window.localStorage;

/** Something else has the person's attention: a dialog or menu, a tour, or a field they are typing in. */
function busy(): boolean {
  const active = document.activeElement;
  return (
    document.hidden ||
    readRunning() !== null ||
    document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]') !== null ||
    (active instanceof HTMLElement && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT|MATH-FIELD)$/.test(active.tagName)))
  );
}

async function signedIn(): Promise<boolean> {
  try {
    const { authClient } = await import("@/lib/auth-client");
    return Boolean((await authClient.getSession()).data?.user);
  } catch {
    return false;
  }
}

function Announcement() {
  const allowed = announcesOn(usePathname(), useSearchParams());
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!allowed) {
      setOpen(false);
      return;
    }
    // Like the Welcome tour, it does not open by itself for browser automation, so other browser tests see the page alone.
    if (navigator.webdriver) return;
    // Read before the Welcome tour writes its key.
    const firstVisit = onFirstVisit(local, () => window.sessionStorage);
    const unseen = () => shouldAnnounce({ latest: release.id, seen: readSeenRelease(local), firstVisit: false, signedIn: false });
    if (!unseen()) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = async () => {
      // The keys answer for most people. Only someone without them needs the session.
      const member = firstVisit && (await signedIn());
      if (stopped || busy() || !shouldAnnounce({ latest: release.id, seen: readSeenRelease(local), firstVisit, signedIn: member })) return;
      // Kept as it opens, so leaving the page without closing it does not bring it back.
      if (!markLatestSeen()) return;
      cameFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPhone(window.matchMedia("(max-width: 639px)").matches);
      setOpen(true);
    };
    const settle = () => {
      timer = setTimeout(show, 900);
    };
    if (document.readyState === "complete") settle();
    else window.addEventListener("load", settle, { once: true });
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("load", settle);
    };
  }, [allowed]);

  /** Focus goes back to where it was, or to the page content when nothing had it. It stays put if the person has already moved on. */
  function returnFocus(event: Event) {
    event.preventDefault();
    const active = document.activeElement;
    if (active && active !== document.body && !panel.current?.contains(active)) return;
    const back = cameFrom.current;
    const target = back && back !== document.body && back.isConnected ? back : document.getElementById("main-content");
    target?.focus({ preventScroll: true });
  }

  return (
    // A phone gets a modal sheet. On a larger screen the page stays usable beside the panel, and only Got it, Close or Esc shut it.
    <Sheet open={open} onOpenChange={setOpen} modal={phone}>
      <SheetPortal>
        {phone && <SheetOverlay className="bg-black/60 motion-reduce:animate-none" />}
        <DialogPrimitive.Content
          ref={panel}
          data-changelog-panel=""
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            title.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={returnFocus}
          onInteractOutside={(event) => {
            if (!phone) event.preventDefault();
          }}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl border-t bg-card text-card-foreground shadow-2xl duration-300 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full motion-reduce:!animate-none sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-20 sm:max-h-[calc(100dvh-6rem)] sm:w-[27.5rem] sm:rounded-3xl sm:border sm:data-[state=open]:fade-in-0 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:slide-in-from-top-4 sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=closed]:slide-out-to-top-4"
        >
          <div className="relative shrink-0 bg-hero px-5 pb-8 pt-5 text-hero-foreground sm:px-6">
            {release.accent === "snow" && <Snow />}
            <p className="relative flex h-7 items-center text-base font-medium"><time dateTime={isoDate(release.date)}>{release.date}</time></p>
            <SheetTitle ref={title} tabIndex={-1} className="relative mt-3 text-5xl font-bold leading-none tracking-[-0.055em] text-hero-foreground outline-none">
              {release.title}
            </SheetTitle>
            <SheetClose asChild>
              <button
                type="button"
                aria-label="Close"
                className="absolute right-3 top-3 flex size-11 items-center justify-center rounded-full hover:bg-hero-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-foreground"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </SheetClose>
          </div>
          {/* Focusable, so the arrow keys scroll it when the notes are longer than the screen. */}
          <div tabIndex={0} role="group" aria-label="Release notes" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6">
            <ReleaseNotes release={release} onFollow={() => setOpen(false)} />
          </div>
          <div className="shrink-0 border-t px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6">
            <SheetClose asChild>
              <Button className="h-12 w-full text-base font-semibold">Got it</Button>
            </SheetClose>
          </div>
        </DialogPrimitive.Content>
      </SheetPortal>
    </Sheet>
  );
}

/** The latest release, shown once. It needs the address, which a prerendered page only knows in the browser. */
export function WhatsNew() {
  return (
    <Suspense fallback={null}>
      <Announcement />
    </Suspense>
  );
}
