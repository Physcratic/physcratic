import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import LearnPage from "../app/learn/page";
import LearnArticlePage, { generateStaticParams, generateMetadata } from "../app/learn/[slug]/page";
import { articles } from "../lib/learn/articles";

Object.assign(globalThis, { React });

test("the existing Learn hub and article renderer publish both product guides without a false reviewer", async () => {
  const hub = renderToStaticMarkup(React.createElement(LearnPage));
  assert.doesNotMatch(hub, /The olympiad guides include numbered sources\./);
  for (const slug of ["how-to-use-physcratic", "how-to-write-a-problem"]) {
    assert.ok(generateStaticParams().some((p) => p.slug === slug));
    assert.ok(hub.includes(`/learn/${slug}`));
    const props = { params: Promise.resolve({ slug }) };
    const html = renderToStaticMarkup(await LearnArticlePage(props));
    assert.doesNotMatch(html, /Product documentation\. No independent human review|Editorial review pending|Tips reviewed by an IPhO medallist|Reviewed by|reviewedBy|Arrow Dunatos|sources-heading/);
    assert.match(html, /href="\/dashboard/);
    const metadata = await generateMetadata(props);
    assert.deepEqual(metadata.alternates, { canonical: `/learn/${slug}` });
    assert.equal(metadata.description, articles.find((a) => a.slug === slug)!.description);
  }
  for (const article of articles.filter(a => a.reviewedBy && a.published)) {
    const html = renderToStaticMarkup(await LearnArticlePage({ params: Promise.resolve({ slug: article.slug }) }));
    const header = html.match(/<header[^>]*>[\s\S]*?<\/header>/)?.[0] ?? "";
    assert.match(header, /Tips reviewed by an IPhO medallist/);
    // Descriptions may independently credit the person who selected the resources.
    assert.doesNotMatch(header, /Reviewed by|No independent human review|Editorial review pending|IPhO 2026 bronze medallist/);
    assert.doesNotMatch(header, /href="\/coaching"/);
    assert.equal(header.split("Tips reviewed by an IPhO medallist").length - 1, 1);
    assert.match(html, /"reviewedBy":\{"@type":"Person","name":"Arrow Dunatos"\}/);
    assert.match(html, /sources-heading/);
  }
});


test("the changed marking guide records pending review without attributing the new worked example", async () => {
  const props = { params: Promise.resolve({ slug: "how-olympiad-solutions-are-marked" }) };
  const html = renderToStaticMarkup(await LearnArticlePage(props));
  assert.doesNotMatch(html, /Editorial review pending|No independent human review|Tips reviewed by an IPhO medallist|Reviewed by|reviewedBy|Arrow Dunatos|bronze medallist|Product documentation/);
  assert.match(html, /A worked example: Mind the Gap/);
  assert.match(html, /class="katex"/);
  assert.match(html, /sources-heading/);
  const article = articles.find(a => a.slug === "how-olympiad-solutions-are-marked")!;
  assert.equal(article.reviewedBy, null);
  for (const source of article.sources) assert.ok(html.includes(source.url));
  const metadata = await generateMetadata(props);
  assert.deepEqual(metadata.alternates, { canonical: "/learn/how-olympiad-solutions-are-marked" });
});
