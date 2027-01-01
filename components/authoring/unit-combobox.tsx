"use client";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { prettyUnit, unitSuggestions, type UnitGroup } from "@/lib/unit-entry";

/** Phones get the list in a bottom sheet: a popover under the box can end up behind the on-screen keyboard. */
const phoneQuery = "(max-width: 639px)";
function usePhone(): boolean {
  return useSyncExternalStore(
    (change) => {
      const m = window.matchMedia(phoneQuery);
      m.addEventListener("change", change);
      return () => m.removeEventListener("change", change);
    },
    () => window.matchMedia(phoneQuery).matches,
    () => false,
  );
}

type Choice = { value: string; custom: boolean };

function choicesFor(query: string): { custom: string | null; groups: UnitGroup[]; flat: Choice[] } {
  const { custom, groups } = unitSuggestions(query);
  const flat: Choice[] = [...(custom ? [{ value: custom, custom: true }] : []), ...groups.flatMap((g) => g.units.map((u) => ({ value: u.label, custom: false })))];
  return { custom, groups, flat };
}

/** Arrow keys move through the list, Enter chooses, Escape closes. The text box keeps focus the whole time. */
function useListKeys(count: number, open: boolean, onOpen: () => void, onClose: () => void, choose: (index: number) => void) {
  const [active, setActive] = useState(0);
  useEffect(() => { if (active >= count) setActive(count > 0 ? 0 : -1); }, [active, count]);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { onOpen(); setActive(e.key === "ArrowDown" ? 0 : count - 1); return; }
      if (count === 0) return;
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % count : (a - 1 + count) % count));
    } else if (e.key === "Enter" && open && active >= 0 && active < count) {
      e.preventDefault();
      choose(active);
    } else if (e.key === "Escape") {
      // Always closes, even a list that is about to open from the last key. Only an open list keeps Escape to itself.
      if (open) { e.preventDefault(); e.stopPropagation(); }
      onClose();
    } else if (e.key === "Tab" && open) onClose();
  };
  return { active: count === 0 ? -1 : Math.min(Math.max(active, 0), count - 1), setActive, onKeyDown };
}

