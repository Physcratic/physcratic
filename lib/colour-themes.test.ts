import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

// Seven colour themes, each in light and dark, are written in app/globals.css. This test reads the file, so what ships is what is measured.
// Ink is the default on :root. The others are on a data-colour attribute. The meaning accents and the effects are shared by all seven.
const css = readFileSync("app/globals.css", "utf8")
type Hsl = readonly [number, number, number]
type Rgb = readonly [number, number, number]
const scopes = {
  "ink light": ':root, [data-colour="ink"] {', "ink dark": '.dark, .dark [data-colour="ink"] {',
  "paper light": '[data-colour="paper"] {', "paper dark": '.dark[data-colour="paper"], .dark [data-colour="paper"] {',
  "sky light": '[data-colour="sky"] {', "sky dark": '.dark[data-colour="sky"], .dark [data-colour="sky"] {',
  "dusk light": '[data-colour="dusk"] {', "dusk dark": '.dark[data-colour="dusk"], .dark [data-colour="dusk"] {',
  "ocean light": '[data-colour="ocean"] {', "ocean dark": '.dark[data-colour="ocean"], .dark [data-colour="ocean"] {',
  "sand light": '[data-colour="sand"] {', "sand dark": '.dark[data-colour="sand"], .dark [data-colour="sand"] {',
  "christmas light": '[data-colour="christmas"] {', "christmas dark": '.dark[data-colour="christmas"], .dark [data-colour="christmas"] {',
} as const
const newThemes = ["dusk", "ocean", "sand", "christmas"] as const
const block = (start: string) => {
  const from = css.indexOf(start)
  assert.ok(from >= 0, start)
  return css.slice(from, css.indexOf("\n  }", from))
}
const raw = (scope: string, name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(block(scope))?.[1]
const token = (scope: string, name: string): Hsl => {
  const match = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/.exec(raw(scope, name) ?? "")
  assert.ok(match, `${scope} ${name}`)
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}
function toRgb([h, s, l]: Hsl): Rgb {
  const sat = s / 100, light = l / 100
  const c = (1 - Math.abs(2 * light - 1)) * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = light - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}
const channel = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
const contrast = (a: Rgb, b: Rgb) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
const mix = (a: Rgb, b: Rgb, at: number): Rgb => [a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at, a[2] + (b[2] - a[2]) * at]

const families = ["success", "progress", "danger", "idle"] as const
const familyTokens = families.flatMap((f) => [f, `${f}-tint`, `${f}-ink`, `${f}-foreground`])
const surfaceTokens = ["background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground", "secondary", "secondary-foreground",
  "muted", "muted-foreground", "accent", "accent-foreground", "destructive", "destructive-foreground", "border", "input", "ring"]
const sidebarTokens = ["sidebar-background", "sidebar-foreground", "sidebar-primary", "sidebar-primary-foreground", "sidebar-accent", "sidebar-accent-foreground", "sidebar-border", "sidebar-ring"]
const accents = ["rose", "amber", "violet", "teal"] as const

test("every colour theme defines every colour token in light and dark", () => {
  for (const [label, scope] of Object.entries(scopes))
    for (const name of [...familyTokens, ...surfaceTokens, ...sidebarTokens]) assert.ok(raw(scope, name), `${label} defines --${name}`)
})

test("the meaning accents and the effects are defined once for light and once for dark, and each theme keeps its own surfaces", () => {
  for (const mode of ["ink light", "ink dark"] as const) {
    for (const a of accents) for (const part of ["", "-tint", "-ink"]) assert.ok(raw(scopes[mode], `${a}${part}`), `${mode} --${a}${part}`)
    for (const name of ["glow-success", "header-tint"]) assert.ok(raw(scopes[mode], name), `${mode} --${name}`)
  }
  // The other themes do not repeat them, so there is one accent palette and one set of effects.
  for (const mode of Object.keys(scopes).filter((s) => !s.startsWith("ink")) as (keyof typeof scopes)[])
    for (const name of ["rose", "amber", "violet", "teal", "glow-success", "header-tint", "tour-tint", "tour-card", "tour-glow", "tour-target-glow"]) assert.equal(raw(scopes[mode], name), undefined, `${mode} must not redefine --${name}`)
  // The seven themes really differ, so a theme that fell back to another would show.
  const mains = new Set(Object.keys(scopes).filter((s) => s.endsWith("light")).map((s) => raw(scopes[s as keyof typeof scopes], "primary")))
  assert.equal(mains.size, 7)
})

test("Dusk, Ocean and Sand use the owner's page and action colours, and all four newer themes keep Ink's success, progress and danger", () => {
  const hex = (h: Hsl) => "#" + toRgb(h).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()
  const owner = { dusk: ["#F7F5FD", "#5B3FD0"], ocean: ["#F2F8FA", "#0B6A86"], sand: ["#FBF7EF", "#5E4B2C"] } as const
  for (const t of newThemes) {
    if (t !== "christmas") assert.deepEqual([hex(token(scopes[`${t} light`], "background")), hex(token(scopes[`${t} light`], "primary"))], owner[t], `${t} page and action`)
    for (const mode of ["light", "dark"] as const)
      for (const f of ["success", "progress", "danger"]) for (const part of ["", "-tint", "-ink", "-foreground"])
        assert.equal(raw(scopes[`${t} ${mode}`], `${f}${part}`), raw(scopes[`ink ${mode}`], `${f}${part}`), `${t} ${mode} --${f}${part} stays Ink's`)
  }
})

for (const [label, scope] of Object.entries(scopes)) {
  const mode = label.endsWith("dark") ? "ink dark" : "ink light"
  test(`${label}: every text pair keeps 4.5:1 and every icon, border and focus ring keeps 3:1`, () => {
    const t = (name: string) => toRgb(token(scope, name))
    const text: [string, string, string][] = [
      ["body text on the page", "foreground", "background"], ["body text on the card", "foreground", "card"],
      ["destructive text on the page", "destructive", "background"], ["destructive text on the card", "destructive", "card"],
      ["muted text on the page", "muted-foreground", "background"], ["muted text on the card", "muted-foreground", "card"], ["muted text on the muted surface", "muted-foreground", "muted"],
      ["main action text", "primary-foreground", "primary"], ["accent text", "accent-foreground", "accent"], ["destructive text", "destructive-foreground", "destructive"],
      // The Studio unit list: its options, group headings and unit names sit on the popover surface.
      ["list text on the popover", "popover-foreground", "popover"], ["muted text on the popover", "muted-foreground", "popover"],
    ]
    for (const [what, a, b] of text) assert.ok(contrast(t(a), t(b)) >= 4.5, `${label} ${what} is ${contrast(t(a), t(b)).toFixed(2)}`)
    for (const f of families) {
      for (const [what, a, b] of [["ink on its tint", `${f}-ink`, `${f}-tint`], ["ink on the card", `${f}-ink`, "card"], ["ink on the page", `${f}-ink`, "background"], ["text on the fill", `${f}-foreground`, f], ["body text on its tint", "foreground", `${f}-tint`]] as const)
        assert.ok(contrast(t(a), t(b)) >= 4.5, `${label} ${f} ${what} is ${contrast(t(a), t(b)).toFixed(2)}`)
    }
    const icons: [string, string, string][] = [
      ["border on the page", "border", "background"], ["border on the card", "border", "card"], ["input on the page", "input", "background"], ["input on the card", "input", "card"],
      ["focus ring on the page", "ring", "background"], ["focus ring on the card", "ring", "card"], ["success icon on the card", "success", "card"], ["danger icon on the card", "danger", "card"],
      // A selected Appearance option is outlined and filled in the foreground colour, on the card and on its muted fill.
      ["selected option on the card", "foreground", "card"], ["selected option on the muted fill", "foreground", "muted"],
    ]
    // The progress colour is a fill, so its text and its ink are measured above. Its icons use the ink.
    for (const [what, a, b] of icons) assert.ok(contrast(t(a), t(b)) >= 3, `${label} ${what} is ${contrast(t(a), t(b)).toFixed(2)}`)
    // The accents are the same in every theme, so each is measured on this theme's surfaces.
    for (const a of accents) {
      const strong = toRgb(token(scopes[mode], a)), tint = toRgb(token(scopes[mode], `${a}-tint`)), ink = toRgb(token(scopes[mode], `${a}-ink`))
      for (const surface of ["background", "card", "muted"]) assert.ok(contrast(strong, t(surface)) >= 3, `${label} ${a} icon on ${surface} is ${contrast(strong, t(surface)).toFixed(2)}`)
      for (const [what, bg] of [["its tint", tint], ["the card", t("card")], ["the page", t("background")]] as const)
        assert.ok(contrast(ink, bg) >= 4.5, `${label} ${a} text on ${what} is ${contrast(ink, bg).toFixed(2)}`)
    }
  })

  test(`${label}: text on the header gradient keeps 4.5:1 at its worst point`, () => {
    // --header-tint runs from the success tint to the card. Every point between is a blend of those two.
    const tint = toRgb(token(scope, "success-tint")), card = toRgb(token(scope, "card"))
    for (let at = 0; at <= 1.0001; at += 0.1) {
      const point = mix(tint, card, at)
      // The header holds the body text and the success ink. Nothing muted sits on it.
      for (const name of ["foreground", "success-ink"])
        assert.ok(contrast(toRgb(token(scope, name)), point) >= 4.5, `${label} ${name} at ${at.toFixed(1)} of the gradient is ${contrast(toRgb(token(scope, name)), point).toFixed(2)}`)
    }
  })

  test(`${label}: text on the tour card keeps 4.5:1 at its worst point, with Effects Subtle and Off`, () => {
    // --tour-card runs from --tour-tint to the card, and Effects Off is the flat tint. The tint mixes the main action into the card (light) or the page (dark).
    const [, share, base] = /hsl\(var\(--primary\)\) ([\d.]+)%, hsl\(var\(--(card|background)\)\)/.exec(raw(scopes[mode], "tour-tint")!)!
    const tint = mix(toRgb(token(scope, base)), toRgb(token(scope, "primary")), Number(share) / 100)
    for (let at = 0; at <= 1.0001; at += 0.1) {
      const point = mix(tint, toRgb(token(scope, "card")), at)
      // The card holds its title and text, the counter in the muted colour and the Skip tour button with no fill of its own.
      for (const name of ["card-foreground", "muted-foreground"])
        assert.ok(contrast(toRgb(token(scope, name)), point) >= 4.5, `${label} ${name} at ${at.toFixed(1)} of the tour card is ${contrast(toRgb(token(scope, name)), point).toFixed(2)}`)
    }
  })
}

test("Effects Off removes every glow and gradient, and Subtle, the default, has them with nothing that moves", () => {
  const off = block(':root[data-effects="off"] {')
  const offRaw = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(off)?.[1]
  for (const name of ["glow-success", "tour-target-glow"]) assert.equal(offRaw(name), "0 0 #0000", `Off has no --${name}`)
  assert.equal(offRaw("header-tint"), "none")
  assert.equal(offRaw("tour-card"), "linear-gradient(var(--tour-tint), var(--tour-tint))", "Off leaves the tour card a flat tint of its theme")
  assert.doesNotMatch(offRaw("tour-glow")!, /primary|success/, "the Off card keeps a plain shadow and no coloured glow")
  // Subtle is the default, so the glows are on :root and Off is only on the attribute.
  assert.match(raw(scopes["ink light"], "tour-card")!, /^linear-gradient\(160deg, var\(--tour-tint\) 0%, hsl\(var\(--card\)\) 70%\)$/)
  for (const name of ["tour-glow", "tour-target-glow"]) assert.match(raw(scopes["ink light"], name)!, /hsl\(var\(--primary\) \//)
  assert.doesNotMatch(css, /@keyframes[^{]*(glow|pulse)/i, "no glow pulses")
  const effects = readFileSync("components/tour/tour-effects.ts", "utf8"), tour = readFileSync("components/tour/guided-tour.tsx", "utf8")
  assert.match(effects, /bg-\[image:var\(--tour-card\)\] shadow-\[shadow:var\(--tour-glow\)\]/)
  assert.match(effects, /shadow-\[shadow:var\(--tour-target-glow\)\]/)
  assert.match(tour, /pointer-events-auto fixed z-\[61\][^`]*\$\{tourCardEffect\}/, "the card keeps its layer, its pointer events and the effect")
  assert.match(tour, /data-tour-ring=""\s+className=\{`pointer-events-none fixed rounded-md ring-2 ring-primary[^`]*\$\{tourTargetEffect\}`\}/)
  assert.doesNotMatch(tour + effects, /animate-|transition/, "the tour effects never move")
})

test("the header tint is made of the theme's own tokens, and the glow is a shadow that is never the only sign of success", () => {
  assert.match(raw(scopes["ink light"], "header-tint")!, /hsl\(var\(--success-tint\)\).*hsl\(var\(--card\)\)/)
  assert.match(raw(scopes["ink light"], "glow-success")!, /hsl\(var\(--success\) \//)
  const banner = readFileSync("components/physics/part-progress.tsx", "utf8")
  // The shadow: hint makes Tailwind write a box shadow. Without it shadow-[var(...)] is read as a shadow colour and no glow shows.
  assert.match(banner, /shadow-\[shadow:var\(--glow-success\)\]/)
  assert.match(banner, /CircleCheck/)
  assert.match(banner, /All checkable answers correct\r?\n/)
  // The glow shows only with the banner, and the banner only appears on the change, never on load.
  assert.match(readFileSync("components/physics/answer-check-form.tsx", "utf8"), /\{justSolved && <SolvedBanner \/>\}/)
  assert.match(banner, /motion-safe:animate-in/)
})

test("part colours stay removed", () => {
  assert.doesNotMatch(css, /--part-(teal|violet|amber|blue)/)
})

// Christmas. The main action is gold, never the red that means danger or the green that means success. Decorative red and green are cranberry and pine.
const hueOf = (scope: string, name: string) => token(scope, name)[0]
const isRed = (h: number) => h < 15 || h > 345
const isGreen = (h: number) => h >= 100 && h <= 190
const decorations = () => {
  const start = css.indexOf("/* Christmas decorations.")
  assert.ok(start > 0)
  const all = css.slice(start), media = all.indexOf("@media (prefers-reduced-motion: no-preference)")
  assert.ok(media > 0)
  return { still: all.slice(0, media), moving: all.slice(media) }
}
/** The value a rule in the Christmas section gives a token, with a var() followed to the theme's own token. */
const ruled = (selector: string, name: string, scope: string): Hsl => {
  const { still } = decorations()
  const from = still.indexOf(`${selector} {`)
  assert.ok(from >= 0, selector)
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(still.slice(from, still.indexOf("}", from)))?.[1]
  assert.ok(value, `${selector} --${name}`)
  const reference = /^var\(--([\w-]+)\)$/.exec(value)
  if (reference) return token(scope, reference[1])
  const [h, s, l] = value.split(" ").map(parseFloat)
  return [h, s, l]
}
const html = 'html[data-colour="christmas"]'
for (const mode of ["light", "dark"] as const) {
  const scope = scopes[`christmas ${mode}`]
  const t = (name: string) => toRgb(token(scope, name))
  test(`christmas ${mode}: the main action, the accent and the focus ring are gold, so nothing on an answer form reads as an error or as success`, () => {
    for (const name of ["primary", "ring", "sidebar-primary", "sidebar-ring", "accent", "accent-foreground"]) assert.ok(hueOf(scope, name) >= 36 && hueOf(scope, name) <= 50, `--${name} hue ${hueOf(scope, name)} is gold`)
    assert.ok(contrast(t("primary-foreground"), t("primary")) >= 4.5)
    for (const surface of ["background", "card"]) {
      // The button fades its fill to 90% on hover (hover:bg-primary/90), so the text is measured there too.
      assert.ok(contrast(t("primary-foreground"), mix(t(surface), t("primary"), 0.9)) >= 4.5, `hovered action text over ${surface}`)
      // The control keeps 3:1 against the page: by its fill in dark, by its darker gold edge in light.
      const edge = mode === "dark" ? t("primary") : toRgb(ruled(`${html}:not(.dark)`, "action-edge", scope))
      assert.ok(contrast(edge, t(surface)) >= 3, `main action on ${surface} is ${contrast(edge, t(surface)).toFixed(2)}`)
    }
    assert.ok(isRed(hueOf(scope, "danger")) && isRed(hueOf(scope, "destructive")), "danger and destructive are red")
    assert.ok(isGreen(hueOf(scope, "success")), "success is green")
  })
  test(`christmas ${mode}: the page is clearly pine tinted, and titles, links and headings read at 4.5:1 on every surface they sit on`, () => {
    for (const name of ["background", "secondary", "muted", "sidebar-background"]) {
      const [h, s] = token(scope, name)
      assert.ok(h >= 130 && h <= 165 && s >= 24, `--${name} is a pine tint`)
    }
    const title = token(scope, "festive-title"), heading = token(scope, "festive-heading")
    assert.ok(title[0] >= 340 && title[0] <= 352, "titles are cranberry"); assert.ok(isGreen(heading[0]), "headings are pine")
    const accent = toRgb(ruled(`${html}${mode === "dark" ? ".dark" : ""} [data-festive-page]`, "accent", scope))
    for (const [name, surface] of [["background", t("background")], ["card", t("card")], ["muted", t("muted")], ["cranberry tint", accent]] as const) {
      assert.ok(contrast(toRgb(title), surface) >= 4.5, `cranberry on ${name}`)
      assert.ok(contrast(toRgb(heading), surface) >= 4.5, `pine on ${name}`)
      for (const text of ["foreground", "muted-foreground"]) assert.ok(contrast(t(text), surface) >= 4.5, `${text} on ${name}`)
    }
    // The cranberry of titles is never the danger red.
    assert.notDeepEqual(title, token(scope, "danger")); assert.notDeepEqual(title, token(scope, "destructive"))
  })
  test(`christmas ${mode}: text and controls on the pine band keep their contrast`, () => {
    const on = (name: string) => toRgb(ruled(`${html} [data-festive-band]`, name, scope))
    for (const surface of ["background", "muted", "accent"]) {
      for (const text of ["foreground", "accent-foreground"]) assert.ok(contrast(on(text), on(surface)) >= 4.5, `${text} on the band's ${surface} is ${contrast(on(text), on(surface)).toFixed(2)}`)
    }
    for (const surface of ["background", "muted"]) assert.ok(contrast(on("muted-foreground"), on(surface)) >= 4.5, `quiet text on the band's ${surface}`)
    assert.ok(contrast(on("destructive"), on("background")) >= 4.5, "an error message on the band")
    for (const line of ["border", "input", "ring"]) assert.ok(contrast(on(line), on("background")) >= 3, `${line} on the band is ${contrast(on(line), on("background")).toFixed(2)}`)
  })
}

test("the Christmas decorations show only in the Christmas theme, and everything that moves also needs Effects on and no request for less motion", () => {
  const { still, moving } = decorations()
  assert.doesNotMatch(still, /animation|@keyframes|transition/, "nothing outside the no-preference query moves")
  assert.match(still, /\.festive-lights,\n\.festive-snowman,\n\.festive-burst,\n\.christmas-snow \{\s*display: none;/, "every decoration is hidden by default")
  const selectors = (part: string) => [...part.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{/g)].flatMap((m) => m[1].split(",")).map((s) => s.trim()).filter((s) => s && !s.startsWith("@"))
  for (const selector of selectors(still).filter((s) => !/^\.(festive-(lights|snowman|burst)|christmas-snow)$/.test(s))) assert.ok(selector.startsWith(html) || selector.startsWith(`:where(${html}`), `${selector} needs the theme`)
  for (const selector of selectors(moving.replace(/@keyframes[\s\S]*?\n  \}/g, ""))) assert.ok(selector.startsWith(`${html}:not([data-effects="off"])`) || selector.startsWith("html[data-tab-hidden]"), `${selector} needs the theme and Effects`)
  // Slow and never flashing: the snow takes 40 seconds or more, the twinkle is a slow fade on calm pages only, and the burst runs once in under two seconds.
  assert.match(moving, /animation: christmas-snow-near (4|5)\ds linear infinite/); assert.match(moving, /animation: christmas-snow-far (4|5|6)\ds linear infinite/)
  assert.match(moving, /:has\(\[data-calm-page\]\) \.festive-lights::after \{\s*animation: christmas-twinkle 9s ease-in-out infinite/)
  assert.match(moving, /animation: christmas-burst 1\.5s [^;]* 1 both;/)
  assert.equal([...moving.matchAll(/animation: /g)].length, 4, "nothing else moves")
  assert.match(moving, /html\[data-tab-hidden\][\s\S]*animation-play-state: paused/, "the movement pauses in a hidden tab")
  assert.doesNotMatch(still + moving, /audio|sound|\.mp3|\.ogg/i, "no sound")
})

test("the Christmas pictures are small local SVG files with no script and no outside address, and the elements are hidden from assistive technology", () => {
  const { still, moving } = decorations()
  const files = new Set([...(still + moving).matchAll(/url\("\/([^"]+)"\)/g)].map((m) => m[1]))
  assert.equal(files.size, 10)
  for (const file of files) {
    const svg = readFileSync(`public/${file}`, "utf8")
    assert.ok(svg.startsWith("<svg") && svg.length < 8000, `${file} is a small SVG`)
    assert.doesNotMatch(svg.replace("http://www.w3.org/2000/svg", ""), /<script|href|https?:|<image|<text/, file)
  }
  const source = readFileSync("components/festive.tsx", "utf8")
  assert.equal(source.match(/data-festive="/g)?.length, 3); assert.equal(source.match(/aria-hidden="true" data-festive="/g)?.length, 3)
})

test("the Christmas snow layer is in the root layout, hidden from assistive technology, and no sound is added", () => {
  assert.match(readFileSync("app/layout.tsx", "utf8"), /<SeasonalEffects \/>/)
  assert.match(readFileSync("components/snow-layer.tsx", "utf8"), /aria-hidden="true"/)
  // One layer for every snowfall: the What's new heading draws through it, and nothing else writes either class.
  assert.match(readFileSync("components/changelog/snow.tsx", "utf8"), /<SnowLayer>/)
  assert.doesNotMatch(readFileSync("components/changelog/snow.tsx", "utf8") + readFileSync("components/seasonal-effects.tsx", "utf8"), /className="[^"]*(christmas|changelog)-snow/)
  for (const file of ["components/snow-layer.tsx", "components/seasonal-effects.tsx", "lib/christmas-snow.ts"]) assert.doesNotMatch(readFileSync(file, "utf8"), /Audio|\.play\(|<audio/)
})
