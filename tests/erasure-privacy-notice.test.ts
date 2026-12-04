import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "../app/privacy/page";
import TermsPage from "../app/terms/page";
import { TERMS_EFFECTIVE_DATE, TERMS_VERSION } from "../lib/terms";

Object.assign(globalThis, { React });

test("privacy notice explains staged deletion and offers a public support route", () => {
  const html = renderToStaticMarkup(createElement(PrivacyPage));
  assert.match(html, /If Delete account is available in Settings/);
  assert.match(html, /within 30 days of receiving your request/);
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

test("Terms and Privacy give the same deadline and support contact", () => {
  const terms = renderToStaticMarkup(createElement(TermsPage));
  const privacy = renderToStaticMarkup(createElement(PrivacyPage));
  for (const page of [terms, privacy]) {
    assert.match(page, /within 30 days of receiving/);
    assert.match(page, /href="mailto:physcratic@gmail\.com"/);
    assert.doesNotMatch(page, /Starter terms|operated by its founder|Arrow Kristian/);
    assert.ok(page.includes(TERMS_EFFECTIVE_DATE));
  }
  assert.ok(terms.includes(TERMS_VERSION));
  assert.match(privacy, /favourites, comments, uploaded images and PDFs, and solution evidence/);
  assert.match(privacy, /Choose Deactivate public profile in Settings/);
});
