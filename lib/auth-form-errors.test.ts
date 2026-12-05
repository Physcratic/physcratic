import assert from "node:assert/strict";
import test from "node:test";
import {
  SIGN_IN_MESSAGES, SIGN_UP_MESSAGES, VERIFICATION_MESSAGES, signInCause, signUpCause, verificationCause,
} from "./auth-form-errors";

const COPY = /[–—;·•]/;

test("sign in: a wrong password gives the credentials message", () => {
  assert.equal(signInCause({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }), "credentials");
  assert.match(SIGN_IN_MESSAGES.credentials.text, /did not match/);
  assert.equal(SIGN_IN_MESSAGES.credentials.fix, "reset");
});

test("sign in: an unverified email opens the verification notice", () => {
  assert.equal(signInCause({ code: "EMAIL_NOT_VERIFIED", status: 403 }), "unverified");
});

test("sign in: a rate limit says to wait, not that the password was wrong", () => {
  assert.equal(signInCause({ status: 429 }), "rate-limited");
  assert.match(SIGN_IN_MESSAGES["rate-limited"].text, /Wait a minute/);
  assert.doesNotMatch(SIGN_IN_MESSAGES["rate-limited"].text, /did not match/);
});

test("sign in: a server error says it is on our side", () => {
  for (const status of [500, 502, 503]) assert.equal(signInCause({ status }), "server");
  assert.match(SIGN_IN_MESSAGES.server.text, /on our side/);
});

test("sign in: a request that never reached the server is a connection problem", () => {
  assert.equal(signInCause(null, true), "offline");
  assert.equal(signInCause(undefined), "offline");
  assert.match(SIGN_IN_MESSAGES.offline.text, /internet connection/);
  assert.doesNotMatch(SIGN_IN_MESSAGES.offline.text, /our side/);
});

test("sign in never says whether an email has an account", () => {
  // Better Auth answers an unknown email and a wrong password with the same code. Any other 4xx also lands here.
  for (const error of [{ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, { code: "USER_NOT_FOUND", status: 404 }, { code: "INVALID_EMAIL", status: 400 }, { status: 400 }])
    assert.equal(signInCause(error), "credentials");
});

test("sign up: each cause has its own message", () => {
  const cases = [
    [signUpCause({ status: 429 }), "rate-limited"],
    [signUpCause({ code: "MISSING_RESPONSE", status: 400 }), "captcha-blocked"],
    [signUpCause({ code: "VERIFICATION_FAILED", status: 403 }), "captcha-blocked"],
    [signUpCause(null, { captchaFailed: true, online: true }), "captcha-unavailable"],
    [signUpCause(null, { captchaFailed: true, online: false }), "offline"],
    [signUpCause({ code: "CAPTCHA_UNAVAILABLE", status: 500 }), "server"],
    [signUpCause({ status: 503 }), "server"],
    [signUpCause(null, { thrown: true }), "offline"],
    [signUpCause({ code: "TERMS_ACCEPTANCE_REQUIRED", status: 400 }), "terms-changed"],
    [signUpCause({ code: "PROFILE_SIGNUP_REQUIRED", status: 400 }, { publicProfileSignup: true }), "profile-notice"],
    [signUpCause({ code: "FAILED_TO_CREATE_USER", status: 422 }, { publicProfileSignup: true }), "username-taken"],
    [signUpCause({ code: "FAILED_TO_CREATE_USER", status: 422 }), "details"],
    [signUpCause({ code: "INVALID_EMAIL", status: 400 }), "details"],
  ] as const;
  for (const [actual, expected] of cases) assert.equal(actual, expected);
  assert.match(SIGN_UP_MESSAGES["rate-limited"].text, /Wait a minute/);
  assert.match(SIGN_UP_MESSAGES["captcha-blocked"].text, /spam check could not confirm/);
  assert.match(SIGN_UP_MESSAGES["captcha-unavailable"].text, /did not load/);
  assert.match(SIGN_UP_MESSAGES.server.text, /on our side/);
  assert.match(SIGN_UP_MESSAGES.offline.text, /internet connection/);
});

test("every cause shows different words", () => {
  const signIn = Object.values(SIGN_IN_MESSAGES).map(m => m.text);
  const signUp = Object.values(SIGN_UP_MESSAGES).map(m => m.text);
  assert.equal(new Set(signIn).size, signIn.length);
  // Offline reads the same on both forms. Everything else differs.
  assert.equal(new Set(signUp).size, signUp.length);
  assert.equal(new Set(Object.values(VERIFICATION_MESSAGES)).size, Object.keys(VERIFICATION_MESSAGES).length);
});

test("verification email: a network failure is not blamed on the email service", () => {
  assert.equal(verificationCause(null, true), "offline");
  assert.equal(verificationCause({ status: 429 }), "rate-limited");
  assert.equal(verificationCause({ status: 500 }), "server");
  assert.equal(verificationCause({ code: "INVALID_EMAIL", status: 400 }), "other");
  assert.match(VERIFICATION_MESSAGES.offline, /internet connection/);
  assert.doesNotMatch(VERIFICATION_MESSAGES.offline, /email service|our side/);
  // Neutral for any other refusal, so nothing hints at whether the address has an account.
  assert.equal(VERIFICATION_MESSAGES.other, "We could not send the email. Try again in a moment.");
  assert.doesNotMatch(VERIFICATION_MESSAGES.other, /address|account/);
});

test("every auth form message follows the copy rules", () => {
  const all = [...Object.values(SIGN_IN_MESSAGES).map(m => m.text), ...Object.values(SIGN_UP_MESSAGES).map(m => m.text), ...Object.values(VERIFICATION_MESSAGES)];
  for (const text of all) {
    assert.doesNotMatch(text, COPY, text);
    assert.match(text, /^[A-Z]/, `sentence case: ${text}`);
    assert.match(text, /\.$/, `ends as a sentence: ${text}`);
  }
});
