import { spacing } from "./spacing";
import { typography } from "./typography";

/** Physcratic system 0.1. Values come from the existing product, not an external kit. */
const foundation = {
  radius: { small: "rounded-sm", medium: "rounded-md", large: "rounded-lg", pill: "rounded-full" },
  elevation: { flat: "shadow-none", raised: "shadow-[var(--card-shadow)]", overlay: "shadow-md" },
  icon: { small: "size-4", medium: "size-5", large: "size-6", lead: "size-12" },
  motion: { fast: "duration-150", normal: "duration-200" },
} as const;

const interaction = {
  focus: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background",
  feedback: `transition-colors ${foundation.motion.fast} motion-reduce:transition-none`,
  pending: "animate-spin motion-reduce:animate-none",
} as const;

const surface = {
  page: "bg-background text-foreground",
  card: `${foundation.radius.large} border bg-card text-card-foreground ${foundation.elevation.raised}`,
  flat: foundation.elevation.flat,
  inset: `${foundation.radius.medium} border border-border bg-muted/40`,
  overlay: `${foundation.radius.medium} border border-border bg-popover text-popover-foreground ${foundation.elevation.overlay}`,
} as const;

const text = {
  primary: "text-foreground",
  secondary: "text-muted-foreground",
  success: "text-success-ink",
  unfinished: "text-progress-ink",
  error: "text-danger-ink",
  neutral: "text-idle-ink",
} as const;

const metadata = {
  list: `flex min-w-0 flex-wrap items-center ${spacing.metadata}`,
  filterList: `flex min-w-0 flex-wrap items-center ${spacing.metadataControls}`,
  label: `${foundation.radius.medium} ${typography.label} px-2 py-1 bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100`,
  selected: "ring-2 ring-inset ring-current",
  active: "bg-accent text-accent-foreground ring-1 ring-inset ring-current",
  trigger: `relative z-10 inline-flex min-h-11 items-center ${foundation.radius.medium} ${interaction.focus}`,
  cardTrigger: `relative z-10 inline-flex items-center ${foundation.radius.medium} ${interaction.focus}`,
  cardSource: `${typography.label} ${text.secondary}`,
  cardLabel: "inline-flex items-center [@media(pointer:coarse)]:min-h-11",
  cardRating: `inline-flex w-fit flex-wrap items-center ${spacing.inline} ${foundation.radius.medium} px-2 py-1 [@media(pointer:coarse)]:min-h-11`,
} as const;

const control = {
  buttonVariant: {
    default: "bg-primary text-primary-foreground hover:bg-primary/90",
    destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
    "outline-destructive": "border border-destructive bg-transparent text-destructive hover:bg-destructive/10",
    outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
    "outline-transparent": "border border-input bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
    secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
    quiet: "bg-muted/40 text-foreground hover:bg-muted",
    ghost: "hover:bg-accent hover:text-accent-foreground",
    link: "text-primary underline-offset-4 hover:underline",
  },
  buttonSize: {
    default: "h-11 px-4 py-2",
    sm: "h-11 rounded-md px-3",
    lg: "h-12 rounded-md px-8",
    icon: "h-11 w-11",
    "icon-compact": "h-7 w-7 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11",
    "icon-inline": "h-6 w-6 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11",
  },
  button: `inline-flex items-center justify-center ${spacing.inline} whitespace-nowrap ${foundation.radius.medium} ${typography.label} ${interaction.focus} ${interaction.feedback} disabled:pointer-events-none disabled:border disabled:border-input disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`,
  input: `flex h-11 w-full ${foundation.radius.medium} border border-input bg-background px-3 py-2 ${typography.field} ${interaction.focus} ${interaction.feedback} file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger-ink aria-invalid:focus-visible:ring-danger-ink`,
  shortcut: `${foundation.radius.small} border border-border bg-card px-2 py-1 ${typography.meta} text-muted-foreground`,
  plainIcon: "disabled:border-0 disabled:bg-transparent disabled:opacity-50",
  quietIcon: "disabled:border-0 disabled:opacity-50",
  disclosureIcon: "transition-transform motion-reduce:transition-none group-aria-expanded:rotate-180",
  inlineHelp: `rounded-sm ${typography.meta} ${text.secondary} underline underline-offset-4 hover:text-foreground ${interaction.focus}`,
} as const;

const workspace = {
  root: "flex min-h-dvh font-sans",
  headerInsets: "px-4 sm:px-8 xl:px-10",
  headerHeight: "h-[72px]",
  belowHeaderHeight: "h-[calc(100dvh-72px)]",
  sidebar: "peer fixed inset-y-0 left-0 z-50 hidden w-60 border-r border-border bg-sidebar sm:block",
  sidebarRail: "w-16",
  sidebarOverlay: "shadow-md",
  content: "flex min-w-0 flex-1 flex-col sm:pl-60 sm:peer-data-[collapsed=true]:pl-16",
  railLink: "justify-center px-0",
  railNav: `px-2 ${spacing.group}`,
  railAccount: "p-2",
  sidebarToggle: "mr-2",
  railSeparator: "mx-auto h-px w-6 bg-border",
} as const;

