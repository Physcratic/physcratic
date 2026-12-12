import assert from "node:assert/strict";
import test from "node:test";
import { authEmailOutbox, authEmailReady } from "./auth-email-transport";
import { verificationRecipient } from "./protected-account-email";
import { sendChangeEmailApproval, sendChangeEmailVerify, sendPasswordResetEmail, sendVerificationEmail } from "./verification-email";

const origin = "https://google-sign-in-preview.physcratic.com";
const allowed = "tester@example.invalid";
const changed = "second@example.invalid";
const excluded = "excluded@example.invalid";
const verifyLink = `${origin}/api/auth/verify-email?token=synthetic`;
const resetLink = `${origin}/api/auth/reset-password/synthetic`;
const callback = (link: string, destination: string) => `${link}&callbackURL=${encodeURIComponent(destination)}`;
const signupLink = callback(verifyLink, "/sign-in?verified=1&returnTo=%2Fdashboard");
const preview = {
  VERCEL: "1", VERCEL_ENV: "preview", VERCEL_PROJECT_ID: "prj_NzGzSjyXitA8QpTr29WRsLHf60PY",
  VERCEL_GIT_COMMIT_REF: "codex/google-sign-in", BETTER_AUTH_URL: origin,
  GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST: ` ${allowed.toUpperCase()}\n${changed} `,
  RESEND_API_KEY: "re_synthetic_mail_test", RESEND_EMAIL_DOMAIN: "mail.example.invalid",
};
const unavailable = /Protected Google acceptance email is unavailable/;

test("the Google Preview requires a valid allowlist, origin and exact Vercel identity", () => {
  assert.equal(authEmailReady(preview), true);
  assert.equal(verificationRecipient(` ${allowed.toUpperCase()} `, signupLink, preview), allowed);
  assert.equal(verificationRecipient(changed, signupLink, preview), changed);
  assert.throws(() => verificationRecipient(excluded, signupLink, preview), unavailable);

  const invalidOverrides = [
    { VERCEL: undefined }, { VERCEL: "0" }, { VERCEL_ENV: undefined }, { VERCEL_ENV: "production" },
    { VERCEL_PROJECT_ID: undefined }, { VERCEL_PROJECT_ID: "prj_unrelated" },
    { VERCEL_GIT_COMMIT_REF: undefined }, { VERCEL_GIT_COMMIT_REF: "main" },
    { BETTER_AUTH_URL: undefined }, { BETTER_AUTH_URL: `${origin}/` },
    { BETTER_AUTH_TRUSTED_ORIGINS: `${origin},https://other.example.invalid` },
    ...[undefined, "", "*", `${allowed},invalid`, `${allowed},`, "x".repeat(4097), Array(51).fill(allowed).join(",")]
      .map(value => ({ GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST: value })),
    { GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST: undefined, BETTER_AUTH_URL: undefined },
    { GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST: undefined, VERCEL_GIT_COMMIT_REF: undefined },
  ];
  for (const override of invalidOverrides) {
    const env = { ...preview, ...override };
    assert.equal(authEmailReady(env), false);
    assert.throws(() => verificationRecipient(allowed, signupLink, env), unavailable);
  }
});

test("Google Preview mail only links to account endpoints and their same-origin callbacks", () => {
  const reset = `${resetLink}?callbackURL=%2Freset-password`;
  for (const link of [signupLink, reset, callback(verifyLink, "/"), callback(verifyLink, `${origin}/email-change?step=done`)]) {
    assert.equal(verificationRecipient(allowed, link, preview), allowed);
  }
  for (const link of [
    "invalid-link", signupLink.replace(origin, "https://outside.example.invalid"), signupLink.replace("https://", "http://"),
    signupLink.replace("https://", "https://user:password@"), signupLink.replace("/verify-email", "/get-session"),
    verifyLink, `${verifyLink}&callbackURL=`, `${signupLink}&callbackURL=%2F`, `${signupLink}#fragment`,
    callback(verifyLink, "https://outside.example.invalid/sign-in"), callback(verifyLink, "//outside.example.invalid/sign-in"),
    callback(verifyLink, origin.replace("https://", "https://user:password@") + "/sign-in"),
    callback(verifyLink, `/\t/sign-in`), callback(verifyLink, `/\\sign-in`), callback(verifyLink, "javascript:alert(1)"),
    callback(verifyLink, "/api/auth/callback/google"), callback(verifyLink, "/sign-in#fragment"),
    `${resetLink}?callbackURL=%2Fsign-in`,
  ]) assert.throws(() => verificationRecipient(allowed, link, preview), unavailable, link);
});