function UnitList({ listId, label, query, current, active, onHover, onChoose }: {
  listId: string;
  label: string;
  query: string;
  current: string;
  active: number;
  onHover: (index: number) => void;
  onChoose: (choice: Choice) => void;
}) {
  const { custom, groups } = useMemo(() => choicesFor(query), [query]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  let index = custom ? 1 : 0;
  const option = (choice: Choice, i: number, content: React.ReactNode) => (
    <div
      key={`${choice.custom ? "custom" : "unit"}:${choice.value}`}
      id={`${listId}-${i}`}
      role="option"
      data-index={i}
      aria-selected={i === active}
      className={cn(
        "group flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-base",
        i === active && "bg-accent text-accent-foreground",
      )}
      // A press on an option keeps focus in the text box, so the box never blurs half way through a choice.
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => onHover(i)}
      onClick={() => onChoose(choice)}
    >
      {content}
    </div>
  );
  return (
    <div ref={ref} id={listId} role="listbox" aria-label={label} className="flex flex-col gap-1 p-1">
      {custom && option({ value: custom, custom: true }, 0, <>
        <Plus aria-hidden="true" className="size-5 shrink-0" />
        <span className="min-w-0 [overflow-wrap:anywhere]">Use &ldquo;{custom}&rdquo; as a custom unit</span>
      </>)}
      {groups.map((g) => {
        const headingId = `${listId}-${g.heading.replace(/\s+/g, "-").toLowerCase()}`;
        return (
          <div key={g.heading} role="group" aria-labelledby={headingId} className="flex flex-col gap-1 pt-2">
            <div id={headingId} role="presentation" className="px-2 text-sm font-semibold text-muted-foreground">{g.heading}</div>
            {g.units.map((u) => {
              const i = index++;
              const pretty = prettyUnit(u.label);
              return option({ value: u.label, custom: false }, i, <>
                <span className="min-w-12 font-medium">{u.label}</span>
                {" "}
                <span className={cn("min-w-0 flex-1 text-sm", i === active ? "text-accent-foreground" : "text-muted-foreground")}>
                  {pretty !== u.label ? `${pretty}, ${u.name}` : u.name}
                </span>
                {current.trim() === u.label && <Check aria-label="Chosen" className="size-5 shrink-0" />}
              </>);
            })}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The Studio unit box. Type any unit, or pick one from the list. The text box always holds exactly what is saved,
 * so a custom unit never needs the list. On a phone the list opens in a bottom sheet from the button beside the box.
 */
export function UnitCombobox({ id, value, onChange, onBlur, invalid, describedBy, dataField, className }: {
  id: string;
  value: string;
  onChange: (units: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  describedBy?: string;
  dataField?: string;
  className?: string;
}) {
  const phone = usePhone();
  const listId = `${useId()}-units`;
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const shown = open && !phone;
  const { flat } = useMemo(() => choicesFor(value), [value]);
  const choose = (choice: Choice) => {
    onChange(choice.value);
    setOpen(false);
    inputRef.current?.focus();
  };
  const keys = useListKeys(flat.length, shown, () => (phone ? setSheet(true) : setOpen(true)), () => setOpen(false), (i) => choose(flat[i]));
  return (
    <>
      <Popover open={shown} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div ref={anchorRef} className={cn("flex min-w-0 items-stretch gap-2", className)}>
            <input
              ref={inputRef}
              id={id}
              data-simple-field={dataField}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={shown}
              aria-controls={shown ? listId : undefined}
              aria-activedescendant={shown && keys.active >= 0 ? `${listId}-${keys.active}` : undefined}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={describedBy}
              className="min-h-12 w-full min-w-0 flex-1 rounded-md border-2 border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-[invalid=true]:border-destructive"
              placeholder="e.g. m/s^2"
              maxLength={80}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={value}
              onBlur={(e) => {
                // Leaving the box closes the list, so it never covers the next field. The list button keeps it open.
                const next = e.relatedTarget as Node | null;
                if (!next || !(anchorRef.current?.contains(next) || contentRef.current?.contains(next))) setOpen(false);
                onBlur?.();
              }}
              onKeyDown={keys.onKeyDown}
              onChange={(e) => {
                onChange(e.target.value);
                keys.setActive(0);
                if (!phone) setOpen(true);
              }}
            />
            <Button
              ref={buttonRef}
              type="button"
              variant="outline"
              className="min-h-12 min-w-12 shrink-0 border-2 px-0"
              aria-label="Show unit list"
              aria-haspopup={phone ? "dialog" : "listbox"}
              aria-expanded={phone ? sheet : shown}
              aria-controls={shown ? listId : undefined}
              // A press keeps focus in the text box, so the list does not close and open again on the way.
              onMouseDown={(e) => { if (!phone) e.preventDefault(); }}
              onClick={() => {
                if (phone) setSheet(true);
                else { setOpen((o) => !o); keys.setActive(0); inputRef.current?.focus(); }
              }}
            >
              <ChevronDown aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </PopoverAnchor>
        <PopoverContent
          ref={contentRef}
          align="start"
          sideOffset={4}
          className="max-h-[min(20rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] overflow-y-auto p-0"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => { if (anchorRef.current?.contains(e.target as Node)) e.preventDefault(); }}
        >
          <UnitList listId={listId} label="Units" query={value} current={value} active={keys.active} onHover={keys.setActive} onChoose={choose} />
        </PopoverContent>
      </Popover>
      {phone && <UnitSheet open={sheet} onOpenChange={setSheet} value={value} onChoose={(v) => onChange(v)} onClosed={() => buttonRef.current?.focus()} />}
    </>
  );
}

/** The phone list: a bottom sheet with its own search box, so the list sits above the keyboard and not under it. */
function UnitSheet({ open, onOpenChange, value, onChoose, onClosed }: { open: boolean; onOpenChange: (open: boolean) => void; value: string; onChoose: (units: string) => void; onClosed: () => void }) {
  const base = useId();
  const listId = `${base}-list`;
  const [query, setQuery] = useState(value);
  useEffect(() => { if (open) setQuery(value); }, [open, value]);
  const { flat } = useMemo(() => choicesFor(query), [query]);
  const pick = (choice: Choice) => { onChoose(choice.value); onOpenChange(false); };
  const keys = useListKeys(flat.length, true, () => {}, () => onOpenChange(false), (i) => pick(flat[i]));
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <DialogPrimitive.Content
          data-unit-sheet=""
          aria-describedby={undefined}
          // The sheet opens from code, so Radix has no trigger to go back to. Focus returns to the list button.
          onCloseAutoFocus={(e) => { e.preventDefault(); onClosed(); }}
          className="fixed inset-x-0 top-[10dvh] bottom-0 z-50 flex flex-col gap-4 rounded-t-2xl border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <DialogPrimitive.Title className="text-lg font-semibold">Choose a unit</DialogPrimitive.Title>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="outline" className="min-h-11 border-2 text-base">Close</Button>
            </DialogPrimitive.Close>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${base}-q`} className="text-base font-medium">Type or search a unit</label>
            <input
              id={`${base}-q`}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={true}
              aria-controls={listId}
              aria-activedescendant={keys.active >= 0 ? `${listId}-${keys.active}` : undefined}
              className="h-11 w-full rounded-md border-2 border-input bg-background px-3 text-base placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="e.g. m/s^2"
              maxLength={80}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              value={query}
              onKeyDown={keys.onKeyDown}
              onChange={(e) => { setQuery(e.target.value); keys.setActive(0); }}
            />
          </div>
          <div className="min-h-0 shrink overflow-y-auto rounded-md border">
            <UnitList listId={listId} label="Units" query={query} current={value} active={keys.active} onHover={keys.setActive} onChoose={pick} />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
