import { spacing } from "./spacing";

/** Responsive layouts for a primary collection and its supporting actions. */
export const designSystem = {
  layout: {
    page: `mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-6 sm:px-6 sm:py-8 ${spacing.section} bg-background text-foreground`,
    inline: `flex min-w-0 flex-wrap items-center ${spacing.inline}`,
    field: `flex min-w-0 flex-col ${spacing.inline}`,
    section: `flex min-w-0 scroll-mt-6 flex-col ${spacing.group}`,
    sections: `flex min-w-0 flex-col ${spacing.section}`,
    asideAndMain: `grid min-w-0 grid-cols-1 items-start ${spacing.section} lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`,
    workList: "divide-y divide-border border-y border-border",
    workRow: `flex min-w-0 flex-wrap items-center justify-between ${spacing.related} py-4`,
  },
  text: { secondary: "text-muted-foreground" },
} as const;
