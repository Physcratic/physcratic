"use client";
import React, { useState } from "react";
import { CircleHelp } from "lucide-react";
import { SectionHeader, settingsCard } from "@/components/account/settings-section";
import { Button } from "@/components/ui/button";
import { startTour } from "./tour-storage";
import { forgetSeen } from "./tour-storage";
import { tourIds, tours, type TourId } from "./tours";

/** The "?" button that plays a tour again, any time. */
export function TourHelpButton({ tourId, className }: { tourId: TourId; className?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      className={className ?? "h-12 min-w-12 w-auto flex-col gap-0.5 px-2 py-1 text-xs font-medium leading-none sm:h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm"}
      aria-label={`Help: ${tours[tourId].name}`}
      title={tours[tourId].name}
      onClick={() => startTour(tourId)}
    >
      <CircleHelp aria-hidden="true" className="size-5" />
      <span>Help</span>
    </Button>
  );
}

/** The "Help and tours" section in Settings, styled like Appearance. The tours start again by themselves the next time each page is opened. */
export function ReplayTours() {
  const [done, setDone] = useState(false);
  return (
    <section id="tours-settings" aria-labelledby="replay-tours-title" className={settingsCard}>
      <SectionHeader id="replay-tours-title" title="Help and tours" icon={CircleHelp} tone="device" description={<>Play {tourIds.map((id) => `“${tours[id].name}”`).join(" and ")} again.</>} />
      <div className="flex flex-wrap items-center gap-4">
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          forgetSeen(tourIds);
          setDone(true);
        }}
      >
        Replay tours
      </Button>
      <p role="status" className="text-sm leading-6 text-muted-foreground">
        {done ? "Done. Each tour starts again the next time you open the dashboard or Problem Studio." : ""}
      </p>
      </div>
    </section>
  );
}
