import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "../app/privacy/page";

Object.assign(globalThis, { React });

test("the privacy notice explains practice points and shows its later date only when they are on", () => {
  const saved = [process.env.PRACTICE_POINTS_ENABLED, process.env.PRACTICE_CHECKS_ENABLED];
  try {
    delete process.env.PRACTICE_POINTS_ENABLED;
    process.env.PRACTICE_CHECKS_ENABLED = "true";
    const off = renderToStaticMarkup(createElement(PrivacyPage));
    assert.doesNotMatch(off, /privacy-practice/);
    assert.match(off, /Effective <time dateTime="2026-11-21">November 21, 2026<\/time>/);
    process.env.PRACTICE_POINTS_ENABLED = "true";
    const on = renderToStaticMarkup(createElement(PrivacyPage));
    assert.match(on, /Effective <time dateTime="2026-12-28">December 28, 2026<\/time>/);
    const section = on.match(/<section aria-labelledby="privacy-practice"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    assert.ok(section);
    assert.match(section, /note when you open a hint or a worked solution/);
    assert.match(section, /only to work out your\s+points/);
    assert.match(section, /never shown to other students, problem authors or on staff pages/);
    assert.match(section, /your daily goal and\s+your time zone/);
    assert.match(section, /never change your contest rating/);
    assert.match(section, /deleted with it/);
  } finally {
    for (const [index, name] of ["PRACTICE_POINTS_ENABLED", "PRACTICE_CHECKS_ENABLED"].entries()) {
      if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index];
    }
  }
});
