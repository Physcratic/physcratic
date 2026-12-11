/** Only resume known Studio destinations after the account gate. */
export type StudioQuery = { new?: string; draft?: string; tool?: string };
export function studioReturnPath(query: StudioQuery) {
  if (typeof query.draft === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(query.draft)) {
    return `/dashboard/author?draft=${query.draft}`;
  }
  if (query.tool === "contest") return "/dashboard/author?tool=contest";
  if (query.new === "parts" || query.new === "1") return `/dashboard/author?new=${query.new}`;
  return "/dashboard/author";
}
