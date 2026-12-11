/** Shared UI text roles. See docs/engineering/TYPOGRAPHY.md before changing. */
export const titleTracking = "tracking-[var(--title-tracking)]";

export const typography = {
  pageTitle: "text-2xl font-semibold leading-8 tracking-normal",
  sectionTitle: "text-base font-semibold leading-6 tracking-normal",
  itemTitle: "text-lg font-semibold leading-6 tracking-normal",
  body: "text-sm font-normal leading-6 tracking-normal",
  label: "text-sm font-medium leading-5 tracking-normal",
  field: "text-base font-normal leading-6 tracking-normal md:text-sm md:leading-5",
  meta: "text-xs font-normal leading-5 tracking-normal",
  metric: "text-[32px] font-semibold leading-none tracking-normal tabular-nums",
  count: "text-2xl font-semibold leading-7 tracking-normal tabular-nums",
  code: "font-mono text-sm leading-6 tracking-normal",
} as const;
