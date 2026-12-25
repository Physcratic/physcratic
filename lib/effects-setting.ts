/**
 * Effects is a device setting next to the colour theme. Subtle, the default, shows a soft gradient and glow on the tour card, a glow on the
 * tour target and a green glow on a solved part. In the Christmas colour theme it also lets the snow fall and the
 * lights twinkle on the home page, the lobby, Learn, the guides and What's new, never while solving or editing, and shows one short burst of
 * snow for a correct answer. Nothing of that moves with reduced motion, and Off stops it all. It lives in localStorage and is put on the page as a data-effects
 * attribute before the page paints, from the same head script as the colour theme.
 */
export const effectsOptions = [
  { value: "off", label: "Off" },
  { value: "subtle", label: "Subtle" },
] as const;

export type EffectsChoice = (typeof effectsOptions)[number]["value"];

export const effectsStorageKey = "physcratic-effects";
export const defaultEffects: EffectsChoice = "subtle";

/** Anything stored that is not Off or Subtle shows as Subtle. */
export function effectsChoice(value: string | null | undefined): EffectsChoice {
  return effectsOptions.some((option) => option.value === value) ? (value as EffectsChoice) : defaultEffects;
}

/** Reads the stored choice. Storage can be blocked, and then the default shows. */
export function readEffects(storage: Pick<Storage, "getItem"> | undefined): EffectsChoice {
  try {
    return effectsChoice(storage?.getItem(effectsStorageKey));
  } catch {
    return defaultEffects;
  }
}

/** Keeps the choice on this device and puts it on the page. */
export function applyEffects(choice: EffectsChoice, root: Pick<HTMLElement, "setAttribute">, storage: Pick<Storage, "setItem"> | undefined) {
  root.setAttribute("data-effects", choice);
  try {
    storage?.setItem(effectsStorageKey, choice);
  } catch {
    /* The choice still applies for this visit. */
  }
}

/** Runs in the page head after the colour script, from public/colour-theme.js. It repeats effectsChoice on purpose, so it needs no bundle. */
export const effectsScript = `(function(){var d=document.documentElement,c="${defaultEffects}";try{var v=localStorage.getItem("${effectsStorageKey}");if(${effectsOptions.map((o) => `v==="${o.value}"`).join("||")})c=v}catch(e){}d.setAttribute("data-effects",c)})()`;
