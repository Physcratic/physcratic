import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SITE } from "./site";
import { publicRoutes } from "./seo/public-routes";
import { dashboardMetadata, dashboardViewRedirect, parseDashboardTopic } from "./dashboard-route";

describe("parseDashboardTopic", () => {
  it("aliases Electricity and drops unknown topics", () => {
    assert.equal(parseDashboardTopic({ topic: "Electricity" }), "Electromagnetism");
    assert.equal(parseDashboardTopic({ topic: "Nope" }), undefined);
    assert.equal(parseDashboardTopic({ topic: ["Waves"] }), undefined);
    assert.equal(parseDashboardTopic({}), undefined);
  });
});

describe("metadata", () => {
  it("the Lobby keeps its title and address and is not indexed", () => {
    assert.deepEqual(dashboardMetadata.title, { absolute: SITE.defaultTitle });
    assert.equal(dashboardMetadata.alternates?.canonical, "/dashboard");
    assert.deepEqual(dashboardMetadata.robots, { index: false, follow: true });
  });
  it("Contests and Rankings stay out of the sitemap and llms.txt", () => {
    // tests/public-library.browser.mjs checks their canonical and noindex.
    for (const path of ["/contests", "/rankings"]) assert.ok(!publicRoutes.some((route) => route.path === path), path);
  });
});

describe("dashboardViewRedirect", () => {
  it("sends every old view to its page", () => {
    for (const [view, path] of [["problems", "/problems"], ["contests", "/contests"], ["rankings", "/rankings"], ["guide", "/learn/how-to-use-physcratic"]]) assert.equal(dashboardViewRedirect({ view }), path);
  });
  it("keeps every other parameter", () => {
    assert.equal(dashboardViewRedirect({ view: "problems" }), "/problems");
    assert.equal(dashboardViewRedirect({ view: "problems", collection: "pilot", exercise: "ipho-2025-t1", page: "2" }), "/problems?collection=pilot&exercise=ipho-2025-t1&page=2");
    assert.equal(dashboardViewRedirect({ topic: "Modern physics", view: "problems", q: "a&b=c", search: "1" }), "/problems?topic=Modern+physics&q=a%26b%3Dc&search=1");
    assert.equal(dashboardViewRedirect({ view: "problems", tag: ["Waves", "Optics"], q: undefined }), "/problems?tag=Waves&tag=Optics");
  });
  it("leaves the Lobby alone", () => {
    for (const params of [{}, { view: "overview" }, { view: "nope" }, { view: "constructor" }, { view: ["problems"] }, { topic: "Waves" }]) assert.equal(dashboardViewRedirect(params), undefined);
  });
  it("cannot be sent to another site", () => {
    assert.equal(dashboardViewRedirect({ view: "problems", "//evil.example": "x", next: "https://evil.example" }), "/problems?%2F%2Fevil.example=x&next=https%3A%2F%2Fevil.example");
  });
});
