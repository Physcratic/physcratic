"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { homeClassRecording } from "@/lib/home-class-recording";

export function ClassRecordingPlayer() {
  const [activated, setActivated] = useState(false);

  return (
    <div className="relative grid aspect-video w-full place-items-center rounded-md border bg-muted">
      {activated ? (
        <iframe
          className="absolute inset-0 size-full rounded-md border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          src={homeClassRecording.previewUrl}
          title={homeClassRecording.title}
          allow="autoplay 'none'"
          allowFullScreen
          referrerPolicy="no-referrer"
          ref={(frame) => { frame?.focus(); }}
        />
      ) : (
        <Button type="button" onClick={() => setActivated(true)}>
          <Play aria-hidden="true" />
          Load recording
        </Button>
      )}
    </div>
  );
}
