import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { publicRoutes } from "./seo/public-routes";
import { dashboardRedirect } from "./dashboard-route";

describe("dashboardRedirect", () => {
  it("sends every old view to its page", () => {
    for (const [view, path] of [["problems", "/problems"], ["contests", "/contests"], ["rankings", "/rankings"], ["guide", "/learn/how-to-use-physcratic"]]) assert.equal(dashboardRedirect({ view }), path);
  });
  it("keeps every other parameter", () => {
    assert.equal(dashboardRedirect({ view: "problems" }), "/problems");
    assert.equal(dashboardRedirect({ view: "problems", collection: "pilot", exercise: "ipho-2025-t1", page: "2" }), "/problems?collection=pilot&exercise=ipho-2025-t1&page=2");
    assert.equal(dashboardRedirect({ topic: "Modern physics", view: "problems", q: "a&b=c", search: "1" }), "/problems?topic=Modern+physics&q=a%26b%3Dc&search=1");
    assert.equal(dashboardRedirect({ view: "problems", tag: ["Waves", "Optics"], q: undefined }), "/problems?tag=Waves&tag=Optics");
  });
  it("sends everything else Home", () => {
    for (const params of [{}, { view: "overview" }, { view: "nope" }, { view: "constructor" }, { view: ["problems"] }]) assert.equal(dashboardRedirect(params), "/");
    assert.equal(dashboardRedirect({ utm_source: "x" }), "/?utm_source=x");
  });
  it("cannot be sent to another site", () => {
    assert.equal(dashboardRedirect({ view: "problems", "//evil.example": "x", next: "https://evil.example" }), "/problems?%2F%2Fevil.example=x&next=https%3A%2F%2Fevil.example");
  });
});

it("Contests and Rankings stay out of the sitemap and llms.txt", () => {
  // tests/public-library.browser.mjs checks their canonical and noindex.
  for (const path of ["/contests", "/rankings"]) assert.ok(!publicRoutes.some((route) => route.path === path), path);
});
