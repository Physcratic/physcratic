import "server-only";
import { forumsQualificationConfig } from "./forums-qualification";

type Environment = Record<string, string | undefined>;

export function forumsLocalConfig(env: Environment = process.env, argv = process.argv) {
  if (env.FORUMS_ENABLED !== "true" || env.FORUMS_PERSISTENT_READS !== "true" ||
    Object.keys(env).some(key => env[key] && /^(?:VERCEL(?:_|$)|NOW_REGION$|V0_|PG[A-Z0-9_]+$)/.test(key))) return null;
  const origin = env.FORUMS_LOCAL_ORIGIN?.match(/^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/);
  if (!origin || Number(origin[1]) > 65535 || env.BETTER_AUTH_URL !== origin[0]) return null;
  // A Host header or a flag cannot enable persistence. Require a loopback listener.
  const args = ["start", "-H", "127.0.0.1", "-p", origin[1]];
  if (!/[/\\]next[/\\]dist[/\\]bin[/\\]next$/.test(argv[1] ?? "") ||
    argv.length !== args.length + 2 || args.some((arg, index) => argv[index + 2] !== arg)) return null;
  const pattern = /^postgres(?:ql)?:\/\/([a-z][a-z0-9_]*):([a-zA-Z0-9_-]+)@127\.0\.0\.1:([1-9][0-9]{0,4})\/(forum_fixture_[0-9a-f]{32})$/;
  const forum = env.FORUMS_LOCAL_DATABASE_URL?.match(pattern);
  const secret = env.BETTER_AUTH_SECRET;
  if (!forum || Number(forum[3]) > 65535 || forum[1] !== `${forum[4]}_read` || !secret || secret.length < 32) return null;
  const binding = (value: string | undefined, suffix: string) => {
    const parsed = value?.match(pattern);
    if (!parsed || parsed[3] !== forum[3] || parsed[4] !== forum[4] || parsed[1] !== `${forum[4]}_${suffix}`) return null;
    return { url: parsed[0], role: parsed[1] };
  };
  const auth = binding(env.DATABASE_URL, "auth");
  const admission = binding(env.FORUMS_LOCAL_ADMISSION_URL, "admit");
  const issuer = binding(env.FORUMS_LOCAL_ISSUER_URL, "issuer");
  const member = binding(env.FORUMS_LOCAL_MEMBER_URL, "member");
  const staff = binding(env.FORUMS_LOCAL_STAFF_URL, "staff");
  if (!auth || !admission || !issuer || !member || !staff) return null;
  return { origin: origin[0], host: `127.0.0.1:${origin[1]}`, database: forum[4],
    auth, reader: { url: forum[0], role: forum[1] }, admission, issuer, member, staff,
    secret, schema: "forum_fixture" as const, databaseOid: undefined, writes: env.FORUMS_PERSISTENT_WRITES === "true" };
}

export function forumsPersistentConfig() {
  return process.env.FORUMS_QUALIFICATION_ENABLED === "true" ? forumsQualificationConfig() : forumsLocalConfig();
}

export function forumsLocalRequest(headers: Headers, host: string) {
  const forwardedHost = headers.get("x-forwarded-host");
  return headers.get("host") === host && (!forwardedHost || forwardedHost === host);
}

export function forumsEnabled(env: Record<string, string | undefined> = process.env) {
  if (env.FORUMS_QUALIFICATION_ENABLED === "true") return forumsQualificationConfig(env) !== null;
  return env.FORUMS_ENABLED === "true" &&
    env.VERCEL_ENV !== "production" &&
    env.VERCEL_TARGET_ENV !== "production" &&
    (env.VERCEL_ENV === "preview" ||
      (!env.VERCEL_ENV && (env.NODE_ENV === "development" || env.NODE_ENV === "test")) ||
      (env === process.env && forumsLocalConfig(env) !== null));
}

export async function loadForum<T>(load: () => Promise<T>, env: Record<string, string | undefined> = process.env) {
  if (!forumsEnabled(env)) return { state: "disabled" } as const;
  try {
    return { state: "ready", data: await load() } as const;
  } catch {
    return { state: "unavailable" } as const;
  }
}
