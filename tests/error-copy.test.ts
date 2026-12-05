import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

/**
 * Error words on the answer check, saved checks and progress screens. These files need a session, SWR or a database
 * to render, so the wiring is read from the source. lib/archive-check-copy.test.ts checks the words themselves.
 */
const read = (file: string) => readFileSync(file, "utf8");
const panel = read("components/physics/archive-answer-panel.tsx");

test("a problem with what was typed is shown under the boxes with no title, and a server failure keeps the title", () => {
  for (const cause of ["chooseDraft", "empty", "tooLong", "noBackup"]) assert.match(panel, new RegExp(`fail\\(localCheckText\\.${cause}, true\\)`), cause);
  assert.match(panel, /\} catch \(reason\) \{ fail\(reason instanceof Error \? reason\.message : "Could not prepare the check\.", true\); return; \}/, "a refused journal start is local too");
  assert.match(panel, /error=\{localError \? "" : error\}/, "a local error never reaches the titled alert");
  assert.match(panel, /\{localError && error && <p role="alert" className="text-sm text-destructive">\{error\}<\/p>\}/);
  assert.match(panel, /if \(!controller\.signal\.aborted\) fail\(failedCheckText\(/, "a failed request is not local");
  assert.match(panel, /if \(reason instanceof SaveRejected\) \{ fail\(reason\.message\); return "rejected"; \}/);
  assert.equal(panel.match(/setError\((?!"")/g)?.length, 1, "every error goes through fail, which sets both");
});

test("the panel never shows a raw parse error or a validation dump", () => {
  assert.match(panel, /await response\.json\(\)\.catch\(\(reason: unknown\) => \{ throw new Error\(unreadableText\(reason\)/);
  assert.match(panel, /\.catch\(\(reason: unknown\) => \{ throw new Error\(connectionText\(reason\)/);
  assert.doesNotMatch(panel, /(?:practiceCheckReceiptSchema|archiveGradeResponseSchema)\.parse\(/, "replies are checked with safeParse");
  assert.match(panel, /if \(receipt\?\.success === false \|\| !graded\.success\) throw new Error\(checkFailureText\.updated\);/);
  assert.match(panel, /const message = errorReplyText\(body\);/);
  assert.match(panel, /failedCheckText\(reason instanceof Error \? reason\.message : checkFailureText\.fault, shouldSave, reason instanceof SaveRejected\)/);
});

test("a save that is confirmed but not cleared locally just says it is saved", () => {
  assert.match(panel, /setSaveMessage\(journal\.book\.pending \? "Saved to your account\." : "Saved to your account\. Your dashboard will update\."\);/);
  assert.doesNotMatch(panel, /cleanup failed/i);
});

test("the shared form keeps one plain line after a server error", () => {
  const form = read("components/physics/answer-check-form.tsx");
  assert.match(form, /<AlertTitle>Could not check your answers<\/AlertTitle><AlertDescription>\{error\} Your answers are still in the boxes\. \{errorAction\}/);
});

test("progress that does not load says so and offers the way to try again that the screen has", () => {
  const history = read("components/physics/problem-history.tsx");
  assert.match(history, /We couldn&apos;t load your progress\. Try again\.<\/p>\s*<Button[^>]*onClick=\{\(\) => mutate\(\)\}>Retry progress<\/Button>/);
  const completions = read("components/personal-completions/completion-history.tsx");
  assert.match(completions, /\{error \? <p role="alert" className="text-sm text-destructive">We couldn&apos;t load the problems you marked complete\. Reload the page to try again\.<\/p>\s*: !data/, "the error branch has no retry button, so it says to reload");
});

test("archive notes over the byte limit ask for shorter notes, and any other unreadable body asks for a reload", () => {
  const route = read("app/api/archive-progress/route.ts");
  assert.match(route, /reason instanceof RangeError \? "Your notes are too long to save\. Shorten them and try again\." : "Reload the page and try again\."/);
  assert.doesNotMatch(route, /Invalid or oversized/);
});

test("changed copy has no semicolons, en dashes or em dashes", () => {
  const files = ["components/physics/archive-answer-panel.tsx", "components/physics/answer-check-form.tsx", "components/physics/problem-history.tsx", "components/personal-completions/completion-history.tsx", "app/api/archive-progress/route.ts", "lib/archive-grading.ts", "lib/archive-grading-request.ts", "lib/practice-check-api.ts", "lib/practice-check-client.ts", "lib/practice-check-route.ts", "lib/api-client.ts", "lib/archive-check-copy.ts"];
  for (const file of files) {
    for (const quoted of read(file).matchAll(/(["'`])((?:(?!\1)[^\\\n]|\\.){12,})\1/g)) {
      const words = quoted[2];
      if (!/^[A-Z][a-z']+ [a-z]/.test(words)) continue;
      assert.doesNotMatch(words, /[;–—]/, `${file}: ${words}`);
    }
  }
});
