import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import {
  buildCoachingContent,
  bookLabel,
  coachAnchorId,
  coachCount,
  coachImageAlt,
  content,
  countryCount,
  definition,
  practiceHref,
  prefetchFor,
  programHref,
  sampleClassFullUrl,
  sampleClassLinks,
  sampleClassShortClipUrl,
} from "./coaching/content";
import { ACCENT_BUTTON_SELECTOR, MOBILE_CTA_BAND_PX, hideMobileCta, mobileCtaBandMargin } from "./coaching/mobile-cta";
import { coachingPathways, isCoachingPathway } from "./coaching/consultation";
import { isShortPhrase, splitHighlight } from "./coaching/highlight";
import { publishedArticles } from "./learn/articles";
import { countryFlagCodes, medallists, medalLabel, type Medallist } from "./coaching/medallists";

function strings(value: unknown, path = "content"): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((item, i) => strings(item, `${path}[${i}]`));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => strings(v, `${path}.${k}`));
  return [];
}

const all: [string, string][] = [
  ...strings(content),
  ...strings(definition, "definition"),
  ...strings(medalLabel, "medalLabel"),
  ...strings(coachingPathways, "coachingPathways"),
  ...strings(medallists.map((m) => [coachAnchorId(m.slug), coachImageAlt(m.name, m.country)]), "coach helpers"),
  ...coachingPathways.map((p): [string, string] => [`programHref(${p})`, programHref(p)]),
];

test("the walker finds the copy", () => {
  assert.ok(all.length > 100);
});

test("no em dash, en dash or semicolon in any user-visible string", () => {
  const bad = all.filter(([, s]) => /[—–;]/.test(s)).map(([p, s]) => `${p}: ${s}`);
  assert.deepEqual(bad, []);
});

test("old copy and wrong spellings are banned", () => {
  const banned = ["One-to-one", "one-to-one tutoring", "Tutor inquiry", "IGCSE", "within two days", "General physics consultation", "medalists", "Honorable"];
  const hits = all.flatMap(([p, s]) => banned.filter((b) => s.includes(b)).map((b) => `${p} contains "${b}"`));
  assert.deepEqual(hits, []);
});

test("marketing filler words are banned", () => {
  const hits = all.filter(([, s]) => /journey|unlock|elevate|seamless|empower|world-class/i.test(s)).map(([p]) => p);
  assert.deepEqual(hits, []);
});

test("coaches are never called tutors, except the verbatim student quote, the #tutors anchor and the tutor application page", () => {
  const name = content.tutorPage.title;
  const hits = all
    .filter(([p, s]) => p !== "content.reviews.quote" && !p.startsWith("content.tutorPage.") && !p.endsWith(".href") && /\btutors?\b/i.test(s.replaceAll(name, "")))
    .map(([p]) => p);
  assert.deepEqual(hits, []);
});

test("the consultation and tutor pages have the agreed copy and make no promises about pay, hours or timing", () => {
  assert.equal(content.tutorPage.title, "Tutor with Physcratic");
  assert.equal(content.tutorPage.meta.title, "Tutor with Physcratic");
  assert.ok(content.tutorPage.intro.includes("IPhO, APhO and EuPhO medallists who want to tutor with Physcratic"));
  assert.ok(/review applications and reply/.test(content.tutorPage.note));
  const promises = strings(content.tutorPage).filter(([, s]) => /\b(paid|pay|salary|income|earn|hours?|days?|weeks?|within|guarantee)\b/i.test(s));
  assert.deepEqual(promises, []);
  assert.equal(content.consultationPage.title, "Book a consultation");
  assert.ok(content.consultationPage.note.includes("within 2 business days"));
  assert.ok(content.footer.links.some((l) => l.href === "/coaching/become-a-tutor" && l.label === name()));
  assert.ok(content.footer.links.some((l) => l.href === "/coaching/consultation"));
  assert.ok(!content.footer.links.some((l) => l.href.includes("training")));
});

