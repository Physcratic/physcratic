"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { REVEAL_EVENT, tours, type TourId, type TourStep } from "./tours";
import { ringLayer } from "./tour-layer";
import { tourCardEffect, tourTargetEffect } from "./tour-effects";
import { TourText } from "./tour-text";
import { clearRunning, hasSeen, markSeen, readRunning, TOUR_EVENT, writeRunning } from "./tour-storage";
import { nextShown, outOfMode, parseTourMode, stepApplies, stepCounter, type TourMode } from "@/lib/tour-steps";

type Box = { top: number; left: number; width: number; height: number };

/** The first element named by `names` that is on screen. */
function findTarget(names: readonly string[]): HTMLElement | null {
  for (const name of names) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(name)}"]`)) {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && !el.closest("[hidden],[inert]")) return el;
    }
  }
  return null;
}
/** The mode the page says it is in, such as Problem Studio's PDF mode, or null when it does not say. */
function readMode(): TourMode | null {
  return parseTourMode(document.querySelector("[data-tour-mode]")?.getAttribute("data-tour-mode"));
}
/** A step as it reads at this width and in this mode. */
function effective(step: TourStep, compact: boolean, mode: TourMode | null): TourStep {
  const text = (mode && step.modeText?.[mode]) || step.text;
  return compact && step.compact ? { ...step, targets: step.compact.targets, text: step.compact.text } : { ...step, text };
}
const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|MATH-FIELD)$/.test(el.tagName));

/**
 * A guided tour. It is one small card pointing at a real element with a ring around it. It has no overlay and takes no
 * clicks outside the card, so it never blocks the page. Skip, Esc or Done ends it, and it is remembered as seen.
 */
