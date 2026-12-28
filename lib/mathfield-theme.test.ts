import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { MATHFIELD_THEME_CSS } from "../components/physics/mathfield-theme";

// The maths field's empty slot and expected closing bracket follow the theme: the text colour at a low opacity, on the field's own
// background (bg-background). As non-text marks they keep 3:1 there in all fourteen themes, light and dark, selected or not, and a
// selection keeps typed text at 4.5:1. The values are read from app/globals.css, so what ships is what is measured.
const css = readFileSync("app/globals.css", "utf8");
type Rgb = readonly [number, number, number];

const block = (start: string) => {
  const from = css.indexOf(start);
  assert.ok(from >= 0, start);
  return css.slice(from, css.indexOf("\n  }", from));
};
const token = (scope: string, name: string): Rgb => {
  const match = new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%`).exec(block(scope));
  assert.ok(match, `${scope} ${name}`);
  return toRgb(Number(match[1]), Number(match[2]), Number(match[3]));
};
function toRgb(h: number, s: number, l: number): Rgb {
  const sat = s / 100, light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = light - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
const channel = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = (top: Rgb, under: Rgb, alpha: number): Rgb => [0, 1, 2].map((i) => top[i] * alpha + under[i] * (1 - alpha)) as unknown as Rgb;

/** The math-field rule in globals.css, as name to value. */
const field = (() => {
  const from = css.indexOf("  math-field {");
  assert.ok(from >= 0, "globals.css sets colours on math-field");
  const body = css.slice(from, css.indexOf("}", from));
  return Object.fromEntries(Array.from(body.matchAll(/(--[\w-]+):\s*([^;]+);/g), (m) => [m[1], m[2].trim()]));
})();
const opacity = (name: string) => {
  const value = Number(field[name]);
  assert.ok(value > 0 && value < 1, `${name} is a translucent opacity, not ${field[name]}`);
  return value;
};
const alphaOf = (value: string) => {
  const match = /\/\s*([\d.]+)\)$/.exec(value);
  assert.ok(match, `${value} has an alpha`);
  return Number(match[1]);
};

test("the slot, the expected closing bracket and a selection follow the theme's tokens", () => {
  assert.equal(field["--placeholder-color"], "hsl(var(--foreground))");
  assert.equal(field["--smart-fence-color"], "hsl(var(--foreground))");
  assert.equal(field["--selection-color"], "hsl(var(--foreground))");
  assert.match(field["--selection-background-color"], /^hsl\(var\(--primary\) \/ [\d.]+\)$/);
  // Low opacity: clearly lighter than typed text, never the solid text colour.
  assert.ok(opacity("--placeholder-opacity") <= 0.6, "the slot is translucent");
  assert.ok(opacity("--smart-fence-opacity") <= 0.6, "the expected bracket is translucent");
});

test("inside the field the slot takes these colours, translucent when selected too", () => {
  // MathLive's dark-system slot colour and its full opacity for a selected slot are replaced in the shadow root.
  assert.match(MATHFIELD_THEME_CSS, /--_placeholder-color: var\(--placeholder-color/);
  assert.match(MATHFIELD_THEME_CSS, /\.ML__focused \.ML__placeholder\.ML__selected/);
  assert.match(MATHFIELD_THEME_CSS, /color: color-mix\(in srgb, var\(--placeholder-color, currentColor\) calc\(var\(--placeholder-opacity, [\d.]+\) \* 100%\), transparent\)/);
  assert.doesNotMatch(MATHFIELD_THEME_CSS, /#fff|white|rgb\(255/i, "no fixed white");
});

const themes = {
  "ink light": ':root, [data-colour="ink"] {', "ink dark": '.dark, .dark [data-colour="ink"] {',
  "paper light": '[data-colour="paper"] {', "paper dark": '.dark[data-colour="paper"], .dark [data-colour="paper"] {',
  "sky light": '[data-colour="sky"] {', "sky dark": '.dark[data-colour="sky"], .dark [data-colour="sky"] {',
  "dusk light": '[data-colour="dusk"] {', "dusk dark": '.dark[data-colour="dusk"], .dark [data-colour="dusk"] {',
  "ocean light": '[data-colour="ocean"] {', "ocean dark": '.dark[data-colour="ocean"], .dark [data-colour="ocean"] {',
  "sand light": '[data-colour="sand"] {', "sand dark": '.dark[data-colour="sand"], .dark [data-colour="sand"] {',
  "christmas light": '[data-colour="christmas"] {', "christmas dark": '.dark[data-colour="christmas"], .dark [data-colour="christmas"] {',
} as const;

for (const [theme, scope] of Object.entries(themes)) {
  test(`${theme}: the slot and the expected bracket keep 3:1 on the field, and a selection keeps text at 4.5:1`, () => {
    const page = token(scope, "background"), text = token(scope, "foreground"), primary = token(scope, "primary");
    const tint = over(primary, page, alphaOf(field["--selection-background-color"]));
    const slot = opacity("--placeholder-opacity"), fence = opacity("--smart-fence-opacity");
    const pairs: [string, number, number][] = [
      ["slot on the field", contrast(over(text, page, slot), page), 3],
      ["selected slot on the selection tint", contrast(over(text, tint, slot), tint), 3],
      ["expected bracket on the field", contrast(over(text, page, fence), page), 3],
      ["selected text on the selection tint", contrast(text, tint), 4.5],
      // Typed text stays the strongest mark, so the slot never reads as text.
      ["typed text against the slot", contrast(text, page) / contrast(over(text, page, slot), page), 2],
    ];
    for (const [label, ratio, least] of pairs) assert.ok(ratio >= least, `${theme} ${label} is ${ratio.toFixed(2)}, needs ${least}`);
  });
}
