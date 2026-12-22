import "server-only";

type Environment = Record<string, string | undefined>;

export const forumQualificationDatabase = "forums_qualification";
export const forumQualificationProject = "physcratic-forums-qualification";

export function forumsQualificationConfig(env: Environment = process.env) {
  if (env.FORUMS_QUALIFICATION_ENABLED !== "true" || env.FORUMS_ENABLED !== "true" ||
      env.FORUMS_PERSISTENT_READS !== "true" || env.ACCOUNT_DELETION_ENABLED === "true" || env.VERCEL !== "1" ||
      env.VERCEL_ENV !== "preview" || env.VERCEL_TARGET_ENV !== "preview" ||
      env.VERCEL_PROJECT_PRODUCTION_URL !== `${forumQualificationProject}.vercel.app` ||
      !env.FORUMS_QUALIFICATION_REF || env.VERCEL_GIT_COMMIT_REF !== env.FORUMS_QUALIFICATION_REF ||
      !/^[a-f0-9]{40}$/.test(env.FORUMS_QUALIFICATION_SHA ?? "") ||
      env.VERCEL_GIT_COMMIT_SHA !== env.FORUMS_QUALIFICATION_SHA ||
      Object.keys(env).some(key => env[key] && /^(?:PG[A-Z0-9_]+$|POSTGRES(?:_|$)|DATABASE_URL_|FORUMS_LOCAL_|AUTHORING_STAGING)/.test(key))) return null;

  const host = env.VERCEL_URL;
  const endpoint = env.FORUMS_QUALIFICATION_POOL_HOST;
  const oid = env.FORUMS_QUALIFICATION_DATABASE_OID;
  const secret = env.BETTER_AUTH_SECRET;
  if (!host || !/^physcratic-forums-qualification-[a-z0-9-]+\.vercel\.app$/.test(host) ||
      !endpoint || !/^ep-[a-z0-9-]+-pooler(?:\.[a-z0-9-]+)+\.neon\.tech$/.test(endpoint) ||
      endpoint.startsWith("ep-green-waterfall-b7qaw260-") ||
      !oid || !/^[1-9][0-9]{0,9}$/.test(oid) || Number(oid) > 4294967295 ||
      !secret || secret.length < 32 || env.BETTER_AUTH_URL && env.BETTER_AUTH_URL !== `https://${host}`) return null;

  const binding = (url: string | undefined, suffix: string) => {
    const role = `${forumQualificationDatabase}_${suffix}`;
    try {
      if (!url || url !== url.trim()) return null;
      const value = new URL(url);
      if (!["postgres:", "postgresql:"].includes(value.protocol) || value.hostname !== endpoint ||
          value.port && value.port !== "5432" || value.pathname !== `/${forumQualificationDatabase}` ||
          value.username !== role || !value.password || value.search !== "?sslmode=verify-full" || value.hash) return null;
      return { url, role };
    } catch {
      return null;
    }
  };
  const auth = binding(env.DATABASE_URL, "auth");
  const reader = binding(env.FORUMS_QUALIFICATION_READ_URL, "read");
  const member = binding(env.FORUMS_QUALIFICATION_MEMBER_URL, "member");
  const staff = binding(env.FORUMS_QUALIFICATION_STAFF_URL, "staff");
  const issuer = binding(env.FORUMS_QUALIFICATION_ISSUER_URL, "issuer");
  const admission = binding(env.FORUMS_QUALIFICATION_ADMISSION_URL, "admit");
  if (!auth || !reader || !member || !staff || !issuer || !admission) return null;
  return { origin: `https://${host}`, host, database: forumQualificationDatabase, databaseOid: oid,
    auth, reader, member, staff, issuer, admission, secret, schema: "forum_persistence" as const,
    writes: env.FORUMS_PERSISTENT_WRITES === "true" };
}

export function forumsQualificationAuthRequest(request: Request, env: Environment = process.env) {
  if (env.FORUMS_QUALIFICATION_ENABLED !== "true") return true;
  const scope = forumsQualificationConfig(env);
  const url = new URL(request.url);
  if (!scope || request.headers.get("host") !== scope.host || url.origin !== scope.origin ||
      (request.headers.get("x-forwarded-host") ?? scope.host) !== scope.host) return false;
  if (request.method === "GET") return url.pathname === "/api/auth/get-session";
  return request.method === "POST" && request.headers.get("origin") === scope.origin &&
    (url.pathname === "/api/auth/sign-in/email" || url.pathname === "/api/auth/sign-out");
}
