/**
 * What is on screen, for the fixed "Book a consultation" bar on phones.
 * hero: the hero's own call to action. footer: any part of the footer.
 * button: another filled accent button in the page. heading: a heading inside the band the bar sits on.
 */
export type MobileCtaScreen = { hero: boolean; footer: boolean; button?: boolean; heading?: boolean };

/**
 * The bar steps aside whenever it would be a second orange button on screen, or would cover a heading or the footer.
 * So one orange button is visible at a time and the bar never hides text the visitor is reading.
 */
export function hideMobileCta(onScreen: MobileCtaScreen): boolean {
  return onScreen.hero || onScreen.footer || Boolean(onScreen.button) || Boolean(onScreen.heading);
}

/** Filled accent buttons in the page. The bar watches these. Secondary buttons have no accent fill and do not count. */
export const ACCENT_BUTTON_SELECTOR = "#coaching-main .coaching-button:not(.coaching-button-secondary)";

/** Headings the bar must never cover. */
export const WATCHED_HEADING_SELECTOR = "#coaching-main h1, #coaching-main h2, #coaching-main h3";

/** Bar height (3rem) plus its bottom margin (1rem). Content below the last section keeps this much room. */
export const MOBILE_CTA_SPACE = "4rem";

/** Height in px of the band at the bottom of the screen the bar covers: its 64px plus an 8px gap above it. */
export const MOBILE_CTA_BAND_PX = 72;

/** IntersectionObserver rootMargin that shrinks the viewport to that bottom band. */
export function mobileCtaBandMargin(viewportHeight: number): string {
  const inset = Math.max(0, Math.round(viewportHeight - MOBILE_CTA_BAND_PX));
  return `${inset ? -inset : 0}px 0px 0px 0px`;
}
