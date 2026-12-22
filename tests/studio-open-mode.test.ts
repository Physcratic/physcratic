import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ensureSimpleShape, opensInPdfMode } from "../components/authoring/simple-model";
import { newProblem, type EditorDraft } from "../lib/problem-authoring-editor";

// Reopening a problem from the authoring list opens it in the mode it was written in.
// A problem written in the steps has pictures too, so a picture alone must not open PDF mode.
const id = () => crypto.randomUUID();
const text = (t: string) => ({ id: id(), kind: "text" as const, spans: [{ kind: "text" as const, text: t }] });
function draft(state: "draft" | "published" = "draft"): EditorDraft {
  const d: EditorDraft = { ...structuredClone(newProblem()), problemId: id(), version: 1, state, slug: "" };
  ensureSimpleShape(d);
  return d;
}
function stepsProblem(state: "draft" | "published") {
  const d = draft(state), picture = id();
  d.content.title = "Moving Cart";
  d.content.context = [text("A cart rolls down a ramp."), { id: id(), kind: "image", mediaId: picture, alt: "Cart on a ramp", caption: "" }];
  d.content.attachments = [{ id: picture, purpose: "statement-image" }];
  d.content.sections[0].parts[0].blocks = [text("Find the speed at the bottom.")];
  return d;
}

test("a new problem opens in the normal editor", () => {
  assert.equal(opensInPdfMode(draft()), false);
});

test("a problem written in the steps, with a picture, reopens in the normal editor, draft or published", () => {
  for (const state of ["draft", "published"] as const) assert.equal(opensInPdfMode(stepsProblem(state)), false, state);
});

test("a problem written in the steps keeps the normal editor when it has a solution PDF", () => {
  const d = stepsProblem("published");
  d.content.attachments.push({ id: id(), purpose: "solution-pdf" });
  assert.equal(opensInPdfMode(d), false);
});

test("a problem with a statement PDF reopens in PDF mode, draft or published", () => {
  for (const state of ["draft", "published"] as const) {
    const d = draft(state);
    d.content.attachments = [{ id: id(), purpose: "statement-pdf" }, { id: id(), purpose: "solution-pdf" }];
    assert.equal(opensInPdfMode(d), true, state);
    const withPictures = stepsProblem(state);
    withPictures.content.attachments.push({ id: id(), purpose: "statement-pdf" });
    assert.equal(opensInPdfMode(withPictures), true, `${state} with pictures`);
  }
});

test("a PDF mode draft with only its solution PDF so far reopens in PDF mode", () => {
  const d = draft();
  d.content.attachments = [{ id: id(), purpose: "solution-pdf" }];
  assert.equal(opensInPdfMode(d), true);
});

test("the editor chooses its opening mode with opensInPdfMode, after the author's choice in this tab", () => {
  const source = readFileSync("components/authoring/simple-editor.tsx", "utf8");
  const start = source.indexOf("const [fileFirst, setFileFirst] = useState(");
  const init = source.slice(start, source.indexOf("});", start));
  assert.match(init, /sessionStorage\.getItem\(workflowKey\)/);
  assert.match(init, /return opensInPdfMode\(draft\);/);
  assert.doesNotMatch(init, /kind === "image"/);
});
