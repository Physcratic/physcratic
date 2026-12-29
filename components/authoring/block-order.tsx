"use client";
import { ArrowDown, ArrowUp, Copy, GripVertical, Image as ImageIcon, Sigma, Trash2, Type } from "lucide-react";
import katex from "katex";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { EditorBlock } from "@/lib/problem-authoring-editor";
import { copyText, insertAfter, lineGaps, pastedBlock, removeFrom, stepTarget, targetsInOrder, type PlaceSource, type PlaceTarget } from "@/lib/block-placement";
import { emphasisRuns, withoutEmphasis } from "@/lib/inline-emphasis";
import { spokenEquation } from "@/lib/equation-spoken";
import { withoutKeepMark } from "@/lib/lone-equation";
import { blockName, keepsOwnBlocks, movedMessage, placeInStatement } from "./simple-model";
import { useConfirm } from "./confirm-sheet";
import { MediaThumb } from "./media-controls";
import { copyPlain } from "./clipboard";

/** How long a press lasts before the block lifts, so a finger can still scroll the page. */
const HOLD_MS = 350;
/** How far a pointer moves before it counts as a drag. */
const SLOP = 6;

type Item = { kind: "text"; text: string } | { kind: "math"; latex: string; index: number };
/** The lines of a text block with each equation's place in the spans, for dragging it out. */
function linesWithIndex(block: Extract<EditorBlock, { kind: "text" }>): Item[][] {
  const lines: Item[][] = [[]];
  block.spans.forEach((span, index) => {
    if (span.kind === "math") {
      lines[lines.length - 1].push({ kind: "math", latex: span.latex, index });
      return;
    }
    span.text.split("\n").forEach((piece, i) => {
      if (i > 0) lines.push([]);
      if (piece) lines[lines.length - 1].push({ kind: "text", text: piece });
    });
  });
  return lines;
}
const filled = (line: Item[]) => line.some((item) => (item.kind === "text" ? withoutEmphasis(item.text) : item.latex).trim());

function mathHtml(latex: string) {
  const bare = withoutKeepMark(latex);
  if (!bare.trim()) return '<span class="text-sm text-muted-foreground">equation</span>';
  try {
    return katex.renderToString(bare, { displayMode: false, throwOnError: false, trust: false, maxExpand: 1000, maxSize: 20, output: "html" });
  } catch {
    return `<code class="text-sm">${bare.replace(/[<>&]/g, "")}</code>`;
  }
}

const keyOf = (source: PlaceSource) => `${source.block}:${source.math ?? ""}`;
const targetKey = (target: PlaceTarget) => ("before" in target ? `b:${target.before ?? ""}` : `i:${target.inside}:${target.afterLine}`);
/** New ids for one change, the same on every call, so the change announced and the change saved make the same blocks. */
function idPool() {
  const pool = [crypto.randomUUID(), crypto.randomUUID()];
  return () => {
    let i = 0;
    return () => pool[i++] ?? crypto.randomUUID();
  };
}

type Drag = {
  source: PlaceSource;
  label: string;
  kind: EditorBlock["kind"];
  touch: boolean;
  x: number;
  y: number;
  /** The place it would land, and where its line is drawn. */
  at: PlaceTarget | null;
  lineY: number | null;
};
type Press = { id: number; started: boolean; stop: () => void };

/**
 * The order students see a statement in. Press and hold any block, or an equation inside a line of text, and it lifts into a small
 * chip that follows the pointer or finger. A line shows where it will land: between two blocks, or between two lines of a text,
 * which splits the text there. Escape or letting go away from the list cancels. Each block has one small handle, which can be
 * dragged too, and opens Move up, Move down, Copy and Delete when tapped or reached by keyboard. Every move is announced.
 * Shown when there are two blocks or more, so a question that is only its text looks as before.
 */