/** Composition patterns describe relationships, not the styling of one particular page. */
const rowLink = `flex min-h-11 min-w-0 flex-col justify-center ${foundation.radius.medium} py-2 ${interaction.focus} ${interaction.feedback} hover:text-primary`;
const layout = {
  page: `mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-6 sm:px-6 sm:py-8 ${spacing.section} ${surface.page}`,
  section: `flex min-w-0 scroll-mt-6 flex-col ${spacing.group}`,
  sections: `flex min-w-0 flex-col ${spacing.section}`,
  grid: `grid min-w-0 grid-cols-1 ${spacing.dashboardGrid} lg:grid-cols-2`,
  mainAndAside: `grid min-w-0 grid-cols-1 items-start ${spacing.section} lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`,
  asideAndMain: `grid min-w-0 grid-cols-1 items-start ${spacing.section} lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`,
  workList: "divide-y divide-border border-y border-border",
  workRow: `flex min-w-0 flex-wrap items-center justify-between ${spacing.related} py-4`,
  appendedSection: `flex min-w-0 flex-col ${spacing.section} mt-12 border-t border-border pt-8`,
  rowLink,
  rowAction: `${rowLink} w-full items-start text-left disabled:pointer-events-none disabled:opacity-50`,
  stack: `flex min-w-0 flex-col ${spacing.group}`,
  related: `flex min-w-0 flex-col ${spacing.related}`,
  centeredEntry: `flex min-w-0 flex-col items-center text-center ${spacing.group} ${spacing.cardPadding}`,
  inline: `flex min-w-0 flex-wrap items-center ${spacing.inline}`,
  heading: `flex min-w-0 flex-wrap items-center justify-between ${spacing.related}`,
  headingWithAside: `flex min-w-0 flex-wrap items-baseline ${spacing.inline}`,
  inlineNotice: `flex min-w-0 items-start ${spacing.inline} ${spacing.cardFooter}`,
  field: `flex min-w-0 flex-col ${spacing.inline}`,
  typeRow: `flex min-w-0 flex-col ${spacing.inline} border-b border-border py-4 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between`,
  tileGrid: `grid min-w-0 grid-cols-1 ${spacing.related} sm:grid-cols-2`,
  tile: `flex min-w-0 flex-col ${spacing.inline} ${spacing.cardPadding} ${surface.inset}`,
  stats: `grid min-w-0 grid-cols-2 ${spacing.group}`,
  stat: `flex min-w-0 flex-col ${spacing.inline}`,
  panel: "min-w-0 overflow-hidden",
  panelBody: `flex min-w-0 flex-col ${spacing.group} ${spacing.cardBody}`,
  panelFooter: `flex flex-wrap items-center ${spacing.inline} border-t ${spacing.dividedFooter}`,
  panelHeader: `flex flex-col ${spacing.related} ${spacing.cardHeader}`,
  notice: `flex min-w-0 items-start ${spacing.inline} ${spacing.cardPadding} ${foundation.radius.medium} border`,
} as const;

const notice = {
  info: "border-border bg-muted/40 text-foreground",
  success: "border-success-ink bg-success-tint text-success-ink",
  error: "border-danger-ink bg-danger-tint text-danger-ink",
  neutral: "border-border bg-card text-muted-foreground",
} as const;

const specimens = [
  { name: "Page", purpose: "The page behind the working surface", className: "bg-background text-foreground border-border" },
  { name: "Surface", purpose: "Content and controls", className: "bg-card text-card-foreground border-border" },
  { name: "Action", purpose: "The primary next step", className: "bg-primary text-primary-foreground border-primary" },
  { name: "Success", purpose: "A confirmed successful result", className: "bg-success-tint text-success-ink border-success-ink" },
  { name: "Unfinished", purpose: "Work that can be continued", className: "bg-progress-tint text-progress-ink border-progress-ink" },
  { name: "Error", purpose: "A failure requiring attention", className: "bg-danger-tint text-danger-ink border-danger-ink" },
] as const;

/** Reading layouts: findings lead, explanations support, source evidence stays secondary. */
const documentation = {
  layout: `grid min-w-0 items-start gap-8 md:grid-cols-[13rem_minmax(0,1fr)]`,
  contents: `flex min-w-0 flex-col ${spacing.group} md:sticky md:top-6 md:max-h-[calc(100dvh-3rem)] md:overflow-y-auto`,
  contentsList: "grid min-w-0 grid-cols-2 md:grid-cols-1",
  contentsLink: `flex min-h-11 min-w-0 items-center justify-between ${spacing.inline} rounded-md px-3 py-2 ${typography.label} ${interaction.focus} hover:bg-accent hover:text-accent-foreground`,
  content: "flex min-w-0 flex-col gap-10",
  chapter: `flex min-w-0 scroll-mt-6 flex-col ${spacing.section} border-t border-border pt-8`,
  chapterHeading: `flex min-w-0 items-baseline ${spacing.related}`,
  rule: `flex min-w-0 flex-col ${spacing.inline} border-l-4 border-primary bg-accent/40 ${spacing.cardPadding}`,
  steps: `grid min-w-0 grid-cols-1 ${spacing.related} sm:grid-cols-2`,
  step: `flex min-w-0 items-baseline ${spacing.inline}`,
  prose: "max-w-prose",
  examples: `grid min-w-0 grid-cols-1 ${spacing.group} xl:grid-cols-2`,
  specimen: `flex min-w-0 flex-col ${spacing.inline}`,
  referenceLink: "self-start",
} as const;

export const designSystem = {
  version: "0.2",
  foundation,
  workspace,
  metadata,
  interaction,
  surface,
  text,
  control,
  layout,
  notice,
  specimens,
  documentation,
  // Development reference chrome. Specimens retain the product component's own styling.
  reference: {
    entry: `min-w-0 scroll-mt-6 border-b border-border pb-6 ${layout.stack}`,
    frame: "block w-full border-0",
    mobile: "w-full max-w-[390px]",
    source: "max-h-72 overflow-auto whitespace-pre-wrap break-words",
  },
  icon: { inline: `${foundation.icon.small} shrink-0`, section: `${foundation.icon.medium} shrink-0`, feature: `${foundation.icon.large} shrink-0`, entry: `${foundation.icon.lead} shrink-0` },
} as const;
