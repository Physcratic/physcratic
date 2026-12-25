/**
 * The Learn and Guides control set, kept local to these pages. Every action is 44 px tall with 16 px side padding,
 * 16 px icons and an 8 px radius. Panels are 24 px round with 16 px padding, so a control inside one keeps 24 minus 16,
 * 8 px. Each style has a hover, a pressed (active) and a keyboard focus state, and none of them hides an action.
 */
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background";
const action = `inline-flex h-11 items-center justify-center gap-2 rounded-sm px-4 text-sm font-semibold whitespace-nowrap motion-safe:transition-colors [&_svg]:size-4 [&_svg]:shrink-0 ${focus}`;

/** The one main action of a page, in the accent colour. */
export const primaryAction = `${action} bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80`;

/** Any other action. */
export const secondaryAction = `${action} border border-input bg-background text-foreground hover:bg-muted active:bg-muted/70`;

/** A link that stands on its own line: coloured, underlined, 44 px tall. Hover thickens the underline. */
export const quietLink = `inline-flex min-h-11 w-fit items-center gap-2 rounded-sm text-accent-foreground underline decoration-1 underline-offset-4 hover:decoration-2 active:opacity-80 [&_svg]:size-4 [&_svg]:shrink-0 ${focus}`;

/** A link inside running text or a heading. */
export const inlineLink = `rounded-sm text-accent-foreground underline decoration-1 underline-offset-4 hover:decoration-2 ${focus}`;

/** A large area: soft tint, 24 px radius, 16 px padding. */
export const panel = "rounded-3xl border bg-card p-4 text-card-foreground";

/** A section heading inside a column. */
export const columnHeading = "text-lg font-semibold tracking-tight";

/** A form field, the same height and radius as an action. */
export const field = `h-11 rounded-sm border border-input bg-background px-4 text-base text-foreground ${focus}`;

/** The page width: phones one column, two from 768 px, three from 1280 px. Used with data-wide on the page root. */
export const columns =
  "grid gap-8 md:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[256px_minmax(0,1fr)_320px] min-[1536px]:grid-cols-[288px_minmax(0,1fr)_360px]";
/** The left column: under the header on a phone, then a sticky rail. */
export const railArea = "min-w-0 md:col-start-1 md:row-span-2 md:row-start-1 xl:row-span-1";
export const railSticky = "md:sticky md:top-8";
/** The middle column, the main focus. */
export const mainArea = "min-w-0 md:col-start-2 md:row-start-1";
/** The right column: under the main column on a tablet. */
export const asideArea = "min-w-0 md:col-start-2 md:row-start-2 xl:col-start-3 xl:row-start-1";
