// Drag and drop, keyboard moves and equation copy in the Problem Studio block order list, for tests/block-drag.browser.mjs. The
// real BlockOrder and RichMathText, no API and no database. The list edits a question's blocks the way the Simple editor does, with
// each change applied to the latest blocks. A second text box stands for another problem, to paste a copied equation into.
import React, { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BlockOrder } from "../components/authoring/block-order";
import { RichMathText, type Span } from "../components/authoring/rich-math-text";
import { ConfirmProvider } from "../components/authoring/confirm-sheet";
import { ReaderBlocks } from "../components/authoring/editor-fields";
import { BOLD_CLOSE, BOLD_OPEN } from "../lib/inline-emphasis";
import type { EditorBlock } from "../lib/problem-authoring-editor";

declare global {
  interface Window { __blocks: EditorBlock[]; __other: Span[]; __reset: () => number }
}

const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
export const start = (): EditorBlock[] => [
  { id: id(1), kind: "text", spans: [
    { kind: "text", text: `A cart rolls down a ${BOLD_OPEN}ramp${BOLD_CLOSE} with ` },
    { kind: "math", latex: "a = g\\sin\\theta" },
    { kind: "text", text: " here.\nConcepts and results used in this problem\nEnergy is conserved." },
  ] },
  { id: id(2), kind: "image", mediaId: id(3), alt: "A cart on a ramp", caption: "" },
  { id: id(4), kind: "math", latex: "v^2 = 2gh" },
];

function Harness() {
  const [blocks, setBlocks] = useState<EditorBlock[]>(start);
  const [other, setOther] = useState<Span[]>([{ kind: "text", text: "Another problem: " }]);
  const [round, setRound] = useState(0);
  const latest = useRef(blocks);
  latest.current = blocks;
  window.__blocks = blocks;
  window.__other = other;
  window.__reset = () => {
    setBlocks(start());
    setOther([{ kind: "text", text: "Another problem: " }]);
    setRound(round + 1);
    return round + 1;
  };
  return (
    <ConfirmProvider>
      <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4" key={round} data-round={round}>
        <h1 className="text-2xl font-semibold">Block order check</h1>
        <BlockOrder
          heading="Order of the question"
          blocks={blocks}
          onChange={(change) => {
            const next = change(structuredClone(latest.current));
            if (next) setBlocks(next);
          }}
        />
        <section className="space-y-3" data-editor="other">
          <p id="other-label" className="text-base font-semibold">Another problem</p>
          <RichMathText id="other" labelId="other-label" spans={other} onChange={setOther} placeholder="" />
        </section>
        <section aria-label="Student preview" data-view="preview" className="space-y-4 rounded-lg border p-4">
          <ReaderBlocks blocks={blocks} />
        </section>
      </main>
    </ConfirmProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