test("the form has one main button with one label, and every other way to it is a plain link", () => {
  assert.equal(bookLabel, "Book a consultation");
  for (const label of [content.ui.consultationCta, content.consultationPage.button]) assert.equal(label, bookLabel);
  assert.ok(content.footer.links.some((l) => l.href === "/coaching/consultation" && l.label === bookLabel));
  const dir = new URL("../components/coaching/", import.meta.url);
  const filled: string[] = [];
  for (const file of readdirSync(dir)) {
    const source = readFileSync(new URL(file, dir), "utf8");
    for (const match of source.matchAll(/className="(coaching-button(?![-\w])[^"]*)"[^>]*>\{([^}]+)\}/g)) {
      if (!match[1].includes("coaching-button-secondary")) filled.push(`${file}: ${match[2]}`);
    }
  }
  // The header and the last section. The hero, the phone bar and the consultation page take the label as a prop.
  assert.deepEqual(filled.sort(), ["coaching-final-cta.tsx: ui.consultationCta", "coaching-sections.tsx: ui.consultationCta", "coaching-sections.tsx: ui.consultationCta"]);
  assert.ok(!existsSync(new URL("coaching-mid-cta.tsx", dir)));
  const hero = readFileSync(new URL("coaching-hero.tsx", dir), "utf8");
  assert.ok(hero.includes("label={ui.consultationCta}") && hero.includes("href={practiceHref}") && hero.includes("{ui.backToPractice}"));
  assert.equal(content.ui.backToPractice, "Back to practice");
});

function name() {
  return content.tutorPage.title;
}

test("British spelling", () => {
  const hits = all.filter(([, s]) => /\bpractice (a|the|your|more)\b|\bhonorable\b|\bmedalist/i.test(s)).map(([p]) => p);
  assert.deepEqual(hits, []);
});

test("time ranges use 'to'", () => {
  assert.equal(content.scheduling.caption, "Class time: Wednesday, 15:00 to 17:00 GMT.");
  assert.deepEqual(content.scheduling.ranges.students, ["13:00 to 17:00", "15:00 to 18:00", "15:00 to 17:00"]);
  assert.equal(content.scheduling.ranges.overlap, "15:00 to 17:00");
});

test("the definition sentence is exact and reused", () => {
  assert.equal(definition, "Physcratic Coaching is an online Physics Olympiad coaching program where students train in live classes of up to 6 with IPhO, APhO and EuPhO medallists.");
  assert.equal(content.footer.tagline, definition);
  assert.ok(content.faq.items[0].answer.startsWith(`${definition} It is run by Physcratic`));
});

test("counts are computed from the medallists", () => {
  assert.equal(coachCount, medallists.length);
  assert.equal(countryCount, new Set(medallists.map((m) => m.country)).size);
  assert.equal(coachCount, 21);
  assert.equal(countryCount, 14);
  assert.deepEqual(content.hero.facts[0], { value: `${medallists.length}`, label: "coaches" });
  assert.deepEqual(content.hero.facts[1], { value: `${new Set(medallists.map((m) => m.country)).size}`, label: "countries" });
  assert.equal(content.hero.seeAll, "See all 21 coaches");
  assert.equal(content.coaches.seeAll, "Show all 21 coaches in a grid");
  const fake: Medallist[] = [
    { name: "A", slug: "a", country: "X", achievements: [] },
    { name: "B", slug: "b", country: "X", achievements: [] },
    { name: "C", slug: "c", country: "Y", achievements: [] },
  ];
  const built = buildCoachingContent(fake);
  assert.deepEqual(built.hero.facts.slice(0, 2).map((f) => `${f.value} ${f.label}`), ["3 coaches", "2 countries"]);
  assert.equal(built.hero.seeAll, "See all 3 coaches");
  assert.equal(built.coaches.seeAll, "Show all 3 coaches in a grid");
  assert.ok(built.coaches.text.includes("3 coaches from 2 countries"));
  assert.ok(built.glance.items.find((i) => i.term === "Coaches")?.detail.includes("3 IPhO, APhO and EuPhO medallists and honourable mentions from 2 countries"));
  assert.ok(built.faq.items[1].answer.includes("There are 3 coaches from 2 countries."));
  assert.equal(built.coaches.coachCount, 3);
  assert.equal(built.coaches.countryCount, 2);
});

test("no typed coach or country counts in the content source", () => {
  const source = readFileSync(new URL("./coaching/content.ts", import.meta.url), "utf8");
  assert.deepEqual(source.match(/\b\d+ (coaches|countries)\b/g), null);
});

