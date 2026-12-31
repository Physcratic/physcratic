"use client";

import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { AlertDialog, AlertDialogDescription, AlertDialogOverlay, AlertDialogPortal, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CONFIRM_LAYER } from "@/components/tour/tour-layer";
import { solutionWarningCopy as copy } from "@/lib/solution-warning";

/**
 * Asks once before a worked solution that would cost practice points. Every solution reveal on the Arena, archive and
 * community problem pages goes through this. `warn` comes from useProblemPoints. When it is false, `guard` opens at once.
 * A bottom sheet on a phone and a small dialog from sm up, like the Studio confirm sheet.
 */
export function useSolutionWarning(warn: boolean) {
  const [pending, setPending] = React.useState<(() => void) | null>(null);
  const opener = React.useRef<HTMLElement | null>(null);
  const guard = React.useCallback((open: () => void, returnTo?: HTMLElement | null) => {
    if (!warn) {
      open();
      return;
    }
    // Radix returns focus to a Trigger, and this opens from code, so it remembers the control to go back to.
    opener.current = returnTo ?? (document.activeElement as HTMLElement | null);
    setPending(() => open);
  }, [warn]);
  const sheet = (
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }}>
      {pending && (
        <AlertDialogPortal>
          <AlertDialogOverlay style={{ zIndex: CONFIRM_LAYER }} onClick={() => setPending(null)} />
          <AlertDialogPrimitive.Content
            data-solution-warning
            style={{ zIndex: CONFIRM_LAYER }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (opener.current?.isConnected) opener.current.focus();
            }}
            className={cn(
              "fixed inset-x-0 bottom-0 z-50 grid gap-4 rounded-t-2xl border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground shadow-lg",
              "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg sm:border sm:p-6",
            )}
          >
            <div className="space-y-2">
              <AlertDialogTitle className="text-lg font-semibold">{copy.title}</AlertDialogTitle>
              <AlertDialogDescription className="text-base text-muted-foreground">{copy.message}</AlertDialogDescription>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
              {/* Radix focuses Cancel first, so focus starts on the main action, Keep trying. */}
              <AlertDialogPrimitive.Cancel asChild>
                <Button type="button" data-solution-keep className="min-h-11 text-base">{copy.keepTrying}</Button>
              </AlertDialogPrimitive.Cancel>
              <AlertDialogPrimitive.Action asChild>
                <Button type="button" variant="outline" data-solution-open className="min-h-11 border-2 text-base" onClick={() => {
                  const open = pending;
                  setPending(null);
                  open();
                }}>{copy.open}</Button>
              </AlertDialogPrimitive.Action>
            </div>
          </AlertDialogPrimitive.Content>
        </AlertDialogPortal>
      )}
    </AlertDialog>
  );
  return { warn, guard, sheet };
}
export type SolutionWarning = ReturnType<typeof useSolutionWarning>;
