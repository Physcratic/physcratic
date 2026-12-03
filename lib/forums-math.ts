import katex from "katex";
import { forumBodyLimit } from "./forums";

export const forumMathLimits = {
  input: forumBodyLimit,
  expression: 240,
  count: 6,
  totalSource: 900,
  totalMarkup: 40_000,
} as const;

// A deliberately small vocabulary. Definition, HTML, URL and embed commands
// have no entry here. Also reject control characters and TeX's special syntax.
const commands = new Set((
  "frac dfrac sqrt cdot times div pm mp approx sim propto le leq ge geq neq equiv " +
  "left right mid langle rangle lvert rvert lVert rVert overline vec hat dot ddot " +
  "sin cos tan log ln exp lim sum prod int iint infty partial nabla " +
  "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi varphi chi psi omega " +
  "Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega text mathrm mathbf"
).split(" "));

type ForumTextPart = { kind: "text" | "math" | "unavailable" | "truncated"; value: string };

function supportedExpression(source: string) {
  const literals = source.replace(/\\([A-Za-z]+|[^\r\n])/g, (command, name: string) =>
    commands.has(name) || ["{", "}", ",", ";", "!", " "].includes(name) ? "" : command,
  );
  return !/[\\#%&$~`\u0000-\u001f\u007f]/u.test(literals.replaceAll("\n", " "));
}

export function renderForumText(input: string): ForumTextPart[] {
  const value = input.slice(0, forumMathLimits.input);
  const parts: ForumTextPart[] = [];
  let remainingSource: number = forumMathLimits.totalSource;
  let remainingMarkup: number = forumMathLimits.totalMarkup;
  let expressions = 0;
  let start = 0;
  while (start < value.length) {
    const open = value.indexOf("$$", start);
    if (open < 0) {
      parts.push({ kind: "text", value: value.slice(start) });
      break;
    }
    if (open > start) parts.push({ kind: "text", value: value.slice(start, open) });
    if (expressions === forumMathLimits.count) {
      parts.push({ kind: "unavailable", value: value.slice(open) });
      break;
    }
    expressions++;
    const close = value.indexOf("$$", open + 2);
    const source = value.slice(open + 2, close < 0 ? undefined : close);
    let html: string | undefined;
    if (close >= 0 && source.trim() &&
      source.length <= forumMathLimits.expression && source.length <= remainingSource && supportedExpression(source)) {
      remainingSource -= source.length;
      try {
        const rendered = katex.renderToString(source, {
          displayMode: true,
          throwOnError: true,
          trust: false,
          strict: "error",
          maxExpand: 100,
          maxSize: 12,
          output: "htmlAndMathml",
        });
        if (rendered.length <= remainingMarkup) {
          remainingMarkup -= rendered.length;
          html = rendered;
        }
      } catch {
        // The same readable fallback is used in the thread and composer.
      }
    }
    parts.push(html ? { kind: "math", value: html } : { kind: "unavailable", value: source });
    if (close < 0) break;
    start = close + 2;
  }
  if (input.length > value.length) parts.push({ kind: "truncated", value: "" });
  return parts;
}
