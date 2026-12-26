import assert from "node:assert/strict";
import robotsParser from "robots-parser";
import { resolveRobots } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import nextConfig from "../next.config";
import { GET as llms } from "../app/llms.txt/route";
import { GET as llmsFull } from "../app/llms-full.txt/route";
import robots, { CRAWLERS } from "../app/robots";
import sitemap from "./seo/static-sitemap";
import { publishedArticles } from "./learn/articles";
import { allProblemPages, findProblemPage } from "./seo/problem-pages";
import { indexableRoutes } from "./seo/public-routes";

const entries = sitemap();
const urls = entries.map((e) => e.url);
const path = (url: string) => new URL(url).pathname;

describe("sitemap", () => {
  it("lists every indexable page once and nothing else", () => {
    assert.equal(urls.length, indexableRoutes.length);
    assert.equal(new Set(urls).size, urls.length);
    for (const route of indexableRoutes) assert.ok(urls.includes(`${new URL(urls[0]).origin}${route.path}`), route.path);
  });
  it("has every problem that can be indexed, every Learn page and every coaching page", () => {
    const paths = new Set(urls.map(path));
    for (const page of allProblemPages()) assert.equal(paths.has(page.path), page.indexable, page.id);
    assert.ok(paths.has("/learn"));
    for (const article of publishedArticles) assert.ok(paths.has(`/learn/${article.slug}`), article.slug);
    for (const p of ["/coaching", "/coaching/consultation", "/coaching/become-a-tutor", "/problems", "/problems/archive", "/"]) assert.ok(paths.has(p), p);
  });
  it("has no ?view= or ?topic= URL, no query string at all, and not the signed-in app", () => {
    for (const url of urls) {
      assert.equal(new URL(url).search, "", url);
      assert.notEqual(path(url), "/dashboard");
      assert.doesNotMatch(url, /[?]|view=|topic=/);
    }
  });
  it("takes lastmod from the data and leaves it out where there is none", () => {
    for (const entry of entries) {
      if (entry.lastModified === undefined) continue;
      assert.match(String(entry.lastModified), /^\d{4}-\d{2}-\d{2}$/, entry.url);
    }
    const byPath = new Map(entries.map((e) => [path(e.url), e.lastModified]));
    assert.equal(byPath.get("/dashboard/problems/arena-mind-the-gap"), findProblemPage("arena-mind-the-gap")!.lastmod);
    assert.ok(findProblemPage("arena-mind-the-gap")!.lastmod);
    assert.equal(byPath.get("/dashboard/problems/ipho-2025-t2"), "2026-10-31");
    assert.equal(byPath.has("/dashboard/problems/ipho-2017-t2"), false, "a page with no statement text stays out");
    assert.equal(byPath.get("/coaching"), undefined);
    for (const article of publishedArticles) assert.equal(byPath.get(`/learn/${article.slug}`), article.updated);
    const dated = entries.filter((e) => e.lastModified).length;
    assert.ok(dated >= 120, `${dated} dated entries`);
  });
});

describe("llms.txt and llms-full.txt", () => {
  const linksOf = (body: string) => [...body.matchAll(/\]\((https?:[^)]+)\)/g)].map((m) => path(m[1]));
  it("keeps llms.txt a short index of pages that are in the sitemap", async () => {
    const body = await (await llms()).text();
    const sitemapPaths = new Set(urls.map(path));
    for (const p of linksOf(body)) if (p !== "/terms") assert.ok(sitemapPaths.has(p), `llms.txt has ${p}, which is not in the sitemap`);
    // A plain URL, not a markdown link, because scripts/check-seo.mjs loads every linked page as HTML.
    assert.match(body, /Every problem page, one line each: https?:\/\/\S+\/llms-full\.txt/);
    assert.ok(Buffer.byteLength(body, "utf8") < 5120, "stays under 5 KB");
    assert.doesNotMatch(body, /[?]view=|[?]topic=/);
    assert.match(body, /free physics olympiad practice with IPhO, APhO and EuPhO problems and checked answers/);
  });
  it("lists every page in the sitemap in llms-full.txt, and nothing else", async () => {
    const body = await (await llmsFull()).text();
    const linked = new Set(linksOf(body));
    const sitemapPaths = new Set(urls.map(path));
    for (const p of sitemapPaths) if (p !== "/") assert.ok(linked.has(p), `llms-full.txt is missing ${p}`);
    for (const p of linked) assert.ok(sitemapPaths.has(p), `llms-full.txt has ${p}, which is not in the sitemap`);
    assert.doesNotMatch(body, /[?]view=|[?]topic=/);
  });
});

