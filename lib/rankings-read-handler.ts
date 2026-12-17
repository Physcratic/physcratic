import { parseRankingsQuery, RANKINGS_SEARCH_MAX_LENGTH, type RankingsQuery, type RankingsResponse } from "./rankings";

type Backend = {
  reserve: (request: Request) => Promise<boolean>;
  list: (query: RankingsQuery) => Promise<RankingsResponse>;
};

const headers = { "Cache-Control": "private, no-store" };

export function createRankingsReadHandler(enabled: () => boolean, load: () => Promise<Backend>) {
  return async function GET(request: Request) {
    if (!enabled()) return Response.json({ error: "Rankings are unavailable." }, { status: 404, headers });
    const query = parseRankingsQuery(new URL(request.url).searchParams);
    if (!query) return Response.json({
      error: `Use a positive whole page number up to 1000000 and a search of at most ${RANKINGS_SEARCH_MAX_LENGTH} characters.`,
    }, { status: 400, headers });

    try {
      const backend = await load();
      if (!await backend.reserve(request)) return Response.json({ error: "Rankings are busy. Try again in a minute." },
        { status: 429, headers: { ...headers, "Retry-After": "60" } });
      return Response.json(await backend.list(query), { headers });
    } catch {
      return Response.json({ error: "Rankings are temporarily unavailable. Please retry." }, { status: 503, headers });
    }
  };
}
