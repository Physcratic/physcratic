import assert from "node:assert/strict";
import { test } from "node:test";
import { signedInOnAuthPage } from "./auth-page-session";

const never = async () => { throw new Error("lookup must not run"); };

test("no cookie, an empty session cookie or other cookies skip the lookup", async () => {
  assert.equal(await signedInOnAuthPage(null, never), false);
  assert.equal(await signedInOnAuthPage(undefined, never), false);
  assert.equal(await signedInOnAuthPage("", never), false);
  assert.equal(await signedInOnAuthPage("better-auth.session_token=", never), false);
  assert.equal(await signedInOnAuthPage("theme=dark; physcratic.visited=1", never), false);
  assert.equal(await signedInOnAuthPage("better-auth.session_data=x", never), false);
});

test("a session cookie runs the lookup and follows its answer", async () => {
  let calls = 0;
  const signedIn = async () => { calls++; return { user: { id: "u" } }; };
  assert.equal(await signedInOnAuthPage("better-auth.session_token=abc", signedIn), true);
  assert.equal(await signedInOnAuthPage("theme=dark; __Secure-better-auth.session_token=abc", signedIn), true);
  assert.equal(calls, 2);
  assert.equal(await signedInOnAuthPage("better-auth.session_token=stale", async () => null), false);
  assert.equal(await signedInOnAuthPage("better-auth.session_token=stale", async () => ({})), false);
});

test("with a cookie a failing lookup still fails, as before", async () => {
  await assert.rejects(signedInOnAuthPage("better-auth.session_token=abc", async () => { throw new Error("db down"); }), /db down/);
});