test("programs map to real pathways and the review link targets a real coach", () => {
  for (const item of content.programs.items) assert.ok(isCoachingPathway(item.pathway), item.pathway);
  assert.equal(content.programs.items.length, 4);
  assert.ok(medallists.some((m) => m.slug === content.reviews.linkSlug));
  assert.ok(content.reviews.quote.includes(content.reviews.linkText));
  assert.equal(coachAnchorId(content.reviews.linkSlug), "coach-arrow-kristian");
  assert.equal(programHref("IB or A-Level"), "/coaching?goal=IB%20or%20A-Level#hero-cta");
});

test("every pathway has a helper line", () => {
  for (const p of coachingPathways) assert.ok(content.hero.pathwayHelp[p], p);
});

test("package hours are sessions times class hours", () => {
  assert.deepEqual(content.packages.items.map((i) => `${i.sessions}, ${i.hours}`), ["16 sessions, 32 hours", "32 sessions, 64 hours"]);
});

test("every country has a flag file and every photo-less coach has no image on disk", () => {
  const root = new URL("../public/coaching/", import.meta.url);
  for (const m of medallists) {
    const code = countryFlagCodes[m.country];
    assert.ok(code && existsSync(new URL(`flags/${code}.png`, root)), `${m.country} flag`);
    const portrait = (ext: string, suffix = "") => existsSync(new URL(`medallists/${m.slug}${suffix}.${ext}`, root));
    if (m.photo === false) assert.ok(!portrait("webp") && !portrait("png") && !portrait("webp", "-cutout"), `${m.slug} should have no image`);
    else assert.ok(portrait(m.photo ?? "webp"), `${m.slug} portrait`);
  }
  assert.deepEqual(medallists.filter((m) => m.photo === false).map((m) => m.slug), ["bruno-feltran", "nima", "yota", "fahim-farbin"]);
});

test("Ignat has a card photo and its cutout under 150 KB, a custom alt text, and the original stays out of public", () => {
  const root = new URL("../public/coaching/", import.meta.url);
  const ignat = medallists.find((m) => m.slug === "ignat-riazanov");
  assert.ok(ignat && ignat.photo !== false);
  assert.equal(ignat.alt, "Ignat, Physcratic coach");
  for (const file of ["medallists/ignat-riazanov.webp", "medallists/ignat-riazanov-cutout.webp"]) {
    const size = statSync(new URL(file, root)).size;
    assert.ok(size > 1000 && size < 150 * 1024, `${file} is ${size} bytes`);
    // A VP8 or VP8X WebP carries its size in the header. Every card is 720 by 900.
    const head = readFileSync(new URL(file, root)).subarray(0, 40);
    assert.equal(head.toString("ascii", 0, 4), "RIFF");
    const x = head.toString("ascii", 12, 16) === "VP8X";
    const width = x ? 1 + head.readUIntLE(24, 3) : head.readUInt16LE(26) & 0x3fff;
    const height = x ? 1 + head.readUIntLE(27, 3) : head.readUInt16LE(28) & 0x3fff;
    assert.deepEqual([width, height], [720, 900], file);
  }
  assert.ok(!existsSync(new URL("ignat-original.png", root)) && !existsSync(new URL("medallists/ignat-original.png", root)));
  assert.ok(existsSync(new URL("../../assets-src/coaching/ignat-original.png", root)), "original kept in assets-src");
});

test("hero headline and controls copy", () => {
  assert.equal(content.hero.titleMain, "Train with Physics Olympiad winners.");
  assert.equal(content.hero.titleSub, "Live online classes taught by IPhO, APhO and EuPhO medallists");
  assert.equal(content.hero.highlight, "IPhO, APhO and EuPhO medallists");
  assert.deepEqual(content.hero.facts.map((f) => `${f.value} ${f.label}`), ["21 coaches", "14 countries", "6 students max per class", "2 hours per live class"]);
  assert.equal(content.coaches.previous, "Previous coaches");
  assert.equal(content.coaches.next, "Next coaches");
  assert.equal(content.coaches.backToSlider, "Back to the slider");
});

