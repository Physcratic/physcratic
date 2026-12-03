import React, { type ComponentType, type ReactNode } from "react";
import { AlertCircle, Check } from "lucide-react";

/**
 * What each icon colour means in Settings. Colour always sits next to a heading or text, never alone.
 * public: what other people can see (profile, pictures). achievement: medals and badges.
 * security: how you sign in. device: choices kept on this device. danger: actions that hide or remove things.
 */
export type SettingsTone = "public" | "achievement" | "security" | "device" | "danger";

const chip: Record<SettingsTone, string> = {
  public: "bg-violet-tint text-violet-ink",
  achievement: "bg-amber-tint text-amber-ink",
  security: "bg-teal-tint text-teal-ink",
  device: "bg-muted text-foreground",
  danger: "bg-danger-tint text-danger-ink",
};

/** Cards are padded 16px on phones and 24px from sm. Sections inside are 24px apart. */
export const settingsCard = "scroll-mt-6 space-y-6 rounded-2xl border bg-card p-4 sm:p-6";
export const dangerCard = "scroll-mt-6 space-y-6 rounded-2xl border border-danger/40 bg-card p-4 sm:p-6";
/** A label sits 8px above its field. Fields are 24px apart, so the label reads with its own field. */
export const fieldClass = "space-y-2";
export const labelClass = "block text-sm font-medium";
export const helpClass = "text-sm leading-6 text-muted-foreground";
/** Inputs stay 16px at every width. */
export const inputClass = "md:text-base";
/** The row that holds the main action of a card, then secondary actions. */
export const actionRow = "flex flex-wrap items-center gap-4 border-t pt-6";

export function SectionHeader({ id, title, description, icon: Icon, tone }: {
  id: string; title: ReactNode; description?: ReactNode; icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>; tone: SettingsTone;
}) {
  return <header className="flex items-start gap-4">
    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${chip[tone]}`}><Icon aria-hidden="true" className="size-5" /></span>
    <div className="min-w-0 space-y-1">
      <h2 id={id} className="text-lg font-semibold leading-10">{title}</h2>
      {description && <p className={helpClass}>{description}</p>}
    </div>
  </header>;
}

/** Save status next to an action. Red with an icon for an error, green with a check for success, never colour alone. */
export function SaveFeedback({ error, success }: { error?: string; success?: string }) {
  return <>
    {error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger-tint p-4 text-sm text-danger-ink"><AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{error}</p>}
    {success && <p role="status" className="flex items-start gap-2 rounded-lg bg-success-tint p-4 text-sm text-success-ink"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{success}</p>}
  </>;
}

/** A plain notice on a soft neutral tint, for states like "not available yet". */
export function SettingsNotice({ children, role }: { children: ReactNode; role?: "status" }) {
  return <p role={role} className="rounded-xl bg-muted p-4 text-sm leading-6">{children}</p>;
}
