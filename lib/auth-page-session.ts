import { hasSessionCookie } from "./seo/home-audience";

type Lookup = () => Promise<{ user?: unknown } | null | undefined>;

/**
 * Sign in and sign up send a signed-in visitor on to their return path. With no session cookie there is no session to
 * find, so the lookup, and the database connection it opens, is skipped and the form is shown. With a cookie the
 * lookup runs exactly as before, errors included. The cookie test is the one the home page uses (lib/seo/home-audience.ts).
 */
export async function signedInOnAuthPage(cookieHeader: string | null | undefined, lookup: Lookup): Promise<boolean> {
  if (!hasSessionCookie(cookieHeader)) return false;
  return Boolean((await lookup())?.user);
}