test("each highlight is one short phrase found in its own section text", () => {
  const targets: [string, string, string | undefined][] = [
    ["hero", content.hero.titleSub, content.hero.highlight],
    ["coaches", content.coaches.text, content.coaches.highlight],
    ["programs", content.programs.intro, content.programs.highlight],
    ["classFormat", content.classFormat.stretchText, content.classFormat.highlight],
    ["scheduling", content.scheduling.text, content.scheduling.highlight],
    ["path", content.path.steps[1].body, content.path.highlight],
    ["packages", content.packages.pricingText, content.packages.highlight],
  ];
  for (const [section, text, phrase] of targets) {
    assert.ok(phrase && isShortPhrase(phrase), `${section} highlight is short`);
    assert.ok(splitHighlight(text, phrase), `${section} highlight is in its text`);
  }
  const sections = Object.entries(content).filter(([, v]) => v && typeof v === "object" && "highlight" in v).map(([k]) => k);
  assert.deepEqual(sections.sort(), targets.map(([k]) => k).sort());
});

test("the review drops Kak and links the first Arrow", () => {
  const { quote, linkText } = content.reviews;
  assert.ok(!quote.includes("Kak"));
  assert.ok(quote.includes("if I hadn't met Arrow."));
  assert.ok(quote.includes("Thank you so much, Arrow, for being my tutor!"));
  assert.equal(linkText, "Arrow");
  assert.equal(quote.indexOf(linkText), quote.indexOf("Arrow."));
  assert.equal(content.reviews.medal, "Best Theory and Gold medal");
});

test("in-page nav links are plain fragments so the browser scrolls smoothly", () => {
  for (const link of content.nav) assert.ok(link.href.startsWith("#") || link.href === "/problems" || link.href === "/learn", link.href);
});

test("the Phase 2d copy: programs intro, class tiles, guides labels and the new links", () => {
  assert.equal(content.programs.intro, "Three levels take you from your first olympiad to IPhO.");
  assert.equal(content.programs.highlight, "from your first olympiad to IPhO");
  assert.ok(splitHighlight(content.programs.intro, content.programs.highlight));
  assert.deepEqual(content.classFormat.tiles.map((t) => `${t.value} ${t.label}`), ["6 students at most", "2 h a week, live online", "Every class recorded", "Notes homework and worked solutions"]);
  assert.deepEqual(content.classFormat.points, [
    "Up to 6 students at your level, with similar goals",
    "2 hours a week, live online, with a coach matched to your level and language",
    "Olympiad levels focus on olympiad problem-solving, not school physics",
    "Recordings, notes, homework and worked solutions for every class",
    "A WhatsApp group with your coach for questions between classes",
    "Personal feedback after every 4 sessions",
  ]);
  assert.ok(content.classFormat.sources.includes("China") && content.classFormat.sources.includes("IPhO") && content.classFormat.sources.length === 9);
  assert.equal(content.classFormat.topics.length, 10);
  assert.deepEqual([content.guides.title, content.guides.seeAll, content.guides.minutes], ["Free guides", "See all guides", "min read"]);
  assert.ok(content.nav.some((l) => l.href === "/learn" && l.label === "Guides"));
  assert.ok(content.footer.links.some((l) => l.href === "/learn" && l.label === "Free guides"));
});

test("every program has topic chips, and the IB track is the only non-olympiad one", () => {
  for (const item of content.programs.items) assert.ok(Array.isArray(item.covers) && item.covers.length >= 3, item.title);
  assert.deepEqual(content.programs.items.filter((i) => !i.pathway.startsWith("Olympiad")).map((i) => i.pathway), ["IB or A-Level"]);
});

test("packages show sessions and hours, with no price and no popular or recommended label", () => {
  const text = JSON.stringify(content.packages);
  assert.ok(!/[$€£]|\bpopular\b|\brecommended\b|\bbest value\b/i.test(text));
});

