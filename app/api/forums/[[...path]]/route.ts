import { forumsPersistentConfig, forumsLocalRequest } from "@/lib/forums-gate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handle(request: Request) {
  const config = forumsPersistentConfig();
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  if (!config || !forumsLocalRequest(request.headers, config.host) ||
      (config.databaseOid && new URL(request.url).origin !== config.origin))
    return Response.json({ error: "Forum content is unavailable." }, { status: 404, headers });
  if (request.method !== "GET" && !config.writes)
    return Response.json({ error: "Forum writes are unavailable." }, { status: 503, headers });
  const { serveLocalForum } = await import("@/lib/forums-local-server");
  return serveLocalForum(config, request);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
