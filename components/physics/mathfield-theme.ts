/**
 * The empty slot in the maths field (the box in an empty fraction or power) follows the theme: the text colour at an opacity that
 * keeps 3:1 on the field in all fourteen themes, selected or not, never a solid block.
 *
 * MathLive 0.111 has a rule for its empty slot, but its box loses the class on the way to the page, so the slot is drawn as a plain
 * character in the full text colour. In a dark theme that is a solid white box. Its own colours also follow the system's light or
 * dark setting, not the site's theme, and a selected slot goes to full opacity. So the slot gets its class back after each draw, and
 * a sheet after MathLive's own in the shadow root sets its colour from the theme. The colour itself is translucent, not the
 * element, so a selected slot shows the selection tint behind it at full strength. app/globals.css sets the colours on every
 * math-field from the theme's tokens, and lib/mathfield-theme.test.ts measures them.
 */
export const MATHFIELD_THEME_CSS = `
.ML__container { --_placeholder-color: var(--placeholder-color, currentColor); --_placeholder-opacity: 1; }
.ML__placeholder,
.ML__focused .ML__selected .ML__placeholder,
.ML__focused .ML__placeholder.ML__selected {
  color: color-mix(in srgb, var(--placeholder-color, currentColor) calc(var(--placeholder-opacity, 0.6) * 100%), transparent);
  opacity: 1;
}
.ML__focused .ML__selected .ML__placeholder,
.ML__focused .ML__placeholder.ML__selected { background: var(--selection-background-color, transparent); border-radius: 2px; }
`;

/** The class MathLive's own sheet gives the empty slot. */
const SLOT_CLASS = "ML__placeholder";

let sheet: CSSStyleSheet | null = null;

/** Gives every empty slot drawn in `root` its class back. The slot is a span holding only the field's slot symbol. */
export function markSlots(root: ParentNode, symbol: string) {
  for (const span of root.querySelectorAll<HTMLElement>(`span:not(.${SLOT_CLASS})`)) {
    if (span.childElementCount === 0 && span.textContent === symbol) span.classList.add(SLOT_CLASS);
  }
}

/**
 * Sets the theme's slot colours in a field's shadow root, after MathLive's own sheets, and keeps the slots marked as MathLive draws
 * them. MathLive's sheets are adopted ones, which win over a style element, so this sheet is adopted too. A browser without adopted
 * sheets gets a style element after MathLive's. Returns a function that stops watching the field.
 */
export function applyMathfieldTheme(element: HTMLElement & { placeholderSymbol?: string }): () => void {
  const root = element.shadowRoot;
  if (!root) return () => {};
  if ("adoptedStyleSheets" in root && typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype) {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(MATHFIELD_THEME_CSS);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } else if (!root.querySelector("style[data-physcratic-theme]")) {
    const style = document.createElement("style");
    style.dataset.physcraticTheme = "";
    style.textContent = MATHFIELD_THEME_CSS;
    root.appendChild(style);
  }
  const mark = () => markSlots(root, element.placeholderSymbol || "\u25A2");
  mark();
  // The observer runs before the next paint, so an unmarked slot is never shown. Adding a class is not a change it watches.
  const observer = new MutationObserver(mark);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}