test("all five account email paths guard delivery and ordinary Production still sends", async t => {
  const environment = { ...preview, NODE_ENV: "production", AUTH_EMAIL_TRANSPORT: undefined,
    AUTHORING_STAGING_BLOB_ENABLED: undefined, BETTER_AUTH_TRUSTED_ORIGINS: undefined, GOOGLE_SIGN_IN_ENABLED: undefined };
  const set = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };
  const saved = Object.keys(environment).map(key => [key, process.env[key]] as const);
  t.after(() => { for (const [key, value] of saved) set(key, value); });
  for (const [key, value] of Object.entries(environment)) set(key, value);

  const messages: Array<{ to: string[]; subject: string }> = [];
  t.mock.method(globalThis, "fetch", async (_url: RequestInfo | URL, init?: RequestInit) => {
    messages.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "synthetic-mail-only" });
  });

  const reset = `${resetLink}?callbackURL=%2Freset-password`;
  const token = "synthetic";
  const cases = [
    { to: allowed, subject: "Verify your Physcratic email address", send: (email: string, url = signupLink) => sendVerificationEmail({ email, url, token }) },
    { to: allowed, subject: "Set your Physcratic password", send: (email: string, url = reset) => sendPasswordResetEmail({ email, url, token, setPassword: true }) },
    { to: allowed, subject: "Reset your Physcratic password", send: (email: string, url = reset) => sendPasswordResetEmail({ email, url, token, setPassword: false }) },
    { to: allowed, subject: "Approve your new Physcratic email", send: (email: string, url = callback(verifyLink, "/email-change?step=approved")) => sendChangeEmailApproval({ email, url, token, newEmail: changed }) },
    { to: changed, subject: "Confirm your new Physcratic email", send: (newEmail: string, url = callback(verifyLink, "/email-change?step=done")) => sendChangeEmailVerify({ newEmail, url, token }) },
  ];
  for (const mail of cases) await assert.rejects(mail.send(excluded), unavailable);
  set("GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST", undefined);
  for (const mail of cases) await assert.rejects(mail.send(mail.to), unavailable);
  set("GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST", preview.GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST);
  for (const mail of cases) await assert.rejects(mail.send(mail.to, callback(verifyLink, "https://outside.example.invalid")), unavailable);
  for (const key of ["VERCEL_PROJECT_ID", "VERCEL_GIT_COMMIT_REF"] as const) {
    set(key, "misbound");
    await assert.rejects(cases[0].send(allowed), unavailable);
    set(key, preview[key]);
  }
  const outboxSize = authEmailOutbox().length;
  for (const transport of ["memory", "unexpected-transport"]) {
    set("AUTH_EMAIL_TRANSPORT", transport);
    assert.equal(authEmailReady(), false);
    await assert.rejects(cases[0].send(allowed), /transport is misconfigured/);
  }
  set("AUTH_EMAIL_TRANSPORT", undefined);
  assert.equal(authEmailOutbox().length, outboxSize);
  assert.equal(messages.length, 0);

  for (const mail of cases) await mail.send(mail.to);
  assert.deepEqual(messages.map(({ to, subject }) => ({ to, subject })), cases.map(({ to, subject }) => ({ to: [to], subject })));

  set("VERCEL_ENV", "production");
  set("VERCEL_PROJECT_ID", "prj_production");
  set("VERCEL_GIT_COMMIT_REF", "main");
  set("BETTER_AUTH_URL", "https://physcratic.com");
  await assert.rejects(cases[0].send(allowed), unavailable, "a copied acceptance setting fails closed");
  set("GOOGLE_ACCEPTANCE_EMAIL_ALLOWLIST", undefined);
  assert.equal(authEmailReady(), true);
  await cases[0].send(excluded, "https://physcratic.com/api/auth/verify-email?token=synthetic");
  assert.deepEqual(messages.at(-1)?.to, [excluded]);

  set("VERCEL_ENV", "preview");
  set("VERCEL_GIT_COMMIT_REF", "codex/unrelated");
  assert.equal(authEmailReady(), true);
  await cases[0].send(excluded, "https://other-preview.example.invalid/api/auth/verify-email?token=synthetic");
  assert.equal(messages.length, 7);
});
