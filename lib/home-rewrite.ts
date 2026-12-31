/**
 * "/" is a prerendered landing page. A request with a Better Auth session cookie is rewritten to /member-home, which
 * looks the session up and renders the member Home or, for an expired cookie, the same landing page. The names match
 * hasSessionCookie in lib/seo/home-audience.ts.
 */
export const SESSION_COOKIE_NAMES = ["better-auth.session_token", "__Secure-better-auth.session_token"] as const;
export const MEMBER_HOME_PATH = "/member-home";

/**
 * The value is a regex without named groups on purpose. Without a value, Next passes the matched cookie to the
 * destination as a search param, which put the session token into the page's RSC data. ".+" also requires a
 * non-empty value, as hasSessionCookie does.
 */
export const SESSION_COOKIE_VALUE = ".+";

export function homeRewrites() {
  return SESSION_COOKIE_NAMES.map((key) => ({
    source: "/",
    has: [{ type: "cookie" as const, key, value: SESSION_COOKIE_VALUE }],
    destination: MEMBER_HOME_PATH,
  }));
}

/** The member route is only reached through the rewrite. A direct visit goes to "/". */
export function memberHomeRedirect() {
  return { source: MEMBER_HOME_PATH, destination: "/", permanent: false };
}
