"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/**
 * One short start on the Lobby: a clear link to the problem list, and for a guest one line about what Physcratic is. It
 * replaces the guest's empty rating and history boxes. The link is an outline button, so the page keeps one bright action.
 */
export function LobbyStart({ guest }: { guest: boolean }) {
  return (
    <Card
      data-festive-snow=""
      data-lobby-start
      aria-labelledby="lobby-start-heading"
      className="flex flex-col items-start gap-4 p-5 shadow-none sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="lobby-start-heading" className="text-base font-medium">
          {guest ? "New here?" : "Problem library"}
        </h2>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          {guest
            ? "Physcratic is a free place to practise physics olympiad problems, with answer checks, hints and worked solutions."
            : "Every Arena problem and the IPhO, APhO and EuPhO archive in one list."}
        </p>
      </div>
      <Button asChild variant="outline" className="min-h-11 shrink-0">
        <Link href="/problems">
          Browse all problems
          <ArrowRight aria-hidden="true" data-icon="inline-end" />
        </Link>
      </Button>
    </Card>
  );
}
