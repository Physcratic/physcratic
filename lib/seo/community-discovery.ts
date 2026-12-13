import "server-only";
import { authoredSeoEnabled } from "../authored-discovery";
import { readCommunityPage, type CommunityEntry } from "../authored-discovery-server";
import { openDiscoveryCursor, sealDiscoveryCursor } from "./discovery-cursor";

export const liveDiscoveryHeaders = { "Cache-Control": "private, no-store" };
export const unavailableMessage = "Community discovery is temporarily unavailable.\n";

export function parseDiscoveryRange(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.getAll("after").length > 1 || params.getAll("through").length > 1) return null;
  const lower = params.get("after");
  const upper = params.get("through");
  const secret = process.env.BETTER_AUTH_SECRET;
  const after = secret && lower ? openDiscoveryCursor(secret, lower) : null;
  const through = secret && upper ? openDiscoveryCursor(secret, upper) : null;
  if ((lower !== null && !after) || (upper !== null && !through) || (after && through && after >= through)) return null;
  return { after, through };
}

export async function communityPage(range: { after?: string | null; through?: string | null } = {}) {
  try {
    const { pool } = await import("../db");
    return await readCommunityPage(pool, range);
  } catch {
    return { kind: "unavailable" } as const;
  }
}

export async function communityLinks(topic?: string, limit = 6): Promise<CommunityEntry[]> {
  if (!authoredSeoEnabled()) return [];
  const entries: CommunityEntry[] = [];
  let after: string | null = null;
  for (let i = 0; i < 3 && entries.length < limit; i++) {
    const page = await communityPage({ after });
    if (page.kind !== "page") return [];
    entries.push(...page.entries.filter(entry => !topic || entry.topics.includes(topic)));
    if (!page.next) break;
    after = page.next;
  }
  return entries.slice(0, limit);
}

export const textResponse = (body: string, status = 200, live = true) => new Response(body, {
  status,
  headers: { "Content-Type": "text/plain; charset=utf-8", ...(live ? liveDiscoveryHeaders : {}) },
});

function markdownLabel(title: string) {
  return title.replace(/[\\`*_{}\[\]<>~|]/g, "\\$&");
}

export async function communityText(base: string, after: string | null, budget: number, count: number) {
  const page = await communityPage({ after });
  if (page.kind !== "page" || page.requiredFailures) return null;
  const lines = ["", "## Community problems", ""];
  let bytes = Buffer.byteLength(lines.join("\n")) + 256; // Include room for the continuation line.
  let next = page.next;
  for (const [i, entry] of page.entries.entries()) {
    const line = `- [${markdownLabel(entry.title)}](${base}${entry.path})`;
    bytes += Buffer.byteLength(line) + 1;
    if (i >= count || bytes > budget) {
      next = i ? page.entries[i - 1].id : after;
      if (i === 0) return null;
      break;
    }
    lines.push(line);
  }
  if (next) {
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) return null;
    lines.push(`More community problems at ${base}/llms-community.txt?after=${sealDiscoveryCursor(secret, next)}`);
  }
  return page.entries.length || next ? lines.join("\n") + "\n" : "";
}

export async function withCommunityText(staticText: string, base: string, totalBytes: number, count: number) {
  if (!authoredSeoEnabled()) return textResponse(staticText, 200, false);
  const community = await communityText(base, null, totalBytes - Buffer.byteLength(staticText), count);
  return textResponse(staticText + (community ?? `\n${unavailableMessage}Retry at ${base}/llms-community.txt\n`));
}