test("the coach gallery toggle shows one label, Pause or Play coach slider, and nothing else", () => {
  const source = readFileSync(new URL("../components/coaching/coaching-tutors.tsx", import.meta.url), "utf8");
  const toggle = source.match(/className="coaching-gallery-toggle[\s\S]*?<\/button>/)?.[0] ?? "";
  assert.ok(toggle, "toggle found");
  assert.equal((toggle.match(/coaches\.play : coaches\.pause/g) ?? []).length, 1);
  assert.ok(!/"(Play|Pause)"/.test(toggle), "no second hard-coded label");
  assert.ok(!/aria-label=/.test(toggle), "the visible label is the accessible name");
  assert.deepEqual([content.coaches.pause, content.coaches.play], ["Pause coach slider", "Play coach slider"]);
});

test("the free FAQ lists only live features and no signed-in app link", () => {
  const free = content.faq.items.find((i) => i.question === "Is Physcratic free?");
  assert.ok(free);
  const text = `${free.answer} ${free.link?.href ?? ""}`;
  assert.ok(!/ratings?|contests?|rankings?/i.test(text), text);
  assert.ok(!text.includes("dashboard"), text);
  assert.ok(text.includes("Physcratic Arena") && text.includes("Olympiad archive") && text.includes("guides"));
  assert.ok(text.includes("physcratic.com/problems"));
  assert.ok(/live classes are the paid part/.test(text));
});

test("no coaching link or FAQ answer points at the signed-in app", () => {
  const hits = all.filter(([, s]) => s.includes("/dashboard")).map(([p, s]) => `${p}: ${s}`);
  assert.deepEqual(hits, []);
  assert.ok(content.nav.some((l) => l.href === "/problems" && l.label === "Free practice"));
  assert.ok(content.footer.links.some((l) => l.href === "/problems" && l.label === "Free practice"));
  const cta = readFileSync(new URL("../components/coaching/coaching-final-cta.tsx", import.meta.url), "utf8");
  assert.ok(cta.includes("href={practiceHref} prefetch={false}") && !cta.includes("/dashboard"));
});

test("the guides intro is true for every published guide", () => {
  const { intro } = content.guides;
  if (publishedArticles.some((a) => a.sources.length === 0)) assert.ok(!/source|cited/i.test(intro), intro);
  assert.equal(intro, "Plain guides to physics olympiads and to using Physcratic.");
});

test("the school physics line only speaks for the olympiad levels", () => {
  const line = content.classFormat.points.find((p) => p.includes("school physics"));
  assert.ok(line?.startsWith("Olympiad levels"), line);
});

test("titles and the link preview say medallists and honourable mentions, not IPhO medallists", () => {
  // The title has to fit 60 characters with " | Physcratic" (lib/seo-metadata-guard.test.ts), so it says HMs.
  assert.equal(content.meta.title, "Physics Olympiad Coaching by Medallists and HMs");
  assert.ok(`${content.meta.title} | Physcratic`.length <= 60);
  assert.equal(content.og.tagline, "Physics Olympiad coaching from medallists and honourable mentions");
  assert.equal(content.og.stats, "21 coaches from 14 countries");
  assert.ok(!all.some(([, s]) => /IPhO Medallists|medallist coaches/.test(s)));
});

test("the hero link and the gallery toggle have distinct accessible names", () => {
  assert.equal(content.hero.seeAll, "See all 21 coaches");
  assert.notEqual(content.hero.seeAll, content.coaches.seeAll);
  assert.notEqual(content.hero.seeAll.toLowerCase(), content.coaches.seeAll.toLowerCase());
});

test("Kanishk and Askar each have IPhO entries for 2026 and 2025, newest first, and keep their other medals", () => {
  const records = (slug: string) => medallists.find((m) => m.slug === slug)?.achievements.map((a) => `${a.contest} ${a.year} ${a.medal}`);
  assert.deepEqual(records("kanishk"), ["IPhO 2026 gold", "IPhO 2025 gold", "APhO 2025 silver"]);
  assert.deepEqual(records("askar-abdiev"), ["IPhO 2026 bronze", "IPhO 2025 bronze", "APhO 2025 bronze", "EuPhO 2026 bronze"]);
  assert.ok(!medallists.some((m) => m.achievements.some((a) => a.year.includes("/"))), "no combined years left");
  for (const m of medallists) {
    const keys = m.achievements.map((a) => `${a.contest}-${a.year}`);
    assert.equal(new Set(keys).size, keys.length, `${m.slug} chip keys are unique`);
  }
  assert.equal(coachCount, 21);
  assert.equal(countryCount, 14);
});

test("links to the practice page skip prefetch, so /coaching never loads the problem library bundle", () => {
  assert.equal(practiceHref, "/problems");
  assert.equal(prefetchFor(practiceHref), false);
  assert.equal(prefetchFor("/learn"), undefined);
  for (const file of ["coaching-sections.tsx", "coaching-mobile-menu.tsx"]) {
    const source = readFileSync(new URL(`../components/coaching/${file}`, import.meta.url), "utf8");
    const links = source.match(/<Link [^>]*href=\{link\.href\}[^>]*>/g) ?? [];
    assert.ok(links.length > 0, file);
    for (const link of links) assert.ok(link.includes("prefetch={prefetchFor(link.href)}"), `${file}: ${link}`);
  }
});

test("the sample class links to session 8 on Google Drive and opens it in a new tab with noopener noreferrer", () => {
  assert.equal(sampleClassFullUrl, "https://drive.google.com/file/d/1jCJyWVvp6RqnqZfCZGQo3SsDUVfd5Rnn/view?usp=drive_link");
  const [full] = sampleClassLinks();
  assert.deepEqual(full, { key: "full", href: sampleClassFullUrl, label: "Watch the full session", target: "_blank", rel: "noopener noreferrer" });
  assert.equal(content.sampleClass.note, "Opens in Google Drive in a new tab.");
  const source = readFileSync(new URL("../components/coaching/coaching-sample-class.tsx", import.meta.url), "utf8");
  assert.ok(!source.includes("drive.google.com"), "the URL lives in content.ts, not inline");
  assert.equal((source.match(/<a /g) ?? []).length, (source.match(/target=\{link\.target\} rel=\{link\.rel\}/g) ?? []).length, "every link takes target and rel from the helper");
  assert.ok(!/<(iframe|video|img|Image)\b/.test(source), "the poster loads nothing before a click");
});

test("the 3 minute highlight button is left out while its URL is empty and shown once it is set", () => {
  assert.equal(sampleClassShortClipUrl, "");
  assert.deepEqual(sampleClassLinks().map((link) => link.key), ["full"]);
  assert.deepEqual(sampleClassLinks(sampleClassFullUrl, "   ").map((link) => link.key), ["full"]);
  const withClip = sampleClassLinks(sampleClassFullUrl, "https://drive.google.com/file/d/example/view");
  assert.deepEqual(withClip.map((link) => link.key), ["full", "shortClip"]);
  assert.equal(withClip[1].label, "Watch the 3 minute highlight");
  assert.equal(withClip[1].rel, "noopener noreferrer");
  assert.equal(withClip[1].target, "_blank");
});

test("the sample class sits after how a class works and its button is never a filled orange button", () => {
  const sections = readFileSync(new URL("../components/coaching/coaching-sections.tsx", import.meta.url), "utf8");
  assert.ok(sections.indexOf("<CoachingClassFormat />") < sections.indexOf("<CoachingSampleClass />"));
  assert.ok(sections.indexOf("<CoachingSampleClass />") < sections.indexOf("<CoachingScheduling />"));
  const source = readFileSync(new URL("../components/coaching/coaching-sample-class.tsx", import.meta.url), "utf8");
  for (const match of source.matchAll(/className="(coaching-button[^"]*)"/g)) assert.ok(match[1].includes("coaching-button-secondary"), match[1]);
  assert.ok(ACCENT_BUTTON_SELECTOR.includes(":not(.coaching-button-secondary)"));
});

test("the phone bar hides while another orange button, a heading in its band or the footer is on screen", () => {
  assert.equal(hideMobileCta({ hero: false, footer: false, button: false, heading: false }), false);
  assert.equal(hideMobileCta({ hero: false, footer: false, button: true, heading: false }), true);
  assert.equal(hideMobileCta({ hero: false, footer: false, button: false, heading: true }), true);
  assert.equal(hideMobileCta({ hero: false, footer: true, button: false, heading: false }), true);
  assert.equal(MOBILE_CTA_BAND_PX, 72);
  assert.equal(mobileCtaBandMargin(812), "-740px 0px 0px 0px");
  assert.equal(mobileCtaBandMargin(40), "0px 0px 0px 0px");
});

test("desktop nav links are at least 44px wide without moving", () => {
  const css = readFileSync(new URL("../app/coaching/coaching.module.css", import.meta.url), "utf8");
  const rule = css.match(/\.coaching-nav-link\) \{([^}]*)\}/)?.[1] ?? "";
  assert.match(rule, /min-width: 2\.75rem/);
  const pad = rule.match(/padding-inline: (\d+)px/)?.[1];
  assert.ok(pad && rule.includes(`margin-inline: -${pad}px`), "padding is taken back by an equal negative margin");
  const sections = readFileSync(new URL("../components/coaching/coaching-sections.tsx", import.meta.url), "utf8");
  assert.equal((sections.match(/coaching-nav-link hover:text-foreground"><span className="coaching-link">/g) ?? []).length, 2);
});
