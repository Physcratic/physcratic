import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SWRConfig } from "swr";
import { Contests } from "../components/physics/contests";
import { ContestDiscovery } from "../components/physics/local-contests";
import type { PublishedContest } from "../lib/dashboard-data";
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

test("Contests retains the published card without a management link", () => {
  for (const canManage of [false, true]) {
    const html = renderToStaticMarkup(React.createElement(SWRConfig, {
      value: { provider: () => new Map(), fallback: { "/api/contests/access": { canManage } }, revalidateOnMount: false },
    }, React.createElement(Contests)));
    assert.match(html, /Published contests/);
    assert.match(html, /data-slot="empty-title"[^>]*>Coming soon/);
    assert.doesNotMatch(html, /href="\/dashboard\/contests\/manage"/);
  }
});

test("Contest discovery leads with available rounds and keeps past rounds in an aside", () => {
  const now = Date.now();
  const round = (id: string, name: string, hours: number): PublishedContest => ({
    id, name, startsAt: new Date(now + hours * 3_600_000).toISOString(), durationMinutes: 60,
    description: "", rated: false, registrationOpen: hours > 0, interactive: true,
    problemIds: [], creators: [], participants: 0, registered: hours < -1,
  });
  const html = renderToStaticMarkup(React.createElement(ContestDiscovery, {
    contests: [round("past", "Past round", -2), round("future", "Next round", 2), round("live", "Running round", -0.5)],
    now,
  }));
  assert.match(html, /Community updates/);
  assert.match(html, /Registration is open for 1 upcoming contest/);
  assert.ok(html.indexOf("Running round") < html.indexOf("Next round"));
  assert.match(html, /<aside[^>]*>[\s\S]*Past contests[\s\S]*href="\/dashboard\/contests\/past"[\s\S]*review your result/);
});
