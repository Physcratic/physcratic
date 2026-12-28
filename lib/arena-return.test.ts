import assert from "node:assert/strict";
import { test } from "node:test";
import { arenaReturnScroll, isArenaProblemHref, parseArenaReturn, safeArenaReturnHref } from "./arena-return";
import { problemBackHref } from "./problem-back";

test("only the library list URLs on this site are kept as the way back", () => {
  assert.equal(safeArenaReturnHref("/problems?page=3&q=clock"), "/problems?page=3&q=clock");
  assert.equal(safeArenaReturnHref("/problems"), "/problems");
  assert.equal(safeArenaReturnHref("/dashboard?view=problems&page=2"), "/dashboard?view=problems&page=2");
  assert.equal(safeArenaReturnHref("/problems?page=2#results"), "/problems?page=2");
  for (const bad of ["//evil.example/problems", "https://evil.example/problems", "/dashboard", "/dashboard?view=overview", "/problems/archive", "/settings", "javascript:alert(1)", "/\\evil.example", "x".repeat(1001), 3, null, undefined]) {
    assert.equal(safeArenaReturnHref(bad), undefined, String(bad));
  }
});

test("only problem page links from the list record the way back", () => {
  assert.equal(isArenaProblemHref("/dashboard/problems/arena-1"), true);
  assert.equal(isArenaProblemHref("/dashboard/authored/0b9f1f8e-6a51-4a63-9b0c-3c2a1f6d0a11"), true);
  for (const href of ["/u/someone", "/dashboard", "/dashboard/problems/", null, undefined, "https://evil.example/dashboard/problems/x"]) {
    assert.equal(isArenaProblemHref(href), false, String(href));
  }
});

test("the back link returns to the list page it came from, and an archive problem keeps its year hub", () => {
  assert.equal(problemBackHref({ signedIn: false, returnHref: "/problems?page=3" }), "/problems?page=3");
  assert.equal(problemBackHref({ signedIn: true, returnHref: "/dashboard?view=problems&page=3" }), "/dashboard?view=problems&page=3");
  assert.equal(problemBackHref({ signedIn: false }), "/problems");
  assert.equal(problemBackHref({ signedIn: true }), "/dashboard?view=problems");
  assert.equal(problemBackHref({ signedIn: false, archiveHref: "/problems/archive/ipho/2025", returnHref: "/problems?page=3" }), "/problems/archive/ipho/2025");
});

test("a saved position is read back only when it is well formed", () => {
  assert.deepEqual(parseArenaReturn(JSON.stringify({ href: "/problems?page=2", y: 900, card: "arena:abc-1", top: 240 })), { href: "/problems?page=2", y: 900, card: "arena:abc-1", top: 240 });
  assert.deepEqual(parseArenaReturn(JSON.stringify({ href: "/problems?page=2", y: 900, card: "<script>", top: 240 })), { href: "/problems?page=2", y: 900 });
  for (const raw of [null, "", "not json", "[]", JSON.stringify({ href: "https://evil.example/problems", y: 1 }), JSON.stringify({ href: "/problems", y: -1 }), JSON.stringify({ href: "/problems", y: "9" })]) {
    assert.equal(parseArenaReturn(raw), undefined, String(raw));
  }
});

test("the opened card goes back to the same place in the window", () => {
  const saved = { href: "/problems?page=2", y: 5000, card: "arena:x", top: 300 };
  // The card is now 450px from the top at scroll 4900, so scrolling 150px further puts it back at 300.
  assert.equal(arenaReturnScroll(saved, 450, 4900), 5050);
  assert.equal(arenaReturnScroll(saved, undefined, 0), 5000);
  assert.equal(arenaReturnScroll({ href: "/problems", y: 700 }, 120, 0), 700);
  assert.equal(arenaReturnScroll(saved, -100, 0), 0);
});
