import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { betterAuth } from "better-auth";

const url = process.env.AUTHORING_TEST_DATABASE_URL;
const origin = "https://auth.physcratic.invalid";
const clientId = "synthetic-google-client";
const password = "synthetic-physcratic-password";

test("Google OAuth uses the production auth options against disposable PostgreSQL", { skip: !url }, async (t) => {
  const target = new URL(url!);
  assert.ok(["postgres:", "postgresql:"].includes(target.protocol) && target.hostname === "127.0.0.1" &&
    target.pathname === "/physcratic_authoring_test" && !target.search && !target.hash, "loopback test database only");
  Object.assign(process.env, {
    NODE_ENV: "test",
    GOOGLE_SIGN_IN_ENABLED: "true",
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: "synthetic-google-secret",
    BETTER_AUTH_URL: origin,
    AUTH_EMAIL_TRANSPORT: "memory",
    RECAPTCHA_SECRET_KEY: "synthetic-captcha-secret",
    RECAPTCHA_ALLOWED_HOSTNAMES: "auth.physcratic.invalid",
    COMMUNITY_ACTIONS_ENABLED: "true",
    COMMUNITY_STAFF_ENABLED: "true",
    COMMUNITY_MODERATION_ENABLED: "true",
  });
  delete process.env.VERCEL_ENV;
  const { getMigrations } = await import("better-auth/db/migration");
  const { verifyPassword } = await import("better-auth/crypto");
  const { createAuthOptions } = await import("./auth-config");
  const { googleCallbackResponse } = await import("./auth-google");
  const { authEmailOutbox } = await import("./auth-email-transport");
  const { createAccountDeletionApi } = await import("./account-deletion/api");
  const { PROFILE_PUBLICATION_POLICY_VERSION } = await import("./community/profile-contracts");
  const { publicProfileEligible } = await import("./community/profile-publication");
  const { TERMS_VERSION } = await import("./terms");

  const schema = `auth_google_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  const poolOptions = { connectionString: url, max: 6, options: `-c search_path=${schema}`, application_name: schema };
  const pool = new Pool(poolOptions);
  const secondPool = new Pool(poolOptions);
  t.after(async () => {
    await Promise.all([pool.end(), secondPool.end()]);
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const pending: Promise<void>[] = [];
  const flush = async () => { while (pending.length) await pending.shift(); };
  const makeAuth = (profileSignupEnabled = false, db = pool, experiment?: { start: number; callback: number }) => {
    const options = createAuthOptions({
      pool: db, profileSignupEnabled, defer: (fn) => pending.push(fn()),
      overrides: { secret: "synthetic-google-flow-secret-at-least-32-characters", logger: { disabled: true } },
    });
    if (!experiment) return betterAuth(options);
    return betterAuth({ ...options, advanced: { ...options.advanced, ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for"] } },
      rateLimit: { ...options.rateLimit, customRules: { ...options.rateLimit.customRules,
        "/sign-in/social": { window: 60, max: experiment.start }, "/callback/google": { window: 60, max: experiment.callback },
      } },
    });
  };
  const auth = makeAuth();
  await pool.query(await readFile(new URL("../migrations/20261031_auth_rate_limit.sql", import.meta.url), "utf8"));
  await (await getMigrations(auth.options)).runMigrations();
  await pool.query(`
    CREATE TABLE community_restriction (kind text, user_id text, restricted boolean);
    CREATE TABLE community_profile (user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
      handle text UNIQUE, public_visibility boolean NOT NULL DEFAULT false, display_name text NOT NULL DEFAULT '');
  `);
  const profileMigration = await readFile(new URL("../migrations/0022_b1_profile_signup.up.sql", import.meta.url), "utf8");
  await pool.query(profileMigration.replaceAll("public.", `"${schema}".`));
  const profileAuth = makeAuth(true, secondPool);

  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "RS256", use: "sig" };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  type Claims = { sub: string; email: string; email_verified?: boolean; hd?: string; aud?: string };
  function token(claims: Claims) {
    const iat = Math.floor(Date.now() / 1000);
    const value = `${encode({ kid: jwk.kid, alg: jwk.alg })}.${encode({
      iss: "https://accounts.google.com", aud: clientId, iat, exp: iat + 600,
      email_verified: true, name: "Google Name Never Written", picture: "https://third-party.invalid/avatar", ...claims,
    })}`;
    return `${value}.${sign("RSA-SHA256", Buffer.from(value), privateKey).toString("base64url")}`;
  }
  const codes = new Map<string, { claims: Claims; challenge: string }>();
  const usedCaptcha = new Set<string>();
  let revocations = 0;
  let revocationOutcome: "ok" | "rejected" | "timeout" = "ok";
  const restoreFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = restoreFetch; });
  globalThis.fetch = async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : input.toString());
    if (target.href === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [jwk] });
    if (target.href === "https://www.google.com/recaptcha/api/siteverify") {
      const params = new URLSearchParams(String(init?.body));
      const captcha = params.get("response")!;
      const success = captcha.startsWith("valid-") && !usedCaptcha.has(captcha);
      usedCaptcha.add(captcha);
      return Response.json({ success, action: "signup", hostname: "auth.physcratic.invalid", score: 0.9 });
    }
    if (target.href === "https://oauth2.googleapis.com/revoke") {
      assert.equal(init?.method, "POST");
      assert.match(new URLSearchParams(String(init?.body)).get("token")!, /^discard-(access|refresh)-token$/);
      revocations++;
      if (revocationOutcome === "timeout") {
        const signal = init?.signal;
        assert.ok(signal);
        // The mock waits for the production AbortSignal, including its real timeout.
        return new Promise<Response>((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }
      return new Response(null, { status: revocationOutcome === "ok" ? 200 : 503 });
    }
    if (target.href === "https://oauth2.googleapis.com/token") {
      const body = input instanceof Request ? await input.text() : String(init?.body);
      const params = new URLSearchParams(body);
      const code = params.get("code")!;
      const stored = codes.get(code);
      codes.delete(code);
      const challenge = createHash("sha256").update(params.get("code_verifier") ?? "").digest("base64url");
      if (!stored || challenge !== stored.challenge) return Response.json({ error: "invalid_grant" }, { status: 400 });
      assert.equal(params.get("redirect_uri"), `${origin}/api/auth/callback/google`);
      return Response.json({
        id_token: token(stored.claims), access_token: "discard-access-token",
        ...(stored.claims.sub === "1001" && { refresh_token: "discard-refresh-token" }),
        expires_in: 90, scope: "openid profile email", token_type: "Bearer",
      });
    }
    throw new Error(`Unexpected provider request to ${target.origin}`);
  };

  let ipCounter = 1;
  const freshIp = () => `192.0.2.${ipCounter++}`;
  const cookie = (response: Response, name: string) => response.headers.getSetCookie().map(row => row.split(";")[0])
    .find(row => row.startsWith(`__Secure-better-auth.${name}=`) || row.startsWith(`better-auth.${name}=`));
  const status = (response: Response) => new URL(response.headers.get("location")!, origin).searchParams.get("google");
  async function call(path: string, {
    body, cookie, captcha, ip = freshIp(), instance = auth, source = origin, requestOrigin = origin, host, edgeIp,
  }: {
    body?: object; cookie?: string; captcha?: string; ip?: string; instance?: typeof auth;
    source?: string; requestOrigin?: string; host?: string; edgeIp?: string;
  } = {}) {
    const request = new Request(`${requestOrigin}/api/auth${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        origin: source, "x-forwarded-for": ip, ...(host && { host }), ...(body && { "content-type": "application/json" }),
        ...(cookie && { cookie }), ...(captcha && { "x-captcha-response": captcha }),
        ...(edgeIp && { "x-vercel-forwarded-for": edgeIp }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return googleCallbackResponse(await instance.handler(request), request);
  }
  const signup = (name = "Chosen Name") => ({ requestSignUp: true, additionalData: { name, termsAccepted: true, termsVersion: TERMS_VERSION } });
  async function start(body: object = {}, config: Parameters<typeof call>[1] = {}) {
    const response = await call("/sign-in/social", {
      ...config, body: { provider: "google", disableRedirect: true, ...body },
    });
    assert.equal(response.status, 200, await response.clone().text());
    return readFlow(response, config);
  }
  async function readFlow(response: Response, config: Parameters<typeof call>[1] = {}) {
    const authorization = new URL((await response.json()).url);
    assert.equal(authorization.origin, "https://accounts.google.com");
    assert.deepEqual(authorization.searchParams.get("scope")?.split(" ").sort(), ["email", "openid", "profile"]);
    assert.equal(authorization.searchParams.get("access_type"), "online");
    assert.equal(authorization.searchParams.has("include_granted_scopes"), false);
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    assert.equal(authorization.searchParams.get("redirect_uri"), `${origin}/api/auth/callback/google`);
    const state = authorization.searchParams.get("state")!;
    const stateCookie = cookie(response, "state");
    assert.ok(state && stateCookie);
    return { state, stateCookie, challenge: authorization.searchParams.get("code_challenge")!, config };
  }
  const tokenPath = (flow: Awaited<ReturnType<typeof start>>, claims: Claims) => {
    const code = randomUUID();
    codes.set(code, { claims, challenge: flow.challenge });
    return `/callback/google?${new URLSearchParams({ state: flow.state, code })}`;
  };
  async function callback(flow: Awaited<ReturnType<typeof start>>, claims: Claims) {
    const result = await call(tokenPath(flow, claims), {
      instance: flow.config.instance, requestOrigin: flow.config.requestOrigin, host: flow.config.host,
      cookie: flow.stateCookie,
    });
    assert.equal(result.status, 302, await result.clone().text());
    return result;
  }
  async function credentials(email: string, verified: boolean) {
    const response = await call("/sign-up/email", {
      body: { email, name: "Original account name", password, termsAccepted: true, termsVersion: TERMS_VERSION },
      captcha: `valid-${randomUUID()}`,
    });
    assert.equal(response.status, 200, await response.clone().text());
    await flush();
    const user = (await pool.query('SELECT id FROM "user" WHERE email=$1', [email])).rows[0];
    if (!verified) return user;
    const message = authEmailOutbox().findLast(mail => mail.to === email)!;
    const link = message.text.split(/\s+/).find(word => word.startsWith(`${origin}/api/auth/verify-email?`))!;
    assert.ok(link);
    const verification = await call(link.slice(`${origin}/api/auth`.length));
    assert.ok(verification.status < 400, await verification.clone().text());
    const login = await call("/sign-in/email", { body: { email, password } });
    assert.equal(login.status, 200, await login.clone().text());
    const signedIn = cookie(login, "session_token");
    assert.ok(signedIn);
    return { ...user, cookie: signedIn };
  }
  const claims = { sub: "1001", email: "new@gmail.com" };
  const legacyClaims = { ...claims, email: "new@school.example", hd: "school.example" };
  const changedGoogleEmail = "changed@school.example";
  let accountId: string;
  let googleSession: string;

  await t.test("registers with explicit terms and app-owned name, without retaining provider data", async () => {
    const flow = await start(signup(), {
      captcha: "valid-signup", requestOrigin: "http://127.0.0.1:3442", host: "auth.physcratic.invalid",
    });
    const result = await callback(flow, claims);
    assert.equal(result.headers.get("location"), `${origin}/dashboard`);
    assert.equal(revocations, 1);
    googleSession = cookie(result, "session_token")!;
    assert.ok(googleSession);
    const { rows: [user] } = await pool.query('SELECT * FROM "user" WHERE email=$1', [claims.email]);
    accountId = user.id;
    assert.equal(user.name, "Chosen Name");
    assert.equal(user.image, null);
    assert.equal(user.emailVerified, true);
    assert.equal(user.termsAcceptedVersion, TERMS_VERSION);
    assert.ok(user.termsAcceptedAt instanceof Date);
    const { rows: [account] } = await pool.query('SELECT * FROM "account" WHERE "userId"=$1', [accountId]);
    assert.equal(account.providerId, "google");
    assert.equal(account.id, "google:1001");
    for (const field of ["accessToken", "refreshToken", "idToken", "accessTokenExpiresAt", "refreshTokenExpiresAt", "scope", "password"]) {
      assert.equal(account[field], null, field);
    }
  });

  await t.test("personal Gmail signup retains profile rules and Workspace and third-party signup are refused", async () => {
    const body = { requestSignUp: true, additionalData: {
      ...signup().additionalData, username: "student_1", profileDisclosureVersion: PROFILE_PUBLICATION_POLICY_VERSION,
    } };
    const flow = await start(body, { captcha: "valid-profile", instance: profileAuth });
    assert.ok(cookie(await callback(flow, { email: "profile@gmail.com", sub: "1002" }), "session_token"));
    const { rows: [profile] } = await pool.query(`
      SELECT p.handle, p.publication_basis, ${publicProfileEligible("p")} AS eligible, u.name, u.image
      FROM community_profile p JOIN "user" u ON u.id=p.user_id WHERE u.email=$1
    `, ["profile@gmail.com"]);
    assert.deepEqual(profile, { handle: "student_1", publication_basis: "signup", eligible: true, name: "student_1", image: null });
    const conflict = await start(body, { captcha: "valid-handle-conflict", instance: profileAuth });
    assert.equal(status(await callback(conflict, { email: "duplicate-handle@gmail.com", sub: "1010" })), "signup-details");
    assert.equal((await pool.query('SELECT 1 FROM "user" WHERE email=$1', ["duplicate-handle@gmail.com"])).rowCount, 0);
    for (const [index, identity] of [
      { email: "workspace@school.example", hd: "school.example" },
      { email: "managed@gmail.com", hd: "school.example" },
      { email: "thirdparty@example.invalid" },
    ].entries()) {
      const attempt = await start(body, { captcha: `valid-ineligible-${index}`, instance: profileAuth });
      const denied = await callback(attempt, { ...identity, sub: String(1100 + index) });
      assert.equal(status(denied), "use-email");
      assert.equal(cookie(denied, "session_token"), undefined);
      assert.equal((await pool.query('SELECT 1 FROM "user" WHERE email=$1', [identity.email])).rowCount, 0);
    }
  });

  await t.test("denies signup without validated input, CAPTCHA, fresh intent or the original state cookie", async () => {
    const counts = async () => (await pool.query(`SELECT
      (SELECT count(*)::int FROM "user") AS users,
      (SELECT count(*)::int FROM "account") AS accounts,
      (SELECT count(*)::int FROM "session") AS sessions`)).rows[0];
    const before = await counts();
    for (const body of [
      { requestSignUp: true, additionalData: { name: "No Consent" } },
      { requestSignUp: true, additionalData: { ...signup().additionalData, termsVersion: "old" } },
      signup(),
    ]) {
      const response = await call("/sign-in/social", { body: { provider: "google", ...body } });
      assert.ok(response.status >= 400, await response.text());
    }
    const captchaReplay = await call("/sign-in/social", { body: { provider: "google", ...signup() }, captcha: "valid-signup" });
    assert.equal(captchaReplay.status, 403);
    const missing = await start({ additionalData: { serverContext: { physcraticGoogle: signup() }, requestSignUp: true } });
    assert.equal(status(await callback(missing, { email: "missing@gmail.com", sub: "1003" })), "sign-up-required");
    const expired = await start(signup(), { captcha: "valid-expiring" });
    await pool.query('UPDATE "verification" SET value=jsonb_set(value::jsonb, \'{serverContext,physcraticGoogle,expiresAt}\', \'0\')::text WHERE identifier=$1', [`auth-state:${expired.state}`]);
    const expiredResponse = await callback(expired, { email: "expired@gmail.com", sub: "1004" });
    assert.equal(status(expiredResponse), "expired");
    assert.equal(cookie(expiredResponse, "session_token"), undefined);
    const browser = await start(signup(), { captcha: "valid-browser" });
    const wrongBrowser = await call(tokenPath(browser, { email: "browser@gmail.com", sub: "1005" }));
    assert.equal(status(wrongBrowser), "expired");
    const noMarker = await start(signup(), { captcha: "valid-no-marker" });
    await pool.query(`DELETE FROM "verification" WHERE identifier=(
      SELECT 'physcratic-google:' || (value::jsonb #>> '{serverContext,physcraticGoogle,id}') FROM "verification" WHERE identifier=$1
    )`, [`auth-state:${noMarker.state}`]);
    assert.equal(status(await callback(noMarker, { email: "no-marker@gmail.com", sub: "1006" })), "expired");
    assert.deepEqual(await counts(), before);
  });

  await t.test("signs in by subject, denies restricted users, and rejects parallel callback replay", async () => {
    const flow = await start();
    // Distinct synthetic codes for the same state prove the app-side replay guard separately from Google's single-use code.
    const results = await Promise.all([callback(flow, claims), callback({ ...flow, config: { instance: profileAuth } }, claims)]);
    assert.equal(results.filter(response => cookie(response, "session_token")).length, 1);
    assert.ok(results.some(response => status(response) === "expired"));
    await pool.query("INSERT INTO community_restriction VALUES ('user',$1,true)", [accountId]);
    const denied = await callback(await start(), claims);
    assert.equal(status(denied), "restricted");
    assert.equal(cookie(denied, "session_token"), undefined);
    await pool.query("DELETE FROM community_restriction WHERE user_id=$1", [accountId]);
  });

  await t.test("a returning Workspace subject keeps its registered email and account after a verified address change", async () => {
    // Reconstruct a Workspace account enrolled before personal-Gmail-only signup.
    await pool.query('UPDATE "user" SET email=$1 WHERE id=$2', [legacyClaims.email, accountId]);
    const snapshot = async () => (await pool.query(`
      SELECT to_jsonb(u) AS "user", to_jsonb(a) AS account
      FROM "user" u JOIN "account" a ON a."userId"=u.id
      WHERE u.id=$1
    `, [accountId])).rows;
    const prior = await snapshot();
    assert.equal(prior.length, 1);
    const returning = await callback(await start(), { ...legacyClaims, email: changedGoogleEmail });
    assert.equal(returning.headers.get("location"), `${origin}/dashboard`);
    const sessionCookie = cookie(returning, "session_token");
    assert.ok(sessionCookie);

    const sessionResponse = await call("/get-session", { cookie: sessionCookie });
    assert.equal(sessionResponse.status, 200);
    const { user } = await sessionResponse.json();
    assert.equal(user.id, accountId);
    assert.equal(user.email, legacyClaims.email);
    assert.equal(user.emailVerified, true);
    assert.deepEqual(await snapshot(), prior);
    assert.equal((await pool.query('SELECT 1 FROM "user" WHERE email=$1', [changedGoogleEmail])).rowCount, 0);
    googleSession = sessionCookie;
  });

  await t.test("rejects existing email collisions, blocks manual linking and preserves credential accounts", async () => {
    const existing = await credentials("existing@gmail.com", true);
    const existingClaims = { email: "EXISTING@gmail.com", sub: "1007" };
    await pool.query('UPDATE "user" SET image=$1 WHERE id=$2', ["/existing-avatar", existing.id]);
    await pool.query(
      "INSERT INTO community_profile (user_id,handle,display_name) VALUES ($1,$2,$3)",
      [existing.id, "original_handle", "Original Display"],
    );
    const snapshot = async () => (await pool.query(`
      SELECT to_jsonb(u) AS "user", to_jsonb(p) AS profile, to_jsonb(a) AS account
      FROM "user" u JOIN community_profile p ON p.user_id=u.id JOIN "account" a ON a."userId"=u.id
      WHERE u.id=$1 ORDER BY a.id
    `, [existing.id])).rows;
    const prior = await snapshot();
    assert.equal(prior.length, 1);
    const collision = await callback(await start(signup(), { captcha: "valid-collision" }), existingClaims);
    assert.equal(status(collision), "existing-account");
    assert.equal(cookie(collision, "session_token"), undefined);
    assert.equal(status(await callback(await start(), existingClaims)), "existing-account");
    // A verified change within the same Workspace cannot attach to another local account.
    const workspaceAddress = "taken@school.example";
    const workspaceAccount = await credentials(workspaceAddress, true);
    const returningCollision = await callback(await start(), { ...legacyClaims, email: workspaceAddress });
    assert.equal(status(returningCollision), "existing-account");
    assert.equal(cookie(returningCollision, "session_token"), undefined);
    assert.equal((await pool.query('SELECT email FROM "user" WHERE id=$1', [accountId])).rows[0].email, legacyClaims.email);
    assert.deepEqual((await pool.query('SELECT id FROM "user" WHERE email=$1', [workspaceAddress])).rows, [{ id: workspaceAccount.id }]);

    assert.equal(auth.options.account?.accountLinking?.enabled, false);
    assert.equal((await call("/link-social", { body: { provider: "google" }, cookie: existing.cookie })).status, 404);
    assert.equal((await call("/link-social", { body: { provider: "google", idToken: { token: "direct" } }, cookie: existing.cookie })).status, 404);
    assert.deepEqual(await snapshot(), prior);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM "user" WHERE lower(email)=$1', ["existing@gmail.com"])).rows[0].n, 1);

    await credentials("unverified@gmail.com", false);
    const unverifiedClaims = { email: "unverified@gmail.com", sub: "1009" };
    for (const flow of [await start(signup(), { captcha: "valid-unverified" }), await start()]) {
      const refused = await callback(flow, unverifiedClaims);
      assert.equal(status(refused), "existing-account");
      assert.equal(cookie(refused, "session_token"), undefined);
    }
    assert.equal((await pool.query('SELECT "emailVerified" FROM "user" WHERE email=$1', ["unverified@gmail.com"])).rows[0].emailVerified, false);

    const legacy = await credentials("legacy@gmail.com", true);
    await pool.query('UPDATE "user" SET email=$1 WHERE id=$2', ["Legacy@gmail.com", legacy.id]);
    assert.equal(status(await callback(await start(signup(), { captcha: "valid-legacy" }), {
      email: "legacy@gmail.com", sub: "1010",
    })), "existing-account");
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM "user" WHERE lower(email)=$1', ["legacy@gmail.com"])).rows[0].n, 1);

    assert.equal(status(await callback(await start(signup(), { captcha: "valid-third-party" }), {
      email: "claimed@example.invalid", sub: "1011",
    })), "use-email");
  });

  await t.test("concurrent Google registrations preserve unique local email and Google subjects", async () => {
    const byEmail = await Promise.all([0, 1].map((i) => start(signup(), { captcha: `valid-duplicate-email-${i}` })));
    const emailResults = await Promise.all(byEmail.map((flow, i) =>
      callback(flow, { email: "duplicate@gmail.com", sub: String(2000 + i) })));
    assert.equal(emailResults.filter(response => cookie(response, "session_token")).length, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM "user" WHERE email=$1', ["duplicate@gmail.com"])).rows[0].n, 1);

    const bySubject = await Promise.all([0, 1].map((i) => start(signup(), { captcha: `valid-duplicate-subject-${i}` })));
    await Promise.all(bySubject.map((flow, i) => callback(flow, { email: `subject-${i}@gmail.com`, sub: "2002" })));
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM "user" WHERE email LIKE $1', ["subject-%@gmail.com"])).rows[0].n, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM "account" WHERE "providerId"=$1 AND "accountId"=$2', ["google", "2002"])).rows[0].n, 1);
  });

  await t.test("redirect, identity, cancellation and shared database budget checks", async () => {
    const ip = freshIp();
    for (const body of [
      { idToken: { token: "direct" } },
      { scopes: ["https://www.googleapis.com/auth/drive"] },
      { additionalParams: { access_type: "offline" } },
    ]) {
      assert.equal((await call("/sign-in/social", { ip, body: { provider: "google", ...body } })).status, 400);
    }
    assert.equal((await call("/sign-in/social", { ip, body: { provider: "google" }, instance: profileAuth })).status, 429);
    for (const key of ["callbackURL", "newUserCallbackURL", "errorCallbackURL"]) {
      const response = await call("/sign-in/social", { body: { provider: "google", [key]: "https://elsewhere.invalid/" } });
      assert.ok([400, 403].includes(response.status));
    }
    assert.equal((await call("/sign-in/social", { body: { provider: "google" }, source: "https://elsewhere.invalid" })).status, 403);
    assert.equal((await call("/sign-in/social", { body: { provider: "google" }, host: "elsewhere.invalid" })).status, 403);
    const malicious = await start({ additionalData: { returnTo: "//elsewhere.invalid" } });
    assert.equal((await callback(malicious, claims)).headers.get("location"), `${origin}/dashboard`);
    assert.equal(status(await callback(await start(), { ...claims, aud: "another-client" })), "error");
    assert.equal(status(await callback(await start(), { ...claims, email_verified: false })), "unverified");
    const cancelled = await start();
    const cancelledResponse = await call(`/callback/google?state=${cancelled.state}&error=access_denied&error_description=provider-private-value`, { cookie: cancelled.stateCookie });
    assert.equal(status(cancelledResponse), "cancelled");
    assert.doesNotMatch(cancelledResponse.headers.get("location")!, /provider-private-value/);
  });

  await t.test("revocation rejection and timeout deny signup and returning sessions until a fresh flow", async () => {
    const counts = async () => (await pool.query(`SELECT
      (SELECT count(*)::int FROM "user") AS users,
      (SELECT count(*)::int FROM "account") AS accounts,
      (SELECT count(*)::int FROM "session") AS sessions,
      (SELECT count(*)::int FROM "account" WHERE "providerId"='google' AND
        ("idToken" IS NOT NULL OR "accessToken" IS NOT NULL OR "refreshToken" IS NOT NULL)) AS tokens`)).rows[0];
    for (const [index, outcome] of (["rejected", "timeout"] as const).entries()) {
      const candidate = { email: `revocation-${outcome}@gmail.com`, sub: String(3000 + index) };
      const before = await counts();
      try {
        revocationOutcome = outcome;
        const attempts = [
          await callback(await start(), claims),
          await callback(await start(signup(), { captcha: `valid-revoke-${outcome}` }), candidate),
        ];
        for (const response of attempts) {
          assert.equal(status(response), "error");
          assert.equal(cookie(response, "session_token"), undefined);
        }
        assert.deepEqual(await counts(), before);
      } finally {
        revocationOutcome = "ok";
      }
      assert.ok(cookie(await callback(await start(), claims), "session_token"));
      const fresh = await start(signup(), { captcha: `valid-retry-${outcome}` });
      assert.ok(cookie(await callback(fresh, candidate), "session_token"));
      assert.deepEqual(await counts(), { users: before.users + 1, accounts: before.accounts + 1, sessions: before.sessions + 2, tokens: 0 });
    }
  });

  await t.test("shared IP initiation and callback budgets are independent and recover after their window", async () => {
    const ip = freshIp();
    const otherIp = freshIp();
    const first = await start({}, { ip });
    await start({}, { ip, instance: profileAuth });
    await start({}, { ip });
    const initiation = { provider: "google", disableRedirect: true };
    assert.equal((await call("/sign-in/social", { ip, body: initiation, instance: profileAuth })).status, 429);
    const other = await start({}, { ip: otherIp });

    for (let index = 0; index < 10; index++) {
      assert.equal((await call("/callback/google", { ip, instance: index % 2 ? profileAuth : auth })).status, 302);
    }
    const budget = async (path: string) => (await pool.query('SELECT count FROM "rateLimit" WHERE key=$1', [`${ip}|${path}`])).rows[0].count;
    assert.equal(await budget("/sign-in/social"), 3);
    assert.equal(await budget("/callback/google"), 10);
    const throttled = await call(tokenPath(first, claims), { ip, cookie: first.stateCookie });
    assert.ok(throttled.headers.get("x-retry-after"));
    assert.equal(status(throttled), "rate-limited");
    assert.equal(cookie(throttled, "session_token"), undefined);
    assert.ok(cookie(await call(tokenPath(other, claims), { ip: otherIp, cookie: other.stateCookie }), "session_token"));

    // Age the disposable counters instead of pausing the suite for a real minute.
    await pool.query('UPDATE "rateLimit" SET "lastRequest"=0 WHERE key=ANY($1)', [[`${ip}|/sign-in/social`, `${ip}|/callback/google`]]);
    const retry = await start({}, { ip });
    assert.ok(cookie(await call(tokenPath(retry, claims), { ip, cookie: retry.stateCookie }), "session_token"));
  });

  await t.test("Google-only user can prove deletion after emailed password setup and fresh sign-in", async () => {
    const dbProof = async (id: string, entered: string) => {
      const { rows: [row] } = await pool.query('SELECT password FROM "account" WHERE "userId"=$1 AND "providerId"=$2', [id, "credential"]);
      return { hash: row?.password ?? "", verified: Boolean(row?.password) && await verifyPassword({ hash: row.password, password: entered }) };
    };
    const eraser = await readFile(new URL("../migrations/0018_account_deletion.up.sql", import.meta.url), "utf8");
    const proofSql = eraser.match(/CREATE FUNCTION account_deletion_auth[\s\S]+?END \$\$;/)?.[0];
    assert.ok(proofSql, "approved deletion proof function");
    await pool.query(proofSql);
    let opened = 0;
    const deletion = createAccountDeletionApi({
      origin: () => true, session: async request => (await auth.api.getSession({ headers: request.headers })) ?? null,
      password: dbProof, pool: {
        async query(sql: string, values: string[]) {
          if (sql.includes("account_deletion_open_request")) {
            await pool.query("SELECT account_deletion_auth($1,$2,$3)", values.slice(0, 3));
            opened++;
            throw Object.assign(new Error("requires operator authorization"), { code: "P0027" });
          }
          return { rows: [] };
        },
      } as unknown as Pool,
    });
    const attempt = (session: string, entered = password) => deletion(new Request(`${origin}/api/account-deletion`, {
      method: "POST", headers: { cookie: session, "content-type": "application/json", "x-account-deletion-account": accountId },
      body: JSON.stringify({ password: entered, confirmation: "DELETE MY ACCOUNT", requestToken: "a".repeat(64) }),
    }));
    assert.equal((await attempt(googleSession)).status, 403);
    assert.equal(opened, 0);
    const wrongInbox = await call("/request-password-reset", { body: { email: changedGoogleEmail, redirectTo: "/reset-password" } });
    assert.equal(wrongInbox.status, 200);
    await flush();
    assert.ok(authEmailOutbox().every(mail => mail.to !== changedGoogleEmail));
    const registeredInbox = await call("/request-password-reset", { body: { email: legacyClaims.email, redirectTo: "/reset-password" } });
    assert.equal(registeredInbox.status, 200);
    assert.deepEqual(await registeredInbox.json(), await wrongInbox.json());
    await flush();
    const message = authEmailOutbox().findLast(mail => mail.to === legacyClaims.email)!;
    assert.match(message.subject, /set/i);
    const link = message.text.split(/\s+/).find(word => word.startsWith(`${origin}/api/auth/reset-password/`))!;
    assert.ok(link);
    const reset = await call(link.slice(`${origin}/api/auth`.length));
    const resetToken = new URL(reset.headers.get("location")!, origin).searchParams.get("token");
    assert.ok(resetToken);
    assert.equal((await call("/reset-password", { body: { token: resetToken, newPassword: password } })).status, 200);
    assert.equal((await attempt(googleSession)).status, 401);
    const signin = await call("/sign-in/email", { body: { email: legacyClaims.email, password } });
    assert.equal(signin.status, 200);
    assert.equal((await signin.json()).user.id, accountId);
    const newSession = cookie(signin, "session_token");
    assert.ok(newSession);
    assert.equal((await attempt(newSession, "wrong-password")).status, 403);
    assert.equal(opened, 0);
    assert.equal((await attempt(newSession)).status, 409);
    assert.equal(opened, 1);
  });

  await t.test("concurrent shared-egress cohorts quantify launch limits across two database pools", async (test) => {
    async function measure<T>(count: number, request: (index: number) => Promise<T>) {
      const timings: number[] = [];
      let peakLockWaiters = 0;
      let sample: Promise<void> | undefined;
      const timer = setInterval(() => {
        sample ??= admin.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", [schema])
          .then(({ rows }) => { peakLockWaiters = Math.max(peakLockWaiters, rows[0].n); })
          .finally(() => { sample = undefined; });
      }, 8);
      try {
        const results = await Promise.all(Array.from({ length: count }, async (_, index) => {
          const start = performance.now();
          try { return await request(index); } finally { timings.push(performance.now() - start); }
        }));
        timings.sort((a, b) => a - b);
        return { results, p50: Math.round(timings[Math.ceil(count * .5) - 1]), p95: Math.round(timings[Math.ceil(count * .95) - 1]), peakLockWaiters };
      } finally { clearInterval(timer); await sample; }
    }

    for (const [index, scenario] of [
      { count: 30, limits: { start: 3, callback: 10 }, experimental: false },
      { count: 100, limits: { start: 40, callback: 60 }, experimental: true },
      { count: 100, limits: { start: 120, callback: 150 }, experimental: true },
    ].entries()) {
      const limit = scenario.experimental ? scenario.limits : undefined;
      const instances = [makeAuth(false, pool, limit), makeAuth(false, secondPool, limit)];
      const ip = `198.51.100.${index + 1}`;
      const initiated = await measure(scenario.count, async student => {
        const config = { ip, edgeIp: ip, instance: instances[student % 2] };
        const response = await call("/sign-in/social", { ...config, captcha: `valid-cohort-${index}-${student}`,
          body: { ...signup(), provider: "google", disableRedirect: true } });
        if (response.status === 429) return null;
        assert.equal(response.status, 200);
        return readFlow(response, config);
      });
      const flows = initiated.results.filter(flow => flow !== null);
      assert.equal(flows.length, Math.min(scenario.count, scenario.limits.start));
      const returned = await measure(flows.length, async student => {
        const flow = flows[student];
        const identity = { sub: `cohort-${index}-${student}`, email: `cohort-${index}-${student}@gmail.com` };
        return call(tokenPath(flow, identity), { ...flow.config, cookie: flow.stateCookie, instance: instances[(student + 1) % 2] });
      });
      assert.equal(returned.results.filter(response => cookie(response, "session_token")).length, flows.length);
      const { rows } = await pool.query('SELECT key,count FROM "rateLimit" WHERE key=ANY($1)', [[`${ip}|/sign-in/social`, `${ip}|/callback/google`]]);
      assert.equal(rows.length, 2);
      assert.ok(rows.every(row => row.count === flows.length));
      test.diagnostic(JSON.stringify({ cohort: scenario.count, policy: scenario.limits, started: flows.length,
        throttled: scenario.count - flows.length, sessions: returned.results.length,
        startP50Ms: initiated.p50, startP95Ms: initiated.p95, callbackP50Ms: returned.p50, callbackP95Ms: returned.p95,
        sampledPeakStartLockWaiters: initiated.peakLockWaiters, sampledPeakCallbackLockWaiters: returned.peakLockWaiters }));
    }
  });

  await t.test("a dedicated edge header keeps forged generic chains out of its buckets and bounds missing metadata", async () => {
    const instance = makeAuth(false, pool, { start: 3, callback: 10 });
    const body = { provider: "google", disableRedirect: true };
    for (let request = 0; request < 4; request++) {
      const result = await call("/sign-in/social", { body, instance, ip: `203.0.113.${request + 1}`, edgeIp: "198.51.100.20" });
      assert.equal(result.status, request < 3 ? 200 : 429);
    }
    assert.equal((await call("/sign-in/social", { body, instance, edgeIp: "198.51.100.21" })).status, 200);
    for (const [request, edgeIp] of [undefined, "malformed", "203.0.113.1, 198.51.100.20", undefined].entries()) {
      const result = await call("/sign-in/social", { body, instance, ip: `203.0.113.${request + 10}`, edgeIp });
      assert.equal(result.status, request < 3 ? 200 : 429);
    }
  });

  await t.test("disabled and missing credentials leave email sign-in available", async () => {
    delete process.env.GOOGLE_SIGN_IN_ENABLED;
    const off = makeAuth();
    assert.equal(off.options.socialProviders, undefined);
    assert.equal((await call("/sign-in/social", { body: { provider: "google" }, instance: off })).status, 404);
    process.env.GOOGLE_SIGN_IN_ENABLED = "true";
    delete process.env.GOOGLE_CLIENT_SECRET;
    const missing = makeAuth();
    assert.equal(missing.options.socialProviders, undefined);
    assert.equal((await call("/sign-in/social", { body: { provider: "google" }, instance: missing })).status, 404);
    assert.equal((await call("/sign-in/email", { body: { email: legacyClaims.email, password }, instance: missing })).status, 200);
  });
});
