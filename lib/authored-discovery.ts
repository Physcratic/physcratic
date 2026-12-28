import "server-only";

import type { AuthoredDocument } from "./problem-authoring";
import { physicsTagLabels } from "./physics-taxonomy";
import { withoutEmphasis } from "./inline-emphasis";

export const authoredSeoEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.VERCEL_ENV === "production" && env.AUTHORED_SEO_ENABLED === "true";

export const authoredPath = (problemId: string) => `/dashboard/authored/${problemId.toLowerCase()}`;

type Block = AuthoredDocument["context"][number];

// Bold and italic marks are left out, so search and the page description get the plain words.
const normalize = (text: string) => withoutEmphasis(text).normalize("NFKC").replace(/\s+/gu, " ").trim();
const unsafeText = /<\/?[a-z][^>]*>|[\u0000-\u0008\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/iu;
const link = /(?:https?:\/\/|www\.)[^\s]+/giu;
const placeholder = /^(?:test|placeholder|draft|todo|untitled|lorem ipsum|coming soon)[\s.!?]*$/iu;

function tokens(blocks: Block[]): [kind: "text" | "math", value: string][] {
  return blocks.flatMap(block => {
    if (block.kind === "image") return [];
    if (block.kind === "math") return [["math", block.latex]];
    return block.spans.map(span => span.kind === "math"
      ? ["math", span.latex]
      : ["text", normalize(span.text)]);
  }).filter((item): item is [kind: "text" | "math", value: string] => !!item[1].trim());
}

function validSource(source: string) {
  const value = source.trim();
  if (!value || unsafeText.test(value) || /^(?:javascript|data):/i.test(value)) return false;
  if (!/^(?:https?:|www\.|[a-z][a-z0-9+.-]*:\/\/)/i.test(value)) return true;
  if (!/^(?:https?:\/\/|www\.)\S+$/i.test(value)) return false;
  try {
    const url = new URL(/^www\./i.test(value) ? `https://${value}` : value);
    return ["https:", "http:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function authoredDiscoveryFields(doc: AuthoredDocument) {
  const { context, sections, provenance, topicTags } = doc;
  const title = normalize(doc.title);
  const topics = physicsTagLabels(topicTags, "topic");
  if (!title || !/\p{L}/u.test(title) || unsafeText.test(title) || placeholder.test(title) || title.match(link) ||
      !topics.length || !provenance.rightsDeclaration.trim() ||
      (provenance.kind === "authorized" && !validSource(provenance.source))) return null;

  const lead = tokens(context);
  const groups = sections.map(section => ({
    context: tokens(section.blocks),
    parts: section.parts.map(part => tokens(part.blocks)),
  }));
  const parts = groups.flatMap(group => group.parts);
  const statement = [...lead, ...groups.flatMap(group => [...group.context, ...group.parts.flat()])];
  const prose = statement.filter(([kind]) => kind === "text").map(([, value]) => value);
  const hasPrompt = parts.some(part => part.some(([kind, value]) => kind === "math"
    ? /[=<>+−*/^]|\\(?:frac|sqrt|sum|int)\b/u.test(value)
    : /\p{L}/u.test(value) && !placeholder.test(value)));
  const hasSubstance = statement.some(([kind, value]) => kind === "math"
    ? /[=<>+−*/^]|\\(?:frac|sqrt|sum|int)\b/u.test(value)
    : (value.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) >= 2 && !placeholder.test(value));
  if (!hasPrompt || !hasSubstance || statement.some(([, value]) => unsafeText.test(value)) ||
      (prose.join(" ").match(link)?.length ?? 0) >= 3) return null;
  const occurrences = new Map<string, number>();
  for (const value of prose) occurrences.set(value, (occurrences.get(value) ?? 0) + 1);
  if (prose.length >= 3 && [...occurrences.values()].some(count => count > prose.length / 2)) return null;

  const description = statement.map(([, value]) => value).join(" ").replace(link, "").replace(/\s+/gu, " ").trim();
  if (!description) return null;
  const characters = Array.from(description);
  return {
    title,
    description: characters.length <= 160 ? description : `${characters.slice(0, 157).join("").trimEnd()}…`,
    topics,
  };
}

export type AuthoredDiscoveryFields = NonNullable<ReturnType<typeof authoredDiscoveryFields>>;
