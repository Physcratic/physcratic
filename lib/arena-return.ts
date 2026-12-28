// Where a problem page goes back to, and where the Arena list scrolls to on return. Kept in this tab only.
// Nothing here is sent anywhere. It holds a list URL, a problem key and scroll offsets, never account or progress state.

const storageKey = "physcratic:arena-return";
const returningKey = "physcratic:arena-returning";

/**
 * A list URL that is safe to go back to: the public library or the dashboard library, on this site. Anything else,
 * including another origin, a protocol-relative URL or an overlong value, is refused.
 */
export function safeArenaReturnHref(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 1000 || value.startsWith("//") || value.includes("\\")) return undefined;
  let url: URL;
  try {
    url = new URL(value, "https://physcratic.invalid");
  } catch {
    return undefined;
  }
  if (url.origin !== "https://physcratic.invalid") return undefined;
  const library = url.pathname === "/problems" || (url.pathname === "/dashboard" && url.searchParams.get("view") === "problems");
  return library ? `${url.pathname}${url.search}` : undefined;
}

/** A link inside the Arena list that opens a problem page. */
export function isArenaProblemHref(href: string | null | undefined): boolean {
  return Boolean(href && /^\/dashboard\/(problems|authored)\/[^/?#]+/.test(href));
}

/** Where the list was: the page scroll, and the opened card's distance from the top of the window. */
export type ArenaReturn = { href: string; y: number; card?: string; top?: number };

/** Reads a saved position, refusing anything malformed. Exported for the unit test. */
export function parseArenaReturn(raw: string | null): ArenaReturn | undefined {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (!value || typeof value !== "object") return undefined;
    const { href, y, card, top } = value as Record<string, unknown>;
    const safe = safeArenaReturnHref(href);
    if (!safe || typeof y !== "number" || !Number.isFinite(y) || y < 0) return undefined;
    const anchored = typeof card === "string" && /^(arena|authored):[\w-]{1,100}$/.test(card) && typeof top === "number" && Number.isFinite(top);
    return anchored ? { href: safe, y, card, top } : { href: safe, y };
  } catch {
    return undefined;
  }
}

function session(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Called when a problem is opened from the list: remember the list URL and where the opened card was. */
export function rememberArenaReturn(href: string, y: number, card?: string, top?: number) {
  const safe = safeArenaReturnHref(href);
  if (!safe) return;
  const saved: ArenaReturn = { href: safe, y: Math.max(0, Math.round(y)) };
  if (card && top !== undefined) Object.assign(saved, { card, top: Math.round(top) });
  try {
    session()?.setItem(storageKey, JSON.stringify(saved));
  } catch {}
}

/** The list URL the problem was opened from, if there is one. */
export function arenaReturnHref(): string | undefined {
  return parseArenaReturn(session()?.getItem(storageKey) ?? null)?.href;
}

// The position is used only when the person is going back: browser back or forward, or the problem page's back link.
// A fresh visit to the same list starts at the top. A return mark is good for 15 seconds, long enough for the list to
// load and short enough that it never carries over to a later visit.
const returnWindow = 15000;
let returningAt = 0;
let documentChecked = false;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { returningAt = Date.now(); });

/** The problem page's back link calls this before it navigates. */
export function markArenaReturn() {
  returningAt = Date.now();
  try {
    session()?.setItem(returningKey, String(returningAt));
  } catch {}
}

/** The saved position for this list URL. Undefined when the person is not going back to it. */
export function takeArenaReturn(href: string): ArenaReturn | undefined {
  if (!documentChecked) {
    documentChecked = true;
    const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (entry?.type === "back_forward") returningAt = Date.now();
  }
  const store = session();
  const marked = Math.max(returningAt, Number(store?.getItem(returningKey)) || 0);
  returningAt = 0;
  try {
    store?.removeItem(returningKey);
  } catch {}
  if (Date.now() - marked > returnWindow) return undefined;
  const saved = parseArenaReturn(store?.getItem(storageKey) ?? null);
  return saved && saved.href === safeArenaReturnHref(href) ? saved : undefined;
}

/** The scroll offset that puts the opened card back where it was, or the saved page scroll without one. */
export function arenaReturnScroll(saved: ArenaReturn, cardTop: number | undefined, scrollY: number): number {
  if (saved.top === undefined || cardTop === undefined) return saved.y;
  return Math.max(0, Math.round(scrollY + cardTop - saved.top));
}
