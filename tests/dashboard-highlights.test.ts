import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SWRConfig } from "swr";
import { Contests } from "../components/physics/contests";
import { DashboardHighlights } from "../components/physics/dashboard-highlights";
import arena from "../lib/arena/index.json";

(globalThis as { React?: unknown }).React = React;

test("Random discovery renders a real Arena title, summary and enabled reader link before effects", () => {
  const html = renderToStaticMarkup(React.createElement(DashboardHighlights));
  const first = arena.problems[0];
  assert.ok(html.includes(first.title));
  assert.ok(html.includes(first.summary));
  assert.ok(html.includes(`href="/dashboard/problems/${first.id}"`));
  assert.doesNotMatch(html, /Choosing a problem/);
  assert.doesNotMatch(html, /<button[^>]+disabled[^>]*>Solve problem/);
  assert.match(html, /Random Arena problem/);
  assert.match(html, /Featured contest/);
  assert.match(html, /href="\/dashboard\?view=contests"/);
  assert.doesNotMatch(html, /Chosen at random/);
  assert.doesNotMatch(html, /Recommended problem/);
});

test("Contests retains the published card and staff management access while coming soon", () => {
  for (const canManage of [false, true]) {
    const html = renderToStaticMarkup(React.createElement(SWRConfig, {
      value: { provider: () => new Map(), fallback: { "/api/contests/access": { canManage } }, revalidateOnMount: false },
    }, React.createElement(Contests)));
    assert.match(html, /Published contests/);
    assert.match(html, /data-slot="empty-title"[^>]*>Coming soon/);
    assert.equal(html.includes('href="/dashboard/contests/manage"'), canManage);
  }
});
