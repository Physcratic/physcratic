import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
Object.assign(globalThis, { React });
import { renderToStaticMarkup } from "react-dom/server";
import { ContestDraftForm } from "../components/contests/contest-draft-form";
import { PublishedContestCard } from "../components/physics/published-contest-card";
import { testContestDraft, type ContestSummary } from "../lib/contest-contracts";
import type { PublishedContest } from "../lib/dashboard-data";

const problems = [{ id: "incline", title: "Inclined Plane", topic: "Mechanics", points: 1 }, { id: "circuit", title: "Simple Circuit", topic: "Electromagnetism", points: 1 }];
const contest: ContestSummary = { ...testContestDraft, id: "synthetic-draft", startsAt: new Date().toISOString(), version: 4, published: false, problemIds: ["incline", "circuit"] };
const callbacks = { onSaved: async () => {}, onCancel: () => {}, onPublish: () => {} };

test("new unsaved contests cannot publish and saved drafts expose review without a submit action", () => {
  const fresh = renderToStaticMarkup(createElement(ContestDraftForm, { problems, ...callbacks }));
  assert.ok(!fresh.includes("Review and publish"));
  const saved = renderToStaticMarkup(createElement(ContestDraftForm, { contest, problems, ...callbacks }));
  assert.match(saved, /aria-label="Edit contest draft"/);
  assert.match(saved, /type="button"[^>]*>.*?Review and publish/);
  assert.match(saved, /aria-label="Contest problem order"/);
  assert.ok(saved.match(/<button[^>]+aria-label="Move Inclined Plane up"[^>]*>/)?.[0].includes("disabled"));
  assert.ok(saved.match(/<button[^>]+aria-label="Move Simple Circuit down"[^>]*>/)?.[0].includes("disabled"));
});

test("compact contest cards lead with join, continue or review for the participant's state", () => {
  const base: PublishedContest = { id: "synthetic-round", name: "Synthetic round", description: "Local test", startsAt: new Date(Date.now() - 60000).toISOString(), durationMinutes: 1440, rated: false, registrationOpen: true, problemIds: ["incline"], creators: [], participants: 0, registered: false, interactive: true };
  const render = (change: Partial<PublishedContest>) => renderToStaticMarkup(createElement(PublishedContestCard, { contest: { ...base, ...change }, compact: true }));
  assert.match(render({}), /Join contest/);
  assert.match(render({ registered: true }), /Continue contest/);
  assert.match(render({ registered: true, startsAt: new Date(Date.now() - 7200000).toISOString(), durationMinutes: 60 }), /Review your result/);
  assert.match(render({}), /<h3/);
});
