import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getTermsAcceptance, TERMS_VERSION } from "./terms";

test("signup requires explicit acceptance of the current version", () => {
  for (const body of [undefined, null, {}, { termsVersion: TERMS_VERSION }, { termsAccepted: false, termsVersion: TERMS_VERSION }, { termsAccepted: "true", termsVersion: TERMS_VERSION }, { termsAccepted: true }, { termsAccepted: true, termsVersion: "older-version" }]) {
    assert.throws(() => getTermsAcceptance(body), /Accept the current Terms/);
  }
});

test("acceptance records use the server timestamp rather than client supplied audit fields", () => {
  const serverTime = new Date("2026-10-30T12:00:00Z");
  assert.deepEqual(getTermsAcceptance({ termsAccepted: true, termsVersion: TERMS_VERSION, termsAcceptedVersion: "forged", termsAcceptedAt: "2000-01-01T00:00:00Z" }, serverTime), { termsAcceptedVersion: TERMS_VERSION, termsAcceptedAt: serverTime });
});

test("the Terms page omits the version and legal label and ends with the effective date", () => {
  const page = readFileSync(new URL("../app/terms/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /Physcratic legal|TERMS_VERSION/);
  assert.equal(page.match(/Effective \{TERMS_EFFECTIVE_DATE\}/g)?.length, 1);
  assert.match(page, /<p>Effective \{TERMS_EFFECTIVE_DATE\}<\/p>\s*<\/footer>\s*<\/main>/);
});
