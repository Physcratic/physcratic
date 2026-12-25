import assert from "node:assert/strict";
import test from "node:test";
import { snowAllowed } from "./christmas-snow";

test("snow may fall on the home page, the lobby, Learn, the guides and What's new", () => {
  for (const path of ["/", "/dashboard", "/dashboard/", "/learn", "/learn/how-to-use-physcratic", "/guides", "/guides/mathematical-prerequisites", "/changelog"]) assert.equal(snowAllowed(path, null), true, path);
});

test("no snow on the lobby's other views, which hold the problem list and the guided reader", () => {
  for (const view of ["problems", "rankings", "guide", "contests"]) assert.equal(snowAllowed("/dashboard", view), false, view);
});

test("no snow while solving or editing: problem pages, the archive reader, Studio, authored problems, submissions and settings", () => {
  for (const path of ["/dashboard/problems/arena-mind-the-gap", "/dashboard/problems/ipho-2025-t2", "/problems", "/problems/archive", "/problems/topics/mechanics", "/dashboard/author", "/dashboard/author/abc",
    "/dashboard/authored/123", "/dashboard/submissions", "/settings", "/sign-in", "/coaching", "/learnings", "/guidesx", "/admin/moderation", "/u/someone"]) assert.equal(snowAllowed(path, null), false, path);
});

test("an unknown path shows no snow", () => {
  for (const path of [null, undefined, ""]) assert.equal(snowAllowed(path, null), false);
});
