import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "../app/privacy/page";

Object.assign(globalThis, { React });

test("privacy notice explains staged deletion and offers a public support route", () => {
  const html = renderToStaticMarkup(createElement(PrivacyPage));
  assert.match(html, /Effective <time dateTime="2026-12-28">December 28, 2026<\/time>/);
  assert.match(html, /To delete your account, email.*href="mailto:physcratic@gmail\.com\?subject=Delete%20my%20account"[^>]*>physcratic@gmail\.com<\/a>/);
  assert.match(html, /delete your account and all your saved\s+answers within 30 days of your email/);
  assert.match(html, /If you see Delete account in Settings/);
  assert.match(html, /track private file cleanup against the same deadline/);
  assert.match(html, /we will tell you what remains and continue working on it/);
  assert.match(html, /original browser tab open to look up the receipt for up to 30 days/);
  assert.match(html, /up to 90 days, subject to a justified hold/);
  assert.match(html, /restricted access logs for 90 days/);
  assert.match(html, /Tally documents a 90-day Trash period/);
  assert.match(html, /backup or recovery copies/);
  assert.match(html, /can.t sign in or check your receipt/);
  assert.match(html, /href="https:\/\/tally\.so\/r\/rD5oVX"/);
  assert.doesNotMatch(html, /Self-service account deletion is currently unavailable/);
});
