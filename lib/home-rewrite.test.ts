import assert from "node:assert/strict";
import { test } from "node:test";
import { MEMBER_HOME_PATH, SESSION_COOKIE_NAMES, SESSION_COOKIE_VALUE, homeRewrites, memberHomeRedirect } from "./home-rewrite";
import { hasSessionCookie } from "./seo/home-audience";

test("every session cookie the home page recognises sends / to the member home", () => {
  const rules = homeRewrites();
  assert.equal(rules.length, SESSION_COOKIE_NAMES.length);
  for (const [index, rule] of rules.entries()) {
    assert.deepEqual(rule, { source: "/", has: [{ type: "cookie", key: SESSION_COOKIE_NAMES[index], value: SESSION_COOKIE_VALUE }], destination: MEMBER_HOME_PATH });
    assert.equal(hasSessionCookie(`theme=dark; ${SESSION_COOKIE_NAMES[index]}=token`), true);
  }
});

test("a direct visit to the member home is a temporary redirect to /", () => {
  assert.deepEqual(memberHomeRedirect(), { source: "/member-home", destination: "/", permanent: false });
});

test("the rewrite never hands the session token to the page", () => {
  // A has item without a value, or a value with named groups, becomes a search param of the destination.
  for (const rule of homeRewrites()) for (const item of rule.has) {
    assert.equal(typeof item.value, "string");
    assert.doesNotMatch(item.value, /\(\?</);
    assert.ok(new RegExp(`^${item.value}$`).test("token"));
    assert.ok(!new RegExp(`^${item.value}$`).test(""));
  }
});
