/**
 * Which tour steps are shown. A page can say which mode it is in with a `data-tour-mode` attribute, such as Problem
 * Studio's steps or its PDF mode. A step can say which modes it belongs to. A step outside the current mode is skipped,
 * and so is a step whose target the tour could not find, and the step counter only counts the steps that are shown.
 */
export const TOUR_MODES = ["steps", "pdf"] as const;
export type TourMode = (typeof TOUR_MODES)[number];

export type ModeAware = { id: string; modes?: readonly TourMode[] };

/** Reads a `data-tour-mode` value. Anything else means the page has not said, so no step is skipped for its mode. */
export function parseTourMode(value: string | null | undefined): TourMode | null {
  return (TOUR_MODES as readonly string[]).includes(value ?? "") ? (value as TourMode) : null;
}

/** A step with no modes belongs everywhere. A step with modes waits until the page says its mode. */
export function stepApplies(step: ModeAware, mode: TourMode | null, gone: ReadonlySet<string> = new Set()): boolean {
  if (gone.has(step.id)) return false;
  return !step.modes || (mode !== null && step.modes.includes(mode));
}

/** True when the step is known not to belong in this mode, so the tour moves past it at once. */
export function outOfMode(step: ModeAware, mode: TourMode | null): boolean {
  return mode !== null && !!step.modes && !step.modes.includes(mode);
}

/** The next step that is shown after `from`, or `steps.length` when there is none, which ends the tour. */
export function nextShown(steps: readonly ModeAware[], mode: TourMode | null, from: number, gone?: ReadonlySet<string>): number {
  for (let i = from + 1; i < steps.length; i++) if (stepApplies(steps[i], mode, gone)) return i;
  return steps.length;
}

/** The step that is shown before `from`, or -1. */
export function previousShown(steps: readonly ModeAware[], mode: TourMode | null, from: number, gone?: ReadonlySet<string>): number {
  for (let i = Math.min(from, steps.length) - 1; i >= 0; i--) if (stepApplies(steps[i], mode, gone)) return i;
  return -1;
}

/** "3 of 10": where step `index` sits among the steps that are shown. */
export function stepCounter(steps: readonly ModeAware[], mode: TourMode | null, index: number, gone?: ReadonlySet<string>): { position: number; total: number } {
  const shown = steps.map((s, i) => [s, i] as const).filter(([s, i]) => i === index || stepApplies(s, mode, gone));
  return { position: shown.findIndex(([, i]) => i === index) + 1, total: shown.length };
}
