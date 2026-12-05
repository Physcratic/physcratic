import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** Each screen names its copy, so the cause tests in lib/request-failure.test.ts cover what it shows. */
const screens: [string, string[]][] = [
  ["lib/problem-authoring-editor.ts", ["studioSave", "studioPublish", "studioUnpublish"]],
  ["components/authoring/workspace.tsx", ["studioDrafts", "studioOpenDraft", "studioUpload", "studioCleanup", "studioDelete"]],
  ["components/authoring/problem-editor.tsx", ["studioServerCopy"]],
  ["components/authoring/media-controls.tsx", ["studioMediaUpload", "studioUpload", "studioOldUploads"]],
  ["components/physics/solution-submission-form.tsx", ["solutionUpload", "solutionSave"]],
  ["components/community/discussions.tsx", ["discussionRead", "discussionWrite"]],
  ["components/contests/contest-room.tsx", ["contestLoad", "contestJoin"]],
  ["components/authoring/solution-permissions.tsx", ["solutionPermission"]],
];

for (const [path, keys] of screens)
  test(`${path} shows request failures through the helper`, () => {
    const source = read(path);
    assert.match(source, /requestFailureMessage\(/);
    for (const key of keys) assert.match(source, new RegExp(`failureCopy\\.${key}\\b`), key);
    // The old pattern put the exception's own text on screen. The written solution keeps one, for the recovery
    // journal's own sentences, and only after the schema check that turns validation into plain words.
    const raw = source.match(/instanceof Error\s*\?\s*\w+\.message/g) ?? [];
    if (path.endsWith("solution-submission-form.tsx")) {
      assert.equal(raw.length, 1);
      assert.ok(source.indexOf("submissionIssueMessage(check.error.issues)") < source.indexOf("journal.begin(attempt)"));
    } else assert.equal(raw.length, 0);
    assert.doesNotMatch(source, /refused\[0\]\.reason\.message/);
  });

test("Studio uploads and the written solution read replies through readReply, not a bare response.json()", () => {
  for (const path of ["components/authoring/media-controls.tsx", "components/authoring/pdf-drop.tsx", "components/physics/solution-submission-form.tsx", "components/authoring/solution-permissions.tsx"]) {
    const source = read(path);
    assert.match(source, /readReply\(response\)/, path);
    assert.doesNotMatch(source, /await response\.json\(\)/, path);
  }
});

test("the solution permission message no longer talks about 409 or the PUT", () => {
  const source = read("components/authoring/solution-permissions.tsx");
  assert.doesNotMatch(source, /possibly 409|retry the PUT/);
});

test("the submissions route returns a plain validation message and logs only field paths and codes", () => {
  const source = read("app/api/submissions/route.ts");
  assert.doesNotMatch(source, /issues\[0\]\??\.message/);
  assert.match(source, /submissionError\(submissionIssueMessage\(parsed\.error\.issues\), 400\)/);
  assert.match(source, /console\.warn\("submission rejected by validation", parsed\.error\.issues\.map\(\(issue\) => \(\{ path: issue\.path\.join\("\."\), code: issue\.code \}\)\)\)/);
});

test("the written solution confirms its receipt through confirmReply, so a failed confirmation reads as unconfirmed", () => {
  assert.match(read("components/physics/solution-submission-form.tsx"), /confirmReply\(\(\) => journal\.accept\(result\)\)/);
});

test("the Studio error heading comes from errorHeading, not a fixed lost save sentence", () => {
  const source = read("components/authoring/problem-editor.tsx");
  assert.match(source, /errorHeading\(phase, snapshot\.failed\)/);
  assert.doesNotMatch(source, /"Your work has not been saved"/);
});