export function GuidedTour({ tourId, autoStart = true }: {
  tourId: TourId;
  /** False on a page where the tour only runs when asked, such as the public home page. */
  autoStart?: boolean;
}) {
  const tour = tours[tourId];
  const pathname = usePathname();
  const router = useRouter();
  const [index, setIndex] = useState<number | null>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [cardBox, setCardBox] = useState<{ top: number; left: number } | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [compact, setCompact] = useState(false);
  /** Nothing could be found for this step. The card still shows, without a ring, so no step is skipped silently. */
  const [missing, setMissing] = useState(false);
  /** The page's mode, and the steps whose target was not on the page. Neither is shown or counted. */
  const [mode, setMode] = useState<TourMode | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const textId = useId();
  const base: TourStep | undefined = index === null ? undefined : tour.steps[index];
  const step: TourStep | undefined = base && effective(base, compact, mode);
  const matches = !!step && (!step.path || step.path.test(pathname));

  const finish = useCallback(() => {
    markSeen(tourId);
    clearRunning();
    setGone(new Set());
    setIndex(null);
    setTarget(null);
    setBox(null);
    const back = returnTo.current;
    returnTo.current = null;
    if (back && document.contains(back)) back.focus();
  }, [tourId]);
  const go = useCallback(
    (to: number) => {
      if (to < 0) return;
      if (to >= tour.steps.length) return finish();
      writeRunning(tourId, to);
      setMissing(false);
      setTarget(null);
      setBox(null);
      setCardBox(null);
      setIndex(to);
    },
    [finish, tour.steps.length, tourId],
  );

  /** The next step shown in this mode. */
  const following = (from: number) => nextShown(tour.steps, mode, from, gone);
  /** The nearest earlier step that belongs on this page and has something to point at. Back never lands on a skipped step. */
  const previous = (from: number) => {
    for (let i = from - 1; i >= 0; i--) {
      if (!stepApplies(tour.steps[i], mode, gone)) continue;
      const { path, targets } = effective(tour.steps[i], compact, mode);
      // A step on another Studio step is not on screen yet. Going back opens it again.
      if ((!path || path.test(pathname)) && (tour.steps[i].reveal || findTarget(targets))) return i;
    }
    return -1;
  };

  useEffect(() => {
    setMounted(true);
    const query = window.matchMedia("(max-width: 1023px)");
    const sync = () => setCompact(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Start: resume one that is part way through, start on a first visit, or start when asked.
  useEffect(() => {
    const running = readRunning();
    if (running && running.id === tourId && running.step < tour.steps.length) {
      setIndex(running.step);
      return;
    }
    const automated = typeof navigator !== "undefined" && navigator.webdriver === true;
    if (!autoStart || hasSeen(tourId) || automated || !tour.autoStart.test(window.location.pathname)) return;
    // Starts as soon as the page has finished loading, with a moment for the first paint. It never waits for a click.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const begin = () => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      markSeen(tourId);
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      writeRunning(tourId, 0);
      setIndex(0);
    };
    const whenReady = () => {
      timer = setTimeout(begin, 200);
    };
    if (document.readyState === "complete") whenReady();
    else window.addEventListener("load", whenReady, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", whenReady);
    };
  }, [tour, tourId, autoStart]);
  useEffect(() => {
    const onStart = (event: Event) => {
      if ((event as CustomEvent<{ id: TourId }>).detail?.id !== tourId) return;
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      writeRunning(tourId, 0);
      setGone(new Set());
      setTarget(null);
      setIndex(0);
    };
    window.addEventListener(TOUR_EVENT, onStart);
    return () => window.removeEventListener(TOUR_EVENT, onStart);
  }, [tourId]);

  // Find the element. Look for about two seconds, because pages draw their content a moment after they open.
  useEffect(() => {
    if (!step || !matches) return;
    let tries = 0;
    setMissing(false);
    setNarrow(window.innerWidth < 640);
    // A step that is not part of the page's mode is passed over at once, with nothing drawn, so it never flickers.
    const skipped = () => {
      const now = readMode();
      setMode(now);
      if (!base || index === null || !outOfMode(base, now)) return false;
      go(nextShown(tour.steps, now, index, gone));
      return true;
    };
    if (skipped()) return;
    if (base?.reveal) window.dispatchEvent(new CustomEvent(REVEAL_EVENT, { detail: base.reveal }));
    const look = () => {
      if (skipped()) return true;
      const found = findTarget(step.targets);
      if (found) {
        setTarget(found);
        return true;
      }
      return false;
    };
    if (look()) return;
    // A slow phone can take several seconds to draw a page, so keep looking for about ten. PDF mode has no steps to open,
    // its page is already drawn, so there a target still not found after a moment and a half is not coming.
    const moded = readMode() !== null;
    const short = readMode() === "pdf";
    const timer = setInterval(() => {
      tries++;
      if (look()) clearInterval(timer);
      else if (tries > (short ? 10 : 66)) {
        clearInterval(timer);
        if (moded && base && index !== null) {
          // Skip it and leave it out of the count, so the card never points at nothing.
          const without = new Set(gone).add(base.id);
          setGone(without);
          go(nextShown(tour.steps, readMode(), index, without));
        } else setMissing(true); // Say what the step is, without a ring. Never skip it silently.
      }
    }, 150);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, compact, matches, index]);

  // Keep the ring and the card with the element while the page scrolls or resizes.
  useLayoutEffect(() => {
    if (!target) return;
    const small = window.innerWidth < 640;
    setNarrow(small);
    target.scrollIntoView({ block: "center", behavior: "auto" });
    const place = () => {
      setMode(readMode());
      const rect = target.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setNarrow(vw < 640);
      const cardEl = card.current;
      const ch = cardEl?.offsetHeight ?? 180;
      const cw = Math.min(352, vw - 16);
      // On a phone the card sits at the bottom, so leave room under the page for the last element to rise above it.
      document.body.style.paddingBottom = vw < 640 ? `${Math.ceil(ch) + 32}px` : "";
      if (vw < 640) {
        // Bring the element above the card, and never under it.
        const room = vh - ch - 24;
        if (rect.bottom > room) window.scrollBy(0, Math.min(rect.bottom - room, Math.max(0, rect.top - 8)));
        else if (rect.top < 8) window.scrollBy(0, rect.top - 8);
      }
      const next = target.getBoundingClientRect();
      // A target taller than the space above the phone card cannot clear it. Then the ring marks the part that is in view,
      // so the card never covers the ring. The person scrolls for the rest.
      const clear = vw < 640 ? vh - ch - 24 - next.top : Infinity;
      setBox({ top: next.top, left: next.left, width: next.width, height: next.height > clear && clear >= 48 ? clear : next.height });
      if (vw >= 640) {
        const gap = 14;
        let top: number;
        if (next.bottom + gap + ch <= vh - 8) top = next.bottom + gap;
        else if (next.top - gap - ch >= 8) top = next.top - gap - ch;
        else top = Math.max(8, Math.min(vh - ch - 8, next.top));
        let left = Math.max(8, Math.min(vw - cw - 8, next.left));
        // If the card had to sit over the element (a tall element), put it beside it instead.
        if (top < next.bottom && top + ch > next.top) left = next.right + gap + cw <= vw - 8 ? next.right + gap : Math.max(8, next.left - gap - cw);
        setCardBox({ top, left });
      }
    };
    place();
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const timer = setInterval(schedule, 400);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      document.body.style.paddingBottom = "";
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [target]);

  // Move focus to the card on each step, so a screen reader reads it and the keyboard starts there.
  // The card is drawn a moment after the target is found, so this waits for it.
  const shown = !!(target && box && matches) || (missing && !!matches);
  useEffect(() => {
    if (shown) heading.current?.focus({ preventScroll: true });
  }, [shown, index]);

  // Esc closes. The arrow keys move, unless the person is typing.
  useEffect(() => {
    if (index === null || !matches) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      } else if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !editable(event.target) && !event.altKey && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        if (event.key === "ArrowRight") go(following(index));
        else if (previous(index) >= 0) go(previous(index));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, matches, finish, go, pathname, mode, gone]);

  if (!mounted || index === null || !step || !matches || !((target && box) || missing)) return null;
  const last = following(index) >= tour.steps.length;
  const { position, total } = stepCounter(tour.steps, mode, index, gone);
  const place: React.CSSProperties = narrow
    ? { left: 8, right: 8, bottom: 8 }
    : missing && !target
      ? { top: 72, right: 16, width: Math.min(352, window.innerWidth - 16) }
      : { top: cardBox?.top ?? 0, left: cardBox?.left ?? 0, width: Math.min(352, window.innerWidth - 16), visibility: cardBox ? "visible" : "hidden" };

  return createPortal(
    <>
      {target && box && (
        <div
          aria-hidden="true"
          data-tour-ring=""
          className={`pointer-events-none fixed rounded-md ring-2 ring-primary ring-offset-2 ring-offset-background ${tourTargetEffect}`}
          data-tour-ring-layer={ringLayer(target)}
          style={{ zIndex: ringLayer(target), top: box.top - 2, left: box.left - 2, width: box.width + 4, height: box.height + 4 }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={textId}
        data-tour-card=""
        data-tour-missing={missing && !target ? "" : undefined}
        className={`pointer-events-auto fixed z-[61] max-h-[60dvh] space-y-3 overflow-y-auto rounded-xl border-2 border-primary p-4 text-card-foreground ${tourCardEffect}`}
        style={place}
      >
        <p className="sr-only" role="status">{`Step ${position} of ${total}: ${step.title}`}</p>
        <p ref={heading} id={titleId} tabIndex={-1} className="text-lg font-semibold leading-snug outline-none">
          {step.title}
        </p>
        <p id={textId} className="text-base leading-relaxed"><TourText text={step.text} /></p>
        <div className="flex flex-wrap items-center gap-2">
          {position > 1 && (
            <Button type="button" variant="outline" className="min-h-11" disabled={previous(index) < 0} onClick={() => go(previous(index))}>
              Back
            </Button>
          )}
          <Button
            type="button"
            className="min-h-11"
            onClick={() => {
              if (step.go) {
                markSeen(tourId);
                writeRunning(tourId, index + 1);
                setIndex(index + 1);
                setTarget(null);
                router.push(step.go.href);
              } else go(following(index));
            }}
          >
            {step.go ? step.go.label : last ? "Done" : "Next"}
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={finish}>
            Skip tour
          </Button>
          <span className="ml-auto text-sm text-muted-foreground">{position} of {total}</span>
        </div>
      </div>
    </>,
    document.body,
  );
}