describe("crawl access", () => {
  it("names the search crawlers and user assistants, and no training crawler, in production", () => {
    const before = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = "production";
    try {
      const result = robots();
      const rules = (Array.isArray(result.rules) ? result.rules : [result.rules]) as { userAgent: string; allow?: string; disallow?: string[] }[];
      assert.deepEqual(CRAWLERS, ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot"]);
      for (const bot of CRAWLERS) {
        const rule = rules.find((r) => r.userAgent === bot);
        assert.ok(rule, bot);
        assert.equal(rule.allow, "/");
        assert.ok(!(rule.disallow ?? []).includes("/"), `${bot} must not be disallowed from /`);
        for (const blocked of rule.disallow ?? []) assert.ok(!/^\/(problems|learn|coaching|dashboard\/problems)/.test(blocked), `${bot}: ${blocked}`);
      }
      assert.ok(rules.some((r) => r.userAgent === "*"));
      assert.match(String(result.sitemap), /\/sitemap\.xml$/);
    } finally {
      if (before === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = before;
    }
  });
  it("has no middleware or bot check, and only the API sends noindex", async () => {
    for (const file of ["middleware.ts", "middleware.js", "src/middleware.ts", "proxy.ts"]) assert.equal(existsSync(new URL(`../${file}`, import.meta.url)), false, file);
    const rules = await nextConfig.headers!();
    for (const rule of rules) {
      const robotsHeader = rule.headers.find((h) => h.key.toLowerCase() === "x-robots-tag");
      if (robotsHeader) assert.equal(rule.source, "/api/:path*");
      assert.equal(rule.headers.some((h) => h.key.toLowerCase() === "content-security-policy"), false, "the CSP is report-only, so it blocks no crawler");
    }
  });
});

// Parse Next's actual robots.txt serialization rather than inspecting rule strings.
describe("robots URL matching", () => {
  for (const userAgent of ["Googlebot", "PhyscraticGenericCrawler"]) {
    it(`restricts authoring but permits authored readers for ${userAgent}`, () => {
      const before = process.env.VERCEL_ENV;
      process.env.VERCEL_ENV = "production";
      try {
        const parsed = robotsParser("https://physcratic.com/robots.txt", resolveRobots(robots()));
        for (const url of ["/dashboard/author", "/dashboard/author?", "/dashboard/author?draft=abc", "/dashboard/author/", "/dashboard/author/edit", "/dashboard/author/edit?draft=abc", "/dashboard/submissions", "/sign-in?returnTo=x", "/sign-up"]) {
          assert.equal(parsed.isAllowed(`https://physcratic.com${url}`, userAgent), false, url);
        }
        for (const url of ["/dashboard/authored/00000000-0000-4000-8000-000000000000", "/dashboard/authored/example?revision=1", "/dashboard/authored/", "/dashboard/author-other", "/dashboard/problems/incline", "/problems", "/learn", "/coaching"]) {
          assert.equal(parsed.isAllowed(`https://physcratic.com${url}`, userAgent), true, url);
        }
      } finally {
        if (before === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = before;
      }
    });
    it(`disallows all crawling outside production for ${userAgent}`, () => {
      const before = process.env.VERCEL_ENV;
      try {
        for (const environment of ["preview", "development", undefined]) {
          if (environment === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = environment;
          const parsed = robotsParser("https://physcratic.com/robots.txt", resolveRobots(robots()));
          for (const url of ["/", "/dashboard/author?draft=1", "/dashboard/authored/example", "/dashboard/problems/incline", "/problems"]) {
            assert.equal(parsed.isAllowed(`https://physcratic.com${url}`, userAgent), false, `${environment}: ${url}`);
          }
        }
      } finally {
        if (before === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = before;
      }
    });
  }
  it("does not contradict the block Cloudflare puts above it", () => {
    // The training crawlers in Cloudflare's managed block on the live robots.txt, read on 26 December 2026.
    const blocked = ["Amazonbot", "Applebot-Extended", "Bytespider", "CCBot", "ClaudeBot", "Diffbot", "Google-Extended", "GPTBot", "omgili", "anthropic-ai", "Claude-Web", "cohere-ai", "MistralAI-Training", "meta-externalagent", "GoogleOther", "Baiduspider", "PetalBot", "AwarioSmartBot", "AwarioRssBot", "Google-CloudVertexBot", "QualifiedBot", "Cotoyogi", "ICC-Crawler", "atlassian-bot", "FishBot", "BorderxBot", "NavuBot", "SemrushBot-SWA", "WARDBot", "magpie-crawler", "KimiBot", "CitibotSiteCrawler"];
    const managed = ["User-agent: *", "Content-Signal: search=yes,ai-train=no,use=reference", "Allow: /", "", ...blocked.flatMap((bot) => [`User-agent: ${bot}`, "Disallow: /", ""])].join("\n");
    const before = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = "production";
    try {
      const ours = resolveRobots(robots());
      const live = robotsParser("https://physcratic.com/robots.txt", `${managed}\n${ours}`);
      const named = [...ours.matchAll(/^User-Agent: (.+)$/gim)].map((match) => match[1].toLowerCase());
      for (const bot of blocked) {
        assert.ok(!named.includes(bot.toLowerCase()), `${bot} is named in both`);
        assert.equal(live.isAllowed("https://physcratic.com/problems", bot), false, bot);
      }
      for (const bot of [...CRAWLERS, "PhyscraticGenericCrawler"]) {
        assert.equal(live.isAllowed("https://physcratic.com/problems", bot), true, bot);
        assert.equal(live.isAllowed("https://physcratic.com/sign-in", bot), false, bot);
      }
    } finally {
      if (before === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = before;
    }
  });
  it("keeps authored readers noindex/nofollow and outside discovery", () => {
    const source = readFileSync(new URL("../app/dashboard/authored/[id]/page.tsx", import.meta.url), "utf8");
    assert.match(source, /robots:\s*\{ index: false, follow: false \}/);
    assert.ok(!indexableRoutes.some((route) => route.path.startsWith("/dashboard/authored/")));
  });
});
