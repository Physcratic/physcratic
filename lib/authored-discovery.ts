import "server-only";

import { z } from "zod";
import { authoredDocumentSchema } from "./problem-authoring";
import { physicsTagLabels } from "./physics-taxonomy";

export const authoredSeoEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.VERCEL_ENV === "production" && env.AUTHORED_SEO_ENABLED === "true";

export const authoredPath = (problemId: string) => `/dashboard/authored/${problemId.toLowerCase()}`;

const inputSchema = z.object({
  title: authoredDocumentSchema.shape.title,
  topicTags: authoredDocumentSchema.shape.topicTags,
  context: authoredDocumentSchema.shape.context,
  sections: authoredDocumentSchema.shape.sections,
  provenanceKind: z.enum(["original", "authorized"]),
  rightsDeclared: z.literal(true),
  sourceForValidation: z.string().max(2000).nullable(),
});

type Block = z.infer<typeof authoredDocumentSchema.shape.context>[number];

const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/gu, " ").trim();
const unsafeText = /<\/?[a-z][^>]*>|[\u0000-\u0008\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/iu;
const link = /(?:https?:\/\/|www\.)[^\s]+/giu;
const placeholder = /^(?:test|placeholder|draft|todo|untitled|lorem ipsum|coming soon)[\s.!?]*$/iu;

function tokens(blocks: Block[]): [kind: "text" | "math", value: string][] {
  return blocks.flatMap(block => {
    if (block.kind === "image") return [];
    if (block.kind === "math") return [["math", normalize(block.latex)]];
    return block.spans.map(span => span.kind === "math"
      ? ["math", normalize(span.latex)]
      : ["text", normalize(span.text)]);
  }).filter((item): item is [kind: "text" | "math", value: string] => !!item[1]);
}

function validSource(source: string | null) {
  const value = source?.trim();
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

export function authoredDiscoveryFields(input: unknown) {
  const result = inputSchema.safeParse(input);
  if (!result.success) return null;
  const { context, sections, provenanceKind, sourceForValidation, topicTags } = result.data;
  const title = normalize(result.data.title);
  const topics = physicsTagLabels(topicTags, "topic");
  if (!title || !/\p{L}/u.test(title) || unsafeText.test(title) || placeholder.test(title) || title.match(link) ||
      !topics.length || (provenanceKind === "authorized" && !validSource(sourceForValidation))) return null;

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

  // Use every normalized token for deduplication, even when the description is truncated.
  // The block order and part boundaries matter, and math remains case-sensitive.
  const fingerprint = JSON.stringify([lead, groups]);
  const description = normalize(statement.map(([, value]) => value).join(" ").replace(link, ""));
  if (!description) return null;
  const characters = Array.from(description);
  return {
    title,
    description: characters.length <= 160 ? description : `${characters.slice(0, 157).join("").trimEnd()}…`,
    topics,
    fingerprint,
  };
}

export type AuthoredDiscoveryFields = Omit<NonNullable<ReturnType<typeof authoredDiscoveryFields>>, "fingerprint">;
