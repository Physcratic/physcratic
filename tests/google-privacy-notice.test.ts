import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "../app/privacy/page";

Object.assign(globalThis, { React });

test("privacy notice explains Google identity, token handling and recovery by registered email", () => {
  const html = renderToStaticMarkup(createElement(PrivacyPage));
  assert.match(html, /If you set a password, we store its hash/);
  const section = html.match(/<section aria-labelledby="privacy-google"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(section);
  assert.match(section, /Google identity, email address and basic profile/);
  assert.match(section, /a stable account identifier called the Google subject/);
  assert.match(section, /New Google signups require a personal Gmail account/);
  assert.match(section, /We discard any name or picture Google provides/);
  assert.match(section, /revoke the access Google granted before signing you in/);
  assert.match(section, /We discard Google tokens after the sign-in attempt/);
  assert.match(section, /We send password setup and recovery links to your registered Physcratic email/);
  assert.match(section, /use the feedback form below for help with recovery/);
});
