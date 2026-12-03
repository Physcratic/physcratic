import "server-only";

export function forumsEnabled(env: Record<string, string | undefined> = process.env) {
  return env.FORUMS_ENABLED === "true" &&
    env.VERCEL_ENV !== "production" &&
    env.VERCEL_TARGET_ENV !== "production" &&
    (env.VERCEL_ENV === "preview" ||
      (!env.VERCEL_ENV && (env.NODE_ENV === "development" || env.NODE_ENV === "test")));
}

export async function loadForum<T>(load: () => Promise<T>, env: Record<string, string | undefined> = process.env) {
  if (!forumsEnabled(env)) return { state: "disabled" } as const;
  try {
    return { state: "ready", data: await load() } as const;
  } catch {
    return { state: "unavailable" } as const;
  }
}