export function BlockOrder({
  heading,
  blocks,
  picture = true,
  onChange,
}: {
  /** Such as "Order of part A". */
  heading: string;
  blocks: readonly EditorBlock[];
  /** Whether the first picture is Simple's own picture box, as for a question. */
  picture?: boolean;
  /** Applies a change to the latest blocks. A change that returns null leaves them as they are. */
  onChange: (change: (latest: EditorBlock[]) => EditorBlock[] | null) => void;
}) {
  const headingId = useId();
  const confirm = useConfirm();
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const press = useRef<Press | null>(null);
  const valid = useRef(new Set<string>());
  // A move draws the list again, which can take the focus from the menu for a moment. The menu stays open while it does.
  const holdOpen = useRef(false);
  // A tap on a handle opens its menu, but a drag that started on it does not.
  const dragged = useRef(false);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const shown = blocks.length >= 2;

  const setDrag = (next: Drag | null) => {
    dragRef.current = next;
    setDragState(next);
  };
  const say = (message: string) => {
    // Cleared first, so the same words are read again after a second move.
    setNotice("");
    requestAnimationFrame(() => setNotice(message));
  };

  // A finger that has lifted a block moves it instead of scrolling the page. The listener is on the list before any touch
  // starts, so the browser waits for it.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const onTouchMove = (event: TouchEvent) => {
      if (press.current?.started) event.preventDefault();
    };
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => el.removeEventListener("touchmove", onTouchMove);
  }, [shown]);

  // A tap anywhere else closes the open menu. It closes once the tap is over, so the page does not move under the finger while it
  // presses something below the menu.
  const pointerDown = useRef(false);
  const closeMenu = (key: string) => {
    const close = () => setOpen((o) => (o === key ? null : o));
    if (!pointerDown.current) return close();
    const done = () => {
      window.removeEventListener("pointerup", done, true);
      window.removeEventListener("pointercancel", done, true);
      window.setTimeout(close, 0);
    };
    window.addEventListener("pointerup", done, true);
    window.addEventListener("pointercancel", done, true);
  };
  useEffect(() => {
    const down = (event: PointerEvent) => {
      pointerDown.current = true;
      const key = openRef.current;
      const menu = key ? list.current?.querySelector(`[data-menu-for="${CSS.escape(key)}"]`) : null;
      if (key && !menu?.contains(event.target as Node)) closeMenu(key);
    };
    const up = () => window.setTimeout(() => (pointerDown.current = false), 0);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, []);

  useEffect(() => () => press.current?.stop(), []);

  if (!shown) return null;

  const allowed = (next: EditorBlock[]) => keepsOwnBlocks(blocks, next, picture);
  const focusAt = (key: string, act?: string) =>
    requestAnimationFrame(() => {
      const root = list.current?.querySelector<HTMLElement>(`[data-menu-for="${CSS.escape(key)}"]`);
      const wanted = act ? root?.querySelector<HTMLButtonElement>(`[data-act="${act}"]`) : null;
      const target = wanted && !wanted.disabled ? wanted : act ? root?.querySelector<HTMLElement>("[data-act]:not(:disabled)") : root?.querySelector<HTMLElement>("[data-source]");
      target?.focus();
      holdOpen.current = false;
    });

  /** Moves to a place: in the blocks shown, for the message, and in the latest blocks, for the save. */
  const place = (source: PlaceSource, target: PlaceTarget) => {
    const ids = idPool();
    const placed = placeInStatement(blocks, source, target, picture, ids());
    if (!placed) return null;
    onChange((latest) => placeInStatement(latest, source, target, picture, ids())?.blocks ?? null);
    say(movedMessage(placed.blocks, placed.blocks.findIndex((b) => b.id === placed.moved)));
    return placed;
  };

  const step = (source: PlaceSource, direction: -1 | 1) => {
    const next = stepTarget(blocks, source, direction, allowed);
    if (!next) return;
    holdOpen.current = true;
    const placed = place(source, next.target);
    if (!placed) {
      holdOpen.current = false;
      return;
    }
    const key = keyOf({ block: placed.moved });
    setOpen(key);
    focusAt(key, direction < 0 ? "up" : "down");
  };

  const copy = async (source: PlaceSource) => {
    const block = blocks.find((b) => b.id === source.block);
    if (!block) return;
    const text = copyText(block, source.math);
    if (!text) return;
    const ok = await copyPlain(text);
    const what = block.kind === "math" || source.math !== undefined ? "Equation" : "Text";
    say(ok ? `${what} copied. Paste it with Ctrl+V in any text box or in this list.` : "Could not copy here. Select the equation in the text box and press Ctrl+C.");
  };

  const remove = async (source: PlaceSource) => {
    const at = blocks.findIndex((b) => b.id === source.block);
    const block = blocks[at];
    if (!block) return;
    const name = source.math !== undefined ? "Equation" : blockName(block);
    const empty = block.kind === "image" ? false : !copyText(block).replace(/\$/g, "").trim();
    if (source.math === undefined && !empty && !(await confirm({ title: `Delete ${name}?`, message: "It has content and cannot be brought back.", confirmLabel: "Delete", danger: true }))) return;
    if (!removeFrom(blocks, source)) return;
    onChange((latest) => removeFrom(latest, source));
    setOpen(null);
    say(`${name} deleted.`);
    const neighbour = source.math !== undefined ? block : blocks[at + 1] ?? blocks[at - 1];
    if (neighbour) focusAt(keyOf({ block: neighbour.id }));
  };

  const paste = (text: string, after: string) => {
    const block = pastedBlock(text);
    if (!block) return;
    const into = (bs: readonly EditorBlock[]) => {
      const next = insertAfter(bs, after, block);
      if (next && keepsOwnBlocks(bs, next, picture)) return next;
      const end = insertAfter(bs, null, block);
      return end && keepsOwnBlocks(bs, end, picture) ? end : null;
    };
    const result = into(blocks);
    if (!result) {
      say("Could not paste here. A statement holds up to 100 blocks.");
      return;
    }
    onChange((latest) => into(latest));
    const index = result.findIndex((b) => b.id === block.id);
    say(`Pasted ${block.kind === "math" ? "equation" : "text"}, now position ${index + 1} of ${result.length}.`);
    focusAt(keyOf({ block: block.id }));
  };

  // ---- Dragging ---------------------------------------------------------------------------------------------------------

  /** Every place a drop can use, with its height on the screen. */
  const measure = (): { target: PlaceTarget; y: number }[] => {
    const el = list.current;
    if (!el) return [];
    const rows = Array.from(el.querySelectorAll<HTMLElement>(":scope > [data-arrange-block]"));
    const out: { target: PlaceTarget; y: number }[] = [];
    rows.forEach((row, i) => {
      const box = row.getBoundingClientRect();
      const prev = rows[i - 1]?.getBoundingClientRect();
      const id = row.dataset.arrangeBlock!;
      out.push({ target: { before: id }, y: prev ? (prev.bottom + box.top) / 2 : box.top - 4 });
      const block = blocksRef.current.find((b) => b.id === id);
      if (!block) return;
      const lines = Array.from(row.querySelectorAll<HTMLElement>("[data-line]"));
      for (const afterLine of lineGaps(block)) {
        const k = lines.findIndex((line) => Number(line.dataset.line) === afterLine);
        const a = lines[k]?.getBoundingClientRect();
        const b = lines[k + 1]?.getBoundingClientRect();
        if (a && b) out.push({ target: { inside: id, afterLine }, y: (a.bottom + b.top) / 2 });
      }
    });
    const last = rows.at(-1)?.getBoundingClientRect();
    if (last) out.push({ target: { before: null }, y: last.bottom + 4 });
    return out;
  };

  const follow = (x: number, y: number) => {
    const current = dragRef.current;
    const el = list.current;
    if (!current || !el) return;
    const box = el.getBoundingClientRect();
    const near = x >= box.left - 32 && x <= box.right + 32 && y >= box.top - 48 && y <= box.bottom + 48;
    let best: { target: PlaceTarget; y: number } | null = null;
    if (near) for (const spot of measure()) if (!best || Math.abs(spot.y - y) < Math.abs(best.y - y)) best = spot;
    const ok = best && valid.current.has(targetKey(best.target)) ? best : null;
    setDrag({ ...current, x, y, at: ok?.target ?? null, lineY: ok ? ok.y - box.top : null });
  };

  const finish = (drop: boolean) => {
    const current = dragRef.current;
    setDrag(null);
    if (!current) return;
    if (drop && current.at) place(current.source, current.at);
    else say("Move cancelled.");
  };

  const begin = (event: React.PointerEvent, source: PlaceSource, onHandle: boolean) => {
    if (event.button !== 0 || dragRef.current) return;
    press.current?.stop();
    dragged.current = false;
    const touch = event.pointerType === "touch";
    // A mouse or pen drags as soon as it moves, and so does a handle. A finger on a block holds still first, so it can scroll.
    const immediate = onHandle || !touch;
    const origin = { x: event.clientX, y: event.clientY };
    let last = origin;
    let scroll = 0;
    const p: Press = {
      id: event.pointerId,
      started: false,
      stop: () => {
        window.clearTimeout(timer);
        cancelAnimationFrame(scroll);
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onCancel, true);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("contextmenu", onContext, true);
        window.removeEventListener("scroll", onScroll, true);
        if (press.current === p) press.current = null;
      },
    };
    const start = () => {
      if (p.started) return;
      const block = blocksRef.current.find((b) => b.id === source.block);
      if (!block) return p.stop();
      p.started = true;
      dragged.current = true;
      setOpen(null);
      valid.current = new Set(targetsInOrder(blocksRef.current).filter((t) => placeInStatement(blocksRef.current, source, t, picture)).map(targetKey));
      const span = source.math !== undefined && block.kind === "text" ? block.spans[source.math] : undefined;
      const label = span?.kind === "math" ? `Equation, ${withoutKeepMark(span.latex)}` : blockName(block);
      setDrag({ source, label, kind: span ? "math" : block.kind, touch, x: last.x, y: last.y, at: null, lineY: null });
      follow(last.x, last.y);
      const tick = () => {
        // Near the top or bottom of the window the page scrolls, so a block can go anywhere in a long statement.
        const edge = 64;
        const speed = last.y < edge ? -Math.ceil((edge - last.y) / 4) : last.y > window.innerHeight - edge ? Math.ceil((last.y - window.innerHeight + edge) / 4) : 0;
        if (speed) {
          window.scrollBy(0, speed);
          follow(last.x, last.y);
        }
        scroll = requestAnimationFrame(tick);
      };
      scroll = requestAnimationFrame(tick);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      last = { x: ev.clientX, y: ev.clientY };
      if (!p.started) {
        if (Math.hypot(last.x - origin.x, last.y - origin.y) <= SLOP) return;
        if (!immediate) return p.stop();
        start();
      }
      ev.preventDefault();
      follow(last.x, last.y);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      if (p.started) finish(true);
      p.stop();
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== p.id) return;
      if (p.started) finish(false);
      p.stop();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !p.started) return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
      p.stop();
    };
    // A long press on a phone opens no menu of the browser's own.
    const onContext = (ev: Event) => {
      if (p.started || touch) ev.preventDefault();
    };
    const onScroll = () => {
      if (p.started) follow(last.x, last.y);
    };
    const timer = window.setTimeout(start, HOLD_MS);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("contextmenu", onContext, true);
    window.addEventListener("scroll", onScroll, true);
    press.current = p;
  };

  // ---- Menus, keys and paste --------------------------------------------------------------------------------------------------

  const sourceOf = (el: EventTarget | null): PlaceSource | null => {
    const host = el instanceof HTMLElement ? el.closest<HTMLElement>("[data-menu-for]") : null;
    if (!host) return null;
    const [block, math] = host.dataset.menuFor!.split(":");
    return math ? { block, math: Number(math) } : { block };
  };

  const menu = (source: PlaceSource, name: string, image: boolean) => {
    if (open !== keyOf(source)) return null;
    const up = stepTarget(blocks, source, -1, allowed) !== null;
    const down = stepTarget(blocks, source, 1, allowed) !== null;
    return (
      <span role="group" aria-label={`Actions for ${name}`} className="col-span-full flex basis-full flex-wrap gap-2 py-2">
        <Button type="button" variant="outline" className="min-h-11 border-2" data-act="up" disabled={!up} aria-keyshortcuts="Alt+ArrowUp" onClick={() => step(source, -1)}>
          <ArrowUp aria-hidden="true" className="mr-2 size-4" />
          Move up
        </Button>
        <Button type="button" variant="outline" className="min-h-11 border-2" data-act="down" disabled={!down} aria-keyshortcuts="Alt+ArrowDown" onClick={() => step(source, 1)}>
          <ArrowDown aria-hidden="true" className="mr-2 size-4" />
          Move down
        </Button>
        {!image && (
          <Button type="button" variant="outline" className="min-h-11 border-2" data-act="copy" aria-keyshortcuts="Control+C" onClick={() => void copy(source)}>
            <Copy aria-hidden="true" className="mr-2 size-4" />
            Copy
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11 border-2" data-act="delete" onClick={() => void remove(source)}>
          <Trash2 aria-hidden="true" className="mr-2 size-4" />
          Delete
        </Button>
      </span>
    );
  };

  /** A handle or an inline equation: tapped or reached by keyboard its menu opens, and it can be dragged. */
  const trigger = (source: PlaceSource) => ({
    "data-source": "",
    "aria-expanded": open === keyOf(source),
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      // A handle drags at once. A finger on an equation holds still first, as on a block, so it can still scroll the page.
      begin(e, source, source.math === undefined);
    },
    onClick: () => {
      if (dragged.current) {
        dragged.current = false;
        return;
      }
      const key = keyOf(source);
      setOpen((o) => (o === key ? null : key));
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(":focus-visible")) setOpen(keyOf(source));
    },
  });
  const closeOnLeave = (key: string) => (e: React.FocusEvent<HTMLElement>) => {
    if (holdOpen.current || e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    closeMenu(key);
  };

  const lifted = drag?.source;
  const DragIcon = drag?.kind === "image" ? ImageIcon : drag?.kind === "math" ? Sigma : Type;

  return (
    <section aria-labelledby={headingId} className="space-y-2" data-block-order data-tour="studio-order">
      <h3 id={headingId} className="text-base font-medium">{heading}</h3>
      <p className="text-sm text-muted-foreground">Press and hold a block or an equation to move it, or tap its handle.</p>
      <p className="sr-only" role="status" aria-live="polite">{notice}</p>
      <div className="relative">
        <ol
          ref={list}
          className="space-y-2"
          onKeyDown={(e) => {
            const source = sourceOf(e.target);
            if (!source) return;
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "c") {
              e.preventDefault();
              void copy(source);
            } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
              e.preventDefault();
              step(source, e.key === "ArrowUp" ? -1 : 1);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              const key = open;
              setOpen(null);
              focusAt(key);
            }
          }}
          onPaste={(e) => {
            const host = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>("[data-arrange-block]") : null;
            const text = e.clipboardData.getData("text/plain");
            if (!host || !text) return;
            e.preventDefault();
            paste(text, host.dataset.arrangeBlock!);
          }}
        >
          {blocks.map((block, i) => {
            const name = blockName(block);
            const source = { block: block.id };
            const key = keyOf(source);
            const Icon = block.kind === "image" ? ImageIcon : block.kind === "math" ? Sigma : Type;
            const away = lifted?.block === block.id && lifted.math === undefined;
            return (
              <li
                key={block.id}
                data-arrange-block={block.id}
                onPointerDown={(e) => {
                  // The buttons of an open menu are pressed, not dragged.
                  if ((e.target as HTMLElement).closest("[role=group]")) return;
                  begin(e, source, false);
                }}
                className={`grid select-none grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 rounded-lg border-2 bg-background p-2 [-webkit-touch-callout:none] ${away ? "border-dashed opacity-50" : ""}`}
              >
                <span data-menu-for={key} onBlur={closeOnLeave(key)} className="contents">
                  <button
                    type="button"
                    aria-label={`Actions for ${name}, position ${i + 1} of ${blocks.length}`}
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Control+C"
                    className="col-start-1 row-start-1 inline-flex size-11 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing aria-expanded:bg-accent aria-expanded:text-foreground"
                    {...trigger(source)}
                  >
                    <GripVertical aria-hidden="true" className="size-5" />
                  </button>
                  {menu(source, name, block.kind === "image")}
                </span>
                <div className="col-start-2 row-start-1 flex min-h-11 min-w-0 items-start gap-2 py-2">
                  <Icon aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" />
                  {block.kind === "image" ? (
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <MediaThumb mediaId={block.mediaId} />
                      <span className="min-w-0 break-words text-base">{name}</span>
                    </span>
                  ) : block.kind === "math" ? (
                    <span className="min-w-0 overflow-x-auto text-base">
                      <span className="sr-only">{name}</span>
                      <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: mathHtml(block.latex) }} />
                    </span>
                  ) : (
                    <div className="min-w-0 flex-1 whitespace-pre-wrap break-words text-base leading-7">
                      {linesWithIndex(block).map((line, k) =>
                        filled(line) ? (
                          <div key={k} data-line={k}>
                            {line.map((item, j) => {
                              if (item.kind === "text")
                                return emphasisRuns(item.text).map((run, r) => {
                                  let node: React.ReactNode = run.text;
                                  if (run.italic) node = <em>{node}</em>;
                                  if (run.bold) node = <strong>{node}</strong>;
                                  return <span key={`${j}-${r}`}>{node}</span>;
                                });
                              const inline = { block: block.id, math: item.index };
                              const inlineKey = keyOf(inline);
                              const spoken = spokenEquation(withoutKeepMark(item.latex)) || "empty";
                              const out = lifted?.block === block.id && lifted.math === item.index;
                              return (
                                <span key={j} data-menu-for={inlineKey} onBlur={closeOnLeave(inlineKey)} className="contents">
                                  <button
                                    type="button"
                                    aria-label={`Equation ${spoken}, in ${name}. Actions`}
                                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Control+C"
                                    className={`mx-0.5 inline-flex min-h-11 min-w-11 cursor-grab items-center justify-center whitespace-normal rounded-md border border-input bg-muted/60 px-2 align-middle hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:ring-2 aria-expanded:ring-ring ${out ? "opacity-50" : ""}`}
                                    {...trigger(inline)}
                                  >
                                    <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: mathHtml(item.latex) }} />
                                  </button>
                                  {open === inlineKey && <span className="flex whitespace-normal">{menu(inline, `Equation ${spoken}`, false)}</span>}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <div key={k} aria-hidden="true" className="h-4" />
                        ),
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {drag?.lineY != null && (
          <div aria-hidden="true" data-drop-line="" className="pointer-events-none absolute -left-1 -right-1 z-10 h-1 rounded-full bg-foreground" style={{ top: drag.lineY - 2 }}>
            <span className="absolute -left-1 -top-1 size-3 rounded-full border-2 border-foreground bg-background" />
          </div>
        )}
      </div>
      {drag &&
        createPortal(
          <div
            aria-hidden="true"
            data-drag-chip=""
            className="pointer-events-none fixed z-[100] flex max-w-60 items-center gap-2 rounded-full border-2 border-foreground bg-card px-4 py-2 text-sm font-medium text-card-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-150"
            // Beside the pointer and below it, or above a finger, so the line where it lands stays in view.
            style={{ left: drag.x + 16, top: drag.touch ? drag.y - 72 : drag.y + 16 }}
          >
            <DragIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{drag.label}</span>
          </div>,
          document.body,
        )}
    </section>
  );
}
