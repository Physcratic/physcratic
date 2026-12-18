import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { bodyText, visibleStrings, wordCount } from "../lib/learn/reading";
import type { Block } from "../lib/learn/types";

const terms: Block = {
  type: "terms",
  items: [
    { term: "Answer preview", text: "Try what a student might type." },
    { term: "**Hints**", text: "Shown <one> at a time." },
  ],
};

test("a terms block renders a description list with each name in bold and its text after it", async () => {
  // The Next.js server component relies on the automatic JSX runtime. Under tsx it needs React in scope.
  (globalThis as { React?: unknown }).React = React;
  const { ArticleBody } = await import("../components/learn/article-body");
  const html = renderToStaticMarkup(React.createElement(ArticleBody, { blocks: [terms], sources: [] }));
  assert.match(html, /<dl class="max-w-prose space-y-4">/);
  assert.match(html, /<div><dt class="font-semibold">Answer preview<\/dt><dd>Try what a student might type\.<\/dd><\/div>/);
  // Strings are text, never markup: no markdown or HTML inside them is parsed.
  assert.match(html, /<dt class="font-semibold">\*\*Hints\*\*<\/dt><dd>Shown &lt;one&gt; at a time\.<\/dd>/);
  assert.doesNotMatch(html, /<strong|<b>|<one>/);
  assert.equal(html.match(/<dt /g)?.length, 2);
  assert.equal(html.match(/<dd>/g)?.length, 2);
});

test("a terms block counts every name and text towards the reading time and the copy checks", () => {
  assert.deepEqual(bodyText([terms]), ["Answer preview", "Try what a student might type.", "**Hints**", "Shown <one> at a time."]);
  assert.equal(wordCount([terms]), 2 + 6 + 1 + 5);
  for (const value of bodyText([terms])) assert.ok(visibleStrings([terms]).includes(value), value);
});
