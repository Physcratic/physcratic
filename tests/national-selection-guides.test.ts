// Load the server-only shim before the page and sitemap modules, as pnpm test:ui runs this file without --require.
import "./server-only-register.cjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { generateMetadata, generateStaticParams } from "../app/learn/[slug]/page";
import { articles, findArticle, learnPath } from "../lib/learn/articles";
import { practiceProblemIds } from "../lib/learn/practice-links";
import { llmsFull, llmsIndex } from "../lib/seo/llms";
import { findProblemPage } from "../lib/seo/problem-pages";
import { indexableRoutes } from "../lib/seo/public-routes";
import sitemap from "../lib/seo/static-sitemap";

const slugs = [
  "osn-physics-indonesia-ipho",
  "f-ma-usapho-us-ipho",
  "nsep-inpho-india-ipho",
  "bpho-uk-ipho",
  "posn-thailand-physics-olympiad-ipho",
  "asi-physics-australia-ipho",
  "bdpho-bangladesh-ipho",
  "cap-prize-exam-canada-ipho",
  "ofm-malaysia-ipho",
  "sjpo-spho-singapore-ipho",
];

test("national guides stay unpublished across public discovery and keep valid practice links", async () => {
  for (const slug of slugs) {
    const article = articles.find(candidate => candidate.slug === slug);
    assert.ok(article);
    assert.equal(article.published, false);
    assert.equal(article.reviewedBy, null);
    assert.equal(findArticle(slug), null);
    assert.ok(!generateStaticParams().some(param => param.slug === slug));
    assert.deepEqual(await generateMetadata({ params: Promise.resolve({ slug }) }), {});
    assert.ok(!indexableRoutes.some(route => route.path === learnPath(slug)));
    assert.ok(!sitemap().some(route => new URL(route.url).pathname === learnPath(slug)));
    for (const llms of [llmsIndex, llmsFull]) assert.ok(!llms("https://physcratic.com").includes(slug));
    assert.ok(practiceProblemIds[slug].length >= 2);
    for (const id of practiceProblemIds[slug]) assert.ok(findProblemPage(id)?.indexable, id);
    for (const block of article.body) {
      if (block.type === "guideLink") assert.ok(findArticle(block.slug), block.slug);
      if (block.type === "siteLink") assert.ok(indexableRoutes.some(route => route.path === block.href), block.href);
    }
  }
});

test("the existing renderer and discovery registry accept all ten guides after in-memory approval", () => {
  const child = spawnSync(process.execPath, ["--require", "./tests/server-only-register.cjs", "--import", "tsx", "-e", `
    const assert = require("node:assert/strict");
    globalThis.React = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const { osnPhysicsIndonesia } = require("./lib/learn/guides/osn-physics-indonesia-ipho.ts");
    const { usPhysicsSelection } = require("./lib/learn/guides/f-ma-usapho-us-ipho.ts");
    const { indiaPhysicsSelection } = require("./lib/learn/guides/nsep-inpho-india-ipho.ts");
    const { ukPhysicsSelection } = require("./lib/learn/guides/bpho-uk-ipho.ts");
    const { thailandPhysicsSelection } = require("./lib/learn/guides/posn-thailand-physics-olympiad-ipho.ts");
    const { australiaPhysicsSelection } = require("./lib/learn/guides/asi-physics-australia-ipho.ts");
    const { bangladeshPhysicsSelection } = require("./lib/learn/guides/bdpho-bangladesh-ipho.ts");
    const { canadaPhysicsSelection } = require("./lib/learn/guides/cap-prize-exam-canada-ipho.ts");
    const { malaysiaPhysicsSelection } = require("./lib/learn/guides/ofm-malaysia-ipho.ts");
    const { singaporePhysicsSelection } = require("./lib/learn/guides/sjpo-spho-singapore-ipho.ts");
    const drafts = [osnPhysicsIndonesia, usPhysicsSelection, indiaPhysicsSelection, ukPhysicsSelection, thailandPhysicsSelection, australiaPhysicsSelection, bangladeshPhysicsSelection, canadaPhysicsSelection, malaysiaPhysicsSelection, singaporePhysicsSelection];
    for (const draft of drafts) draft.published = true;
    const { default: Page, generateStaticParams, generateMetadata } = require("./app/learn/[slug]/page.tsx");
    const { indexableRoutes } = require("./lib/seo/public-routes.ts");
    const { llmsIndex, llmsFull } = require("./lib/seo/llms.ts");
    const sitemap = require("./lib/seo/static-sitemap.ts").default;
    (async () => {
      for (const draft of drafts) {
        const path = "/learn/" + draft.slug;
        const props = { params: Promise.resolve({ slug: draft.slug }) };
        const metadata = await generateMetadata(props);
        assert.equal(metadata.title, draft.title);
        assert.equal(metadata.description, draft.description);
        assert.equal(metadata.alternates.canonical, path);
        assert.ok(generateStaticParams().some(param => param.slug === draft.slug));
        assert.ok(indexableRoutes.some(route => route.path === path));
        assert.ok(sitemap().some(route => new URL(route.url).pathname === path));
        for (const llms of [llmsIndex, llmsFull]) assert.ok(llms("https://physcratic.com").includes(path));
        const html = renderToStaticMarkup(await Page(props));
        assert.match(html, /"@type":"Article"/);
        assert.match(html, /"@type":"BreadcrumbList"/);
        assert.match(html, /The numbers in square brackets in the text match this list/);
        assert.doesNotMatch(html, /Tips reviewed by an IPhO medallist/);
        for (const source of draft.sources) assert.ok(html.includes(source.url));
      }
    })().catch(error => { console.error(error); process.exitCode = 1; });
  `], { cwd: process.cwd(), encoding: "utf8", timeout: 30000 });
  assert.equal(child.status, 0, child.stderr || child.stdout || String(child.error));
});
