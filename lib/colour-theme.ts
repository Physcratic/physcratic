/**
 * The colour theme is a device setting, like Light and Dark. It changes colour only. It lives in localStorage and is put on the page as a
 * data-colour attribute before the page paints. A second next-themes provider cannot do this, because next-themes hands a nested provider
 * straight through, so this is a small script of its own.
 */
export const colourOptions = [
  { value: "paper", label: "Paper" },
  { value: "ink", label: "Ink" },
  { value: "sky", label: "Sky" },
  { value: "dusk", label: "Dusk" },
  { value: "ocean", label: "Ocean" },
  { value: "sand", label: "Sand" },
  { value: "christmas", label: "Christmas" },
] as const;

export type ColourChoice = (typeof colourOptions)[number]["value"];

export const colourStorageKey = "physcratic-colour";
/** The usual default, for anyone who has not picked a colour themselves. */
export const defaultColour: ColourChoice = "ocean";
/**
 * Christmas is the default until the end of 6 January 2027 on the device's own clock (year, month counted from 0, day). From 7 January the
 * usual default is back with no release. Only a pick in Settings is ever stored, so a default never replaces a choice and never becomes one.
 */
export const christmasDefaultEnds = [2027, 0, 7] as const;

export function defaultColourOn(now: Date): ColourChoice {
  return now < new Date(...christmasDefaultEnds) ? "christmas" : defaultColour;
}

/** Anything stored that is not one of the themes counts as no choice. */
export function colourChoice(value: string | null | undefined, now = new Date()): ColourChoice {
  return colourOptions.some((option) => option.value === value) ? (value as ColourChoice) : defaultColourOn(now);
}

/** Reads the stored choice. Storage can be blocked, and then the default shows. */
export function readColour(storage: Pick<Storage, "getItem"> | undefined, now = new Date()): ColourChoice {
  try {
    return colourChoice(storage?.getItem(colourStorageKey), now);
  } catch {
    return defaultColourOn(now);
  }
}

/** Keeps the choice on this device and puts it on the page. */
export function applyColour(choice: ColourChoice, root: Pick<HTMLElement, "setAttribute">, storage: Pick<Storage, "setItem"> | undefined) {
  root.setAttribute("data-colour", choice);
  try {
    storage?.setItem(colourStorageKey, choice);
  } catch {
    /* The choice still applies for this visit. */
  }
}

/** Runs in the page head before first paint, from public/colour-theme.js, which a test keeps equal to this text. It repeats colourChoice on purpose, so it needs no bundle. */
export const colourScript = `(function(){var d=document.documentElement,c=new Date()<new Date(${christmasDefaultEnds.join(",")})?"christmas":"${defaultColour}";try{var v=localStorage.getItem("${colourStorageKey}");if(${colourOptions.map((o) => `v==="${o.value}"`).join("||")})c=v}catch(e){}d.setAttribute("data-colour",c)})()`;
