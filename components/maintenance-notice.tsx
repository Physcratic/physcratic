"use client";

import { useState, useSyncExternalStore } from "react";
import { Info, X } from "lucide-react";
import { maintenanceNoticeVisible, maintenanceWindow } from "@/lib/maintenance-notice";

const schedule = maintenanceWindow(process.env.NEXT_PUBLIC_MAINTENANCE_START_UTC);
const format = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function subscribe(onChange: () => void) {
  if (!schedule) return () => {};
  const id = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(id);
}

function getSnapshot() {
  return maintenanceNoticeVisible(schedule, Date.now());
}

function getServerSnapshot() {
  return false;
}

export function MaintenanceNotice() {
  const visible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [dismissed, setDismissed] = useState(false);

  if (!schedule || !visible || dismissed) return null;

  return (
    <aside
      aria-label="Scheduled maintenance"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-xl items-start gap-3 rounded-lg border border-border bg-card p-3 text-card-foreground shadow-lg sm:bottom-5 sm:p-4"
    >
      <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Scheduled maintenance</p>
        <p className="mt-1">
          Physcratic is scheduled to be temporarily unavailable for a database update
          from {format.format(schedule.start)} to {format.format(schedule.end)} UTC.
          Please save your work before maintenance begins.
        </p>
        <p className="mt-1 text-muted-foreground">We will reopen as soon as verification is complete.</p>
      </div>
      <button
        type="button"
        aria-label="Dismiss maintenance notice"
        onClick={() => setDismissed(true)}
        className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </aside>
  );
}
