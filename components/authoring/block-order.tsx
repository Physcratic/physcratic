"use client";
import { ArrowDown, ArrowUp, GripVertical, Image as ImageIcon, Sigma, SplitSquareVertical, Type } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { EditorBlock } from "@/lib/problem-authoring-editor";
import { blockName, canMoveBlockTo, canSplitTextAt, moveBlockTo, movedMessage, splitTextAt } from "./simple-model";

const DRAG_TYPE = "application/x-physcratic-block";

/**
 * The order of a statement's blocks, so an author can put a picture anywhere among the text and equations. A row can be
 * dragged, and every row has Move up and Move down buttons that are always shown and work from the keyboard. Each move is
 * announced. Shown only when there is a picture and something to move it past, so a problem without one looks as before.
 */
export function BlockOrder({
  heading,
  blocks,
  picture = true,
  onMove,
  onSplit,
}: {
  /** Such as "Order of part A". */
  heading: string;
  blocks: readonly EditorBlock[];
  /** Whether the first picture is Simple's own picture box, as for a question. */
  picture?: boolean;
  /** Moves the block at `from` to `to` in the latest blocks, with moveBlockTo. */
  onMove: (from: number, to: number) => void;
  /** Splits the text block at `index` at its line breaks, with splitTextAt. Without it no text can be split here. */
  onSplit?: (index: number) => void;
}) {
  const headingId = useId();
  const [notice, setNotice] = useState("");
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  if (blocks.length < 2 || !blocks.some((b) => b.kind === "image")) return null;

  const move = (from: number, to: number, focus: "up" | "down" | null) => {
    const next = moveBlockTo(blocks, from, to, picture);
    if (!next) return;
    onMove(from, to);
    // Cleared first, so the same words are read again after a second move.
    setNotice("");
    requestAnimationFrame(() => setNotice(movedMessage(next, to)));
    if (focus) requestAnimationFrame(() => {
      const button = list.current?.querySelector<HTMLButtonElement>(`[data-row="${to}"] [data-move="${focus}"]`);
      const target = button && !button.disabled ? button : list.current?.querySelector<HTMLElement>(`[data-row="${to}"] [data-move]:not(:disabled)`);
      target?.focus();
    });
  };

  const split = (index: number) => {
    const next = splitTextAt(blocks, index);
    if (!next || !onSplit) return;
    onSplit(index);
    const pieces = next.length - blocks.length + 1;
    setNotice("");
    requestAnimationFrame(() => setNotice(`Text split into ${pieces} blocks, now ${index + 1} to ${index + pieces} of ${next.length}.`));
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-row="${index}"] [data-move]:not(:disabled)`)?.focus());
  };

  return (
    <section aria-labelledby={headingId} className="space-y-2" data-block-order>
      <h3 id={headingId} className="text-base font-medium">{heading}</h3>
      <p className="text-sm text-muted-foreground">Drag a row or use the arrows. Students see the blocks in this order.{onSplit ? " To put a picture between two lines of text, split the text first." : ""}</p>
      <p className="sr-only" role="status" aria-live="polite">{notice}</p>
      <ol ref={list} className="space-y-2">
        {blocks.map((block, i) => {
          const name = blockName(block);
          const Icon = block.kind === "image" ? ImageIcon : block.kind === "math" ? Sigma : Type;
          const upOk = i > 0 && canMoveBlockTo(blocks, i, i - 1, picture);
          const downOk = i < blocks.length - 1 && canMoveBlockTo(blocks, i, i + 1, picture);
          const dropOk = dragFrom !== null && dragFrom !== i && canMoveBlockTo(blocks, dragFrom, i, picture);
          return (
            <li
              key={block.id}
              data-row={i}
              draggable={upOk || downOk}
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, String(i));
                e.dataTransfer.effectAllowed = "move";
                setDragFrom(i);
              }}
              onDragEnd={() => {
                setDragFrom(null);
                setDropAt(null);
              }}
              onDragOver={(e) => {
                // Only a row of this list moves here. A file dragged in is left to the picture's own drop zone.
                if (!e.dataTransfer.types.includes(DRAG_TYPE) || !dropOk) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setDropAt(i);
              }}
              onDragLeave={() => setDropAt((at) => (at === i ? null : at))}
              onDrop={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                const from = Number(e.dataTransfer.getData(DRAG_TYPE));
                setDragFrom(null);
                setDropAt(null);
                if (Number.isInteger(from)) move(from, i, null);
              }}
              className={`flex min-w-0 items-center gap-2 rounded-lg border-2 bg-background p-2 ${dropAt === i ? "border-ring" : ""} ${dragFrom === i ? "opacity-60" : ""}`}
            >
              <GripVertical aria-hidden="true" className={`size-5 shrink-0 text-muted-foreground ${upOk || downOk ? "cursor-grab" : "opacity-40"}`} />
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="line-clamp-2 min-w-0 flex-1 break-words text-base">
                <span className="sr-only">{i + 1} of {blocks.length}, </span>
                {name}
              </span>
              {onSplit && canSplitTextAt(blocks, i) && (
                <Button type="button" variant="outline" className="min-h-11 shrink-0" aria-label={`Split ${name} at line breaks`} onClick={() => split(i)}>
                  <SplitSquareVertical aria-hidden="true" className="mr-2 size-4" />
                  Split
                </Button>
              )}
              <Button type="button" variant="outline" size="icon" data-move="up" disabled={!upOk} aria-label={`Move ${name} up`} onClick={() => move(i, i - 1, "up")}>
                <ArrowUp aria-hidden="true" className="size-5" />
              </Button>
              <Button type="button" variant="outline" size="icon" data-move="down" disabled={!downOk} aria-label={`Move ${name} down`} onClick={() => move(i, i + 1, "down")}>
                <ArrowDown aria-hidden="true" className="size-5" />
              </Button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
