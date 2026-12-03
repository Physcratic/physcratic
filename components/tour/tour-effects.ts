// The Effects classes of the tour card and its target ring. They read tokens from app/globals.css, which Effects Off flattens.
// They sit here so tests/colour-themes-harness.tsx draws the same classes as components/tour/guided-tour.tsx.
export const tourCardEffect = "bg-card bg-[image:var(--tour-card)] shadow-[shadow:var(--tour-glow)]";
export const tourTargetEffect = "shadow-[shadow:var(--tour-target-glow)]";
