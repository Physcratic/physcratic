"use client";
import {
  useId,
  useRef,
  useState,
  useEffect,
  cloneElement,
  isValidElement,
  Fragment,
  type ReactNode,
} from "react";
import katex from "katex";
import { AlignCenter, AlignLeft, ArrowDown, Check, ArrowUp, BookOpen, Lightbulb, Plus, Sigma, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextareaPad } from "@/components/physics/math-pad";
import { dollarInsertedAt, splitForEquation, textAfter, undoDollar, type DollarSpan } from "@/lib/studio-dollar";
import { editEmphasis, emphasisRuns, hasEmphasis, splitEmphasis, withoutEmphasis } from "@/lib/inline-emphasis";
import {
  moveItem,
  newBlock,
  type EditorBlock,
} from "@/lib/problem-authoring-editor";
import { canKeepWithText, equationAloneAt, keepsWithText, textBlockPieces, withKeepMark, withoutKeepMark, type InlineSpan } from "@/lib/lone-equation";

export function Field({
  label,
  children,
  help,
}: {
  label: string;
  children: (id: string) => ReactNode;
  help?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {isValidElement<{ "aria-describedby"?: string }>(children(id)) && help
        ? cloneElement(
            children(id) as React.ReactElement<{ "aria-describedby"?: string }>,
            { "aria-describedby": `${id}-help` },
          )
        : children(id)}
      {help && (
        <p
          id={`${id}-help`}
          className="text-xs leading-relaxed text-muted-foreground"
        >
          {help}
        </p>
      )}
    </div>
  );
}
export const inputClass =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
export function MathPreview({
  latex,
  inline = false,
  keyboardScrollable = false,
}: {
  latex: string;
  inline?: boolean;
  keyboardScrollable?: boolean;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [inlineOverflow, setInlineOverflow] = useState(false);
  let html: string;
  try {
    html = katex.renderToString(latex, {
      displayMode: !inline,
      throwOnError: true,
      trust: false,
      maxExpand: 1000,
      maxSize: 20,
      output: "htmlAndMathml",
    });
  } catch {
    html = "";
  }
  useEffect(() => {
    if (!inline || !html || !box.current) return;
    const element = box.current;
    const math = element.querySelector<HTMLElement>(".katex");
    const measure = () => {
      // KaTeX can extend a pixel beyond its box even for U_i. Only actual width pressure needs a scroller.
      setInlineOverflow(Boolean(math && math.getBoundingClientRect().width > element.clientWidth + 3));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (math) observer.observe(math);
    return () => observer.disconnect();
  }, [html, inline]);
  if (!html) {
    return (
      <span className="block text-sm text-destructive">
        Equation preview unavailable. Check LaTeX commands and braces.
      </span>
    );
  }
  const scrollable = !inline || inlineOverflow;
  return (
    <span
      ref={box}
      data-math-preview={inline ? "inline" : "block"}
      tabIndex={keyboardScrollable && scrollable ? 0 : undefined}
      role={keyboardScrollable && scrollable ? "group" : undefined}
      aria-label={keyboardScrollable && scrollable ? "Mathematical expression" : undefined}
      className={
        inline
          ? `inline-block max-w-full align-middle focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${inlineOverflow ? "overflow-x-auto" : "overflow-x-clip [overflow-clip-margin:0.2em]"}`
          : "math-formula community-display block max-w-full overflow-x-auto py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      }
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/**
 * Bold and italic words of a stored text, as <strong> and <em>. The words are React text children, never HTML, and nothing but
 * bold and italic is read from the text. Text with no marks never comes here, so it renders exactly as before.
 */
function EmphasisText({ text }: { text: string }) {
  return (
    <>
      {emphasisRuns(text).map((run, i) => {
        const inner = run.italic ? <em>{run.text}</em> : run.text;
        return run.bold ? <strong key={i}>{inner}</strong> : <Fragment key={i}>{inner}</Fragment>;
      })}
    </>
  );
}

/**
 * A community text block as readers see it. An equation alone on its line is centred and large, like a display equation on an
 * Arena problem, and the text around it stays a paragraph. A block with no such line is the same paragraph as before.
 */
export function MathTextBlock({
  spans,
  className,
  keyboardScrollable = false,
}: {
  spans: readonly InlineSpan[];
  className: string;
  keyboardScrollable?: boolean;
}) {
  const paragraph = (run: readonly InlineSpan[], key?: number) => (
    <p key={key} className={className}>
      {run.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{hasEmphasis(s.text) ? <EmphasisText text={s.text} /> : s.text}</span>
        ) : (
          <MathPreview key={i} latex={s.latex} inline keyboardScrollable={keyboardScrollable} />
        ),
      )}
    </p>
  );
  const pieces = textBlockPieces(spans);
  if (pieces.length === 1 && pieces[0].kind === "text") return paragraph(pieces[0].spans);
  return (
    <div data-text-block="" className="flex min-w-0 flex-col gap-4">
      {pieces.map((piece, i) =>
        piece.kind === "text" ? (
          paragraph(piece.spans, i)
        ) : (
          <MathPreview key={i} latex={piece.latex} keyboardScrollable={keyboardScrollable} />
        ),
      )}
    </div>
  );
}

/**
 * The author's choice for an equation alone on its line: centred like a printed paper, or kept with the text. Two plain
 * buttons. The chosen one is pressed, bold and ticked, so the state is never shown by colour alone.
 */
export function EquationPlacement({
  centred,
  onChoose,
  canKeep = true,
}: {
  centred: boolean;
  /** Called with true for "Centre this equation" and false for "Keep with the text". */
  onChoose: (centred: boolean) => void;
  /** The keep mark still fits within the stored limit. */
  canKeep?: boolean;
}) {
  const option = "min-h-11 border-2 text-base aria-pressed:border-foreground aria-pressed:bg-accent aria-pressed:font-semibold";
  const noteId = useId();
  const tooLong = centred && !canKeep;
  return (
    <div className="space-y-2">
    <div role="group" aria-label="Equation position" className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" className={option} aria-pressed={centred} onClick={() => onChoose(true)}>
        <AlignCenter aria-hidden="true" className="mr-2 size-4" />
        Centre this equation
        {centred && <Check aria-hidden="true" className="ml-2 size-4" />}
      </Button>
      <Button type="button" variant="outline" className={option} aria-pressed={!centred} disabled={tooLong} aria-describedby={tooLong ? noteId : undefined} onClick={() => onChoose(false)}>
        <AlignLeft aria-hidden="true" className="mr-2 size-4" />
        Keep with the text
        {!centred && <Check aria-hidden="true" className="ml-2 size-4" />}
      </Button>
    </div>
    {tooLong && (
      <p id={noteId} className="text-base text-muted-foreground">
        This equation is too long to keep with the text. Make it a little shorter first.
      </p>
    )}
    </div>
  );
}

function EquationInput({
  value,
  onChange,
  label,
  span,
  onKeyDown,
  placement = false,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  /** Which inline equation this is, so focus can be moved to it. */
  span?: string;
  onKeyDown?: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  /** The equation sits alone on its line, so the author can centre it or keep it with the text. */
  placement?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Beside a lone equation the author edits it without the keep mark, and the choice is kept as the equation changes.
  // Anywhere else the mark means nothing, so the field shows and saves exactly what is typed.
  const keep = placement && keepsWithText(value);
  const bare = placement ? withoutKeepMark(value) : value;
  const edit = (next: string) => onChange(placement ? withKeepMark(next, keep) : next);
  return (
    <div className="space-y-3">
      <Field
        label={label}
      >
        {(id) => (
          <textarea
            ref={ref}
            id={id}
            rows={2}
            className={inputClass}
            value={bare}
            maxLength={keep ? 2000 - (value.length - bare.length) : 2000}
            data-span={span}
            onKeyDown={onKeyDown}
            onChange={(e) => edit(e.target.value)}
            spellCheck={false}
          />
        )}
      </Field>
      <TextareaPad textarea={ref} value={bare} onChange={edit} maxLength={keep ? 2000 - (value.length - bare.length) : 2000} as="latex" label={`${label} symbols`} />
      {placement && <EquationPlacement centred={!keep} canKeep={canKeepWithText(value)} onChoose={(centre) => onChange(withKeepMark(value, !centre))} />}
      <div
        className="min-h-14 rounded-md bg-muted/40 px-3"
        role="group"
        aria-label={`${label} preview`}
      >
        <MathPreview latex={placement ? bare : value} inline={keep} />
      </div>
    </div>
  );
}
export function OrderControls({
  index,
  count,
  label,
  move,
  remove,
  canMove,
}: {
  index: number;
  count: number;
  label: string;
  move: (delta: -1 | 1) => void;
  remove: () => void | boolean | Promise<void | boolean>;
  /** A step this says no to is disabled, like a step past the ends. */
  canMove?: (delta: -1 | 1) => boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  async function apply(delta?: -1 | 1) {
    const item = ref.current?.closest<HTMLElement>("[data-order-item]");
    const neighbor = item?.nextElementSibling?.hasAttribute("data-order-item")
      ? item.nextElementSibling
      : item?.previousElementSibling?.hasAttribute("data-order-item")
        ? item.previousElementSibling
        : item?.parentElement;
    const target = delta === undefined ? neighbor : item;
    if (delta === undefined) {
      if ((await remove()) === false) return;
    } else move(delta);
    requestAnimationFrame(() => {
      if (target instanceof HTMLElement && target.isConnected) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    });
  }
  return (
    <div ref={ref} className="flex shrink-0 gap-1">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={index === 0 || canMove?.(-1) === false}
        aria-label={`Move ${label} up`}
        onClick={() => apply(-1)}
      >
        <ArrowUp className="size-4" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        disabled={index === count - 1 || canMove?.(1) === false}
        aria-label={`Move ${label} down`}
        onClick={() => apply(1)}
      >
        <ArrowDown className="size-4" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={`Delete ${label}`}
        onClick={() => apply()}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}
import { MediaImage, UploadControl } from "./media-controls";
import { useConfirm } from "./confirm-sheet";

/** A block the author would lose something by removing. An empty text or equation block asks nothing. */
function blockHasContent(block: EditorBlock) {
  if (block.kind === "image") return true;
  if (block.kind === "math") return block.latex.trim() !== "";
  return block.spans.some((span) => (span.kind === "math" ? span.latex : span.text).trim() !== "");
}

export function BlocksEditor({
  blocks,
  onChange,
  label,
  scope = "statement",
  imagesOnly = false,
  noImages = false,
  uploadDisabled = false,
  canMove,
  tone,
}: {
  blocks: EditorBlock[];
  onChange: (blocks: EditorBlock[]) => void;
  label: string;
  scope?: "statement" | "solution";
  imagesOnly?: boolean;
  /** No picture can be added here, because another editor owns the pictures. */
  noImages?: boolean;
  /** Pictures cannot be uploaded yet, as for a problem that is not saved. */
  uploadDisabled?: boolean;
  /** A move this says no to is disabled. */
  canMove?: (index: number, delta: -1 | 1) => boolean;
  /** Hints sit on an amber card with a lightbulb, a worked solution on a plain card with a book. */
  tone?: "hint" | "solution";
}) {
  const headingId = useId();
  const helpId = useId();
  const [notice, setNotice] = useState("");
  const confirm = useConfirm();
  // The sheet answers later than the click, so a block is removed from the blocks and the handler of the latest render.
  const latest = useRef({ blocks, onChange });
  latest.current = { blocks, onChange };
  // The inline equation $ just made, while it is still empty. Backspace there turns it back into a $.
  const fresh = useRef("");
  const setSpans = (block: Extract<EditorBlock, { kind: "text" }>, spans: DollarSpan[]) =>
    onChange(blocks.map((b) => (b.id === block.id ? { ...block, spans } : b)));
  const focusSpan = (key: string, caret?: number) =>
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLTextAreaElement>(`[data-span="${CSS.escape(key)}"]`);
      el?.focus();
      if (el && caret !== undefined) el.setSelectionRange(caret, caret);
    });
  /** $ in a text span: the text ends, an empty equation follows with focus, and the rest of the text moves after it. */
  const openEquation = (block: Extract<EditorBlock, { kind: "text" }>, si: number, at: number) => {
    const split = splitForEquation(block.spans, si, at);
    if (split.math < 0 || split.spans.length > 100) return false;
    setSpans(block, split.spans);
    fresh.current = `${block.id}:${split.math}`;
    // Cleared first, so the same words are read again on a second equation.
    setNotice("");
    requestAnimationFrame(() => setNotice("Equation field"));
    focusSpan(`${block.id}:${split.math}`, 0);
    return true;
  };
  /** Escape, the right arrow at the end, and Backspace in a new empty equation. */
  const equationKey = (block: Extract<EditorBlock, { kind: "text" }>, si: number, e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const key = `${block.id}:${si}`;
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;
    if (e.key === "Escape" || (e.key === "ArrowRight" && atEnd && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey)) {
      e.preventDefault();
      fresh.current = "";
      const next = textAfter(block.spans, si);
      if (next.spans.length > 100) return;
      if (next.spans.length !== block.spans.length) setSpans(block, next.spans);
      focusSpan(`${block.id}:${next.index}`, 0);
    } else if (e.key === "Backspace" && el.value === "" && fresh.current === key) {
      e.preventDefault();
      fresh.current = "";
      const back = undoDollar(block.spans, si);
      if (back.index < 0) return;
      setSpans(block, back.spans);
      focusSpan(`${block.id}:${back.index}`, back.caret);
    } else if (e.key.length === 1 || e.key === "Delete") fresh.current = "";
  };
  return (
    <div
      role={tone ? "group" : undefined}
      aria-labelledby={tone ? headingId : undefined}
      aria-describedby={tone === "hint" ? helpId : undefined}
      className={`space-y-4 ${
        tone === "hint"
          ? "rounded-lg border border-amber-ink bg-amber-tint p-3 text-foreground sm:p-4 [&_.text-muted-foreground]:text-foreground"
          : tone === "solution"
            ? "rounded-lg border bg-card p-3 sm:p-4"
            : ""
      }`}
    >
      <p className="sr-only" role="status">
        {notice}
      </p>
      <div className="flex items-center justify-between gap-3">
        {tone ? (
          <h3 id={headingId} className={`flex items-center gap-2 text-base font-semibold ${tone === "hint" ? "text-amber-ink" : ""}`}>
            {tone === "hint" ? <Lightbulb aria-hidden="true" className="size-5 shrink-0" /> : <BookOpen aria-hidden="true" className="size-5 shrink-0" />}
            {label}
          </h3>
        ) : (
          <p className="text-sm font-medium text-muted-foreground">
            {label}
          </p>
        )}
        <span className="text-xs text-muted-foreground">
          {blocks.length} {blocks.length === 1 ? "block" : "blocks"}
        </span>
      </div>
      {tone === "hint" && <p id={helpId} className="text-sm text-muted-foreground">Students will see these hints.</p>}
      {blocks.map((block, index) => (
        <div
          key={block.id}
          data-order-item
          tabIndex={-1}
          aria-label={`${label} block ${index + 1}`}
          className="rounded-lg border border-dashed p-3 sm:p-4"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {block.kind === "math"
                ? "Equation"
                : block.kind === "image"
                  ? "Image"
                  : "Text"}{" "}
              {index + 1}
            </span>
            <OrderControls
              index={index}
              count={blocks.length}
              canMove={canMove ? (delta) => canMove(index, delta) : undefined}
              label={`${label} block ${index + 1}`}
              move={(delta) => {
                onChange(moveItem(blocks, index, delta));
                setNotice(
                  `${label} block ${index + 1} moved to position ${index + delta + 1}.`,
                );
              }}
              remove={async () => {
                if (
                  blockHasContent(block) &&
                  !(await confirm({
                    title: `Remove ${label} block ${index + 1}?`,
                    message: "It has content and cannot be brought back.",
                    confirmLabel: "Remove block",
                    danger: true,
                  }))
                )
                  return false;
                const current = latest.current.blocks;
                if (!current.some((b) => b.id === block.id)) return false;
                latest.current.onChange(current.filter((b) => b.id !== block.id));
                setNotice(
                  `${label} block deleted. ${current.length - 1} remain.`,
                );
              }}
            />
          </div>
          {block.kind === "math" ? (
            <EquationInput
              label={`${label} equation ${index + 1}`}
              value={block.latex}
              onChange={(latex) =>
                onChange(
                  blocks.map((b) =>
                    b.id === block.id ? { ...block, latex } : b,
                  ),
                )
              }
            />
          ) : block.kind === "text" ? (
            <div className="space-y-3">
              {block.spans.map((span, si) => (
                <div key={si} className="space-y-1">
                  {span.kind === "text" ? (
                    <Field
                      label={`${label} text ${index + 1}${block.spans.length > 1 ? `, span ${si + 1}` : ""}`}
                    >
                      {(id) => (
                        <div className="space-y-2">
                        <textarea
                          id={id}
                          className={inputClass}
                          rows={3}
                          // Bold and italic from the Simple text box are kept but not shown here, so the box holds only the words.
                          value={withoutEmphasis(span.text)}
                          maxLength={12000}
                          data-span={`${block.id}:${si}`}
                          onChange={(e) => {
                            // A $ typed at a caret opens an equation, read from the change so phone keyboards count too. A $ that
                            // replaced a selection changes the length by less than one, so it stays a $ and Ctrl+Z gives the text back.
                            const at = dollarInsertedAt(withoutEmphasis(span.text), e.target.value);
                            if (at >= 0 && !(e.nativeEvent as InputEvent).isComposing && openEquation(block, si, at)) return;
                            onChange(
                              blocks.map((b) =>
                                b.id === block.id
                                  ? {
                                      ...block,
                                      spans: block.spans.map((s, i) =>
                                        i === si
                                          ? {
                                              kind: "text",
                                              text: editEmphasis(span.text, e.target.value),
                                            }
                                          : s,
                                      ),
                                    }
                                  : b,
                              ),
                            );
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={block.spans.length >= 100}
                          aria-label={`Insert equation in ${label} text ${index + 1}`}
                          onClick={() => {
                            const el = document.getElementById(id) as HTMLTextAreaElement | null;
                            const at = el?.selectionStart ?? withoutEmphasis(span.text).length;
                            const [before, after] = splitEmphasis(span.text, at);
                            const insert = [
                              { kind: "text" as const, text: before },
                              { kind: "math" as const, latex: "" },
                              { kind: "text" as const, text: after },
                            ].filter((s2) => s2.kind === "math" || s2.text);
                            onChange(
                              blocks.map((b) =>
                                b.id === block.id
                                  ? { ...block, spans: [...block.spans.slice(0, si), ...insert, ...block.spans.slice(si + 1)] }
                                  : b,
                              ),
                            );
                          }}
                        >
                          <Sigma aria-hidden="true" className="mr-1 size-4" />
                          Equation
                        </Button>
                        </div>
                      )}
                    </Field>
                  ) : (
                    <EquationInput
                      label={`${label} inline equation ${si + 1}`}
                      value={span.latex}
                      span={`${block.id}:${si}`}
                      placement={equationAloneAt(block.spans, si) && !!span.latex.trim()}
                      onKeyDown={(e) => equationKey(block, si, e)}
                      onChange={(latex) =>
                        onChange(
                          blocks.map((b) =>
                            b.id === block.id
                              ? {
                                  ...block,
                                  spans: block.spans.map((s, i) =>
                                    i === si ? { kind: "math", latex } : s,
                                  ),
                                }
                              : b,
                          ),
                        )
                      }
                    />
                  )}
                  {block.spans.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        onChange(
                          blocks.map((b) =>
                            b.id === block.id
                              ? {
                                  ...block,
                                  spans: block.spans.filter((_, i) => i !== si),
                                }
                              : b,
                          ),
                        )
                      }
                    >
                      Remove span {si + 1}
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={block.spans.length >= 100}
                  onClick={() =>
                    onChange(
                      blocks.map((b) =>
                        b.id === block.id
                          ? {
                              ...block,
                              spans: [
                                ...block.spans,
                                { kind: "math", latex: "" },
                              ],
                            }
                          : b,
                      ),
                    )
                  }
                >
                  + Inline equation
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={block.spans.length >= 100}
                  onClick={() =>
                    onChange(
                      blocks.map((b) =>
                        b.id === block.id
                          ? {
                              ...block,
                              spans: [
                                ...block.spans,
                                { kind: "text", text: "" },
                              ],
                            }
                          : b,
                      ),
                    )
                  }
                >
                  + Text span
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <MediaImage
                mediaId={block.mediaId}
                alt={block.alt}
                caption={block.caption}
              />
              <Field
                label={`${label} image ${index + 1} alt text`}
              >
                {(id) => (
                  <input
                    id={id}
                    className={inputClass}
                    value={block.alt}
                    maxLength={1000}
                    onChange={(e) =>
                      onChange(
                        blocks.map((b) =>
                          b.id === block.id
                            ? { ...block, alt: e.target.value }
                            : b,
                        ),
                      )
                    }
                  />
                )}
              </Field>
              <Field label={`${label} image ${index + 1} caption`}>
                {(id) => (
                  <input
                    id={id}
                    className={inputClass}
                    value={block.caption}
                    maxLength={2000}
                    onChange={(e) =>
                      onChange(
                        blocks.map((b) =>
                          b.id === block.id
                            ? { ...block, caption: e.target.value }
                            : b,
                        ),
                      )
                    }
                  />
                )}
              </Field>
              <UploadControl
                purpose={`${scope}-image`}
                disabled={uploadDisabled}
                label={`Replace ${label.toLowerCase()} image ${index + 1}`}
                onUploaded={(file) =>
                  onChange(
                    blocks.map((b) =>
                      b.id === block.id ? { ...block, mediaId: file.id } : b,
                    ),
                  )
                }
              />
            </div>
          )}
        </div>
      ))}
      {blocks.length < 100 && !noImages && (
        <UploadControl
          purpose={`${scope}-image`}
          disabled={uploadDisabled}
          label={`Upload image to ${label.toLowerCase()}`}
          onUploaded={(file) =>
            onChange([
              ...blocks,
              {
                id: crypto.randomUUID(),
                kind: "image",
                mediaId: file.id,
                alt: "",
                caption: "",
              },
            ])
          }
        />
      )}
      {!imagesOnly && <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={blocks.length >= 100}
          onClick={() => onChange([...blocks, newBlock("text")])}
        >
          <Plus className="mr-1 size-4" />
          Add text to {label.toLowerCase()}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={blocks.length >= 100}
          onClick={() => onChange([...blocks, newBlock("math")])}
        >
          + Add equation to {label.toLowerCase()}
        </Button>
      </div>}
    </div>
  );
}
export function ReaderBlocks({ blocks }: { blocks: EditorBlock[] }) {
  return (
    <div className="space-y-5">
      {blocks.map((block) =>
        block.kind === "math" ? (
          <MathPreview key={block.id} latex={block.latex} />
        ) : block.kind === "text" ? (
          <MathTextBlock key={block.id} spans={block.spans} className="whitespace-pre-wrap break-words leading-7" />
        ) : (
          <MediaImage
            key={block.id}
            mediaId={block.mediaId}
            alt={block.alt}
            caption={block.caption}
          />
        ),
      )}
    </div>
  );
}

export function NumberInput({
  id,
  value,
  onValue,
  nonnegative = false,
}: {
  id: string;
  value: number | string | null | undefined;
  onValue: (value: number | string | null) => void;
  nonnegative?: boolean;
}) {
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      className={inputClass}
      maxLength={80}
      value={value ?? ""}
      aria-invalid={
        value !== undefined &&
        (typeof value !== "number" || (nonnegative && value < 0))
      }
      onBlur={() => {
        if (
          typeof value === "string" &&
          value.trim() &&
          Number.isFinite(Number(value))
        )
          onValue(Number(value));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        const complete =
          /^[+-]?(?:\d+|\d*\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) &&
          Number.isFinite(Number(raw));
        onValue(
          raw === ""
            ? null
            : complete && !(Number(raw) === 0 && raw.startsWith("-"))
              ? Number(raw)
              : raw,
        );
      }}
    />
  );
}
