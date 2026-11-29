import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProgressAvailability } from "../components/physics/progress-availability";
import type { ProblemProgress } from "../lib/problem-progress-contracts";

(globalThis as { React?: unknown }).React = React;
const render = (progress: Pick<ProblemProgress, "sources" | "sourceStates">) => renderToStaticMarkup(React.createElement(ProgressAvailability, { progress, retry: () => {} }));
test("disabled practice with available Community explains the limit without a useless retry", () => {
  const out=render({sources:{practice:false,authored:true},sourceStates:{practice:"disabled",authored:"available"}});
  assert.match(out,/Practice and Arena account saving is currently off/);
  assert.doesNotMatch(out,/Retry progress|could not be loaded/);
});
test("each real failure remains retryable, including Community failure while practice is off", () => {
  for(const practice of ["disabled","unavailable"] as const){
    const out=render({sources:{practice:false,authored:false},sourceStates:{practice,authored:"unavailable"}});
    assert.match(out,/Community progress could not be loaded/);
    assert.match(out,/Retry progress/);
  }
  assert.match(render({sources:{practice:false,authored:true}}),/Practice and Arena progress could not be loaded/);
});
test("complete history has no warning and old boolean responses keep failure semantics", () => {
  assert.equal(render({sources:{practice:true,authored:true}}),"");
  assert.match(render({sources:{practice:true,authored:false}}),/Community progress could not be loaded/);
  assert.doesNotMatch(render({sources:{practice:false,authored:true}}),/currently off/);
});
