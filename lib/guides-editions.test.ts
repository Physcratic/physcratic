import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  EDITIONS,
  GUIDES_DESCRIPTION,
  GUIDES_TITLE,
  GUIDES_NAME,
  availableEditions,
  coverageSentence,
  editionDescription,
  editionIndexable,
  editionPageTitle,
  findAvailableEdition,
  findEdition,
  firstAvailableEdition,
  topicsInSentence,
  volumeLabel,
  formatBytes,
  formatGuideDate,
  guideEditions,
  nextEdition,
  statusText,
  type AvailableEdition,
  type GuideEdition,
} from "./guides/editions";
import { FIXTURE_FLAG, fixtureEdition, guidesFixtureEnabled } from "./guides/fixture";
import { GUIDES_CREDIT } from "./guides/credits";
import { GUIDE_SLUG_MOVES, guideRedirects } from "./guides/redirects";
import { chapterAt, clampPage, pageFromHash, parsePageInput } from "./pdf-reader";

const root = process.cwd();
const TEMPLATE = " | Physcratic";
const BANNED = /[\u2014\u2013;\u00b7\u2022\u2027\u2219]/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE_NAME = /^[A-Za-z0-9 ._-]+$/;
const OWNER_TITLES = [
  "Mathematical Prerequisites",
  "Mechanics I",
  "Mechanics II",
  "Oscillations and Waves",
  "Electricity and Magnetism",
  "Thermodynamics",
  "Optics",
  "Relativity and Modern Physics",
  "Experimental Physics",
];

/** Public files of real editions are under public/. The fixture's live only under tests/fixtures. */
function fileFor(edition: AvailableEdition, path: string): string {
  return edition === fixtureEdition ? join(root, "tests/fixtures", path) : join(root, "public", path);
}

function visibleStrings(edition: GuideEdition): string[] {
  const strings = [edition.title, edition.topics, editionPageTitle(edition), editionDescription(edition), coverageSentence(edition)];
  if (edition.status === "available") {
    strings.push(edition.version, edition.summary, edition.audience, edition.cover.alt, ...edition.prerequisites, ...edition.chapters.map((c) => c.title));
  }
  return strings;
}

function pdfPages(file: string): number {
  const info = execFileSync("pdfinfo", [file], { encoding: "utf8" });
  return Number(/^Pages:\s+(\d+)/m.exec(info)?.[1]);
}

const hasPdfinfo = (() => { try { execFileSync("pdfinfo", ["-v"], { stdio: "pipe" }); return true; } catch { return false; } })();

function checkRecord(edition: GuideEdition) {
  assert.ok(Number.isInteger(edition.number) && edition.number >= 1, `${edition.slug}: number`);
  assert.match(edition.slug, SLUG, `${edition.slug}: slug is lower case with hyphens`);
  assert.ok((editionPageTitle(edition) + TEMPLATE).length < 60, `${edition.slug}: page title under 60`);
  assert.equal(editionPageTitle(edition), `${edition.title}, Volume ${edition.number}`);
  assert.ok(editionDescription(edition).length < 155, `${edition.slug}: description under 155`);
  assert.ok(edition.topics.length > 0, `${edition.slug}: topics`);
  for (const text of visibleStrings(edition)) assert.doesNotMatch(text, BANNED, `${edition.slug}: banned punctuation in "${text}"`);
  if (edition.status !== "available") {
    const basics = ["number", "slug", "status", "title", "topics"];
    assert.deepEqual(Object.keys(edition).filter((key) => key !== "inReview").sort(), basics, `${edition.slug}: coming soon holds only its basics`);
    assert.ok(edition.inReview === undefined || edition.inReview === true, `${edition.slug}: inReview is true or left out`);
    return;
  }
  assert.match(edition.version, /^v\d+\.\d+$/, `${edition.slug}: version`);
  assert.match(edition.updated, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!Number.isNaN(Date.parse(edition.updated)));
  assert.ok(edition.summary.length > 0 && edition.summary.length < 155, `${edition.slug}: summary under 155`);
  assert.ok(edition.audience.length > 0 && !edition.audience.includes("\n"), `${edition.slug}: one line audience`);
  const name = edition.pdf.split("/").pop() ?? "";
  assert.ok(edition.pdf.startsWith(`/guides/${edition.slug}/`), `${edition.slug}: PDF under /guides/<slug>/`);
  assert.match(name, FILE_NAME, `${edition.slug}: PDF file name characters`);
  assert.ok(name.endsWith(`-${edition.version}.pdf`), `${edition.slug}: PDF name ends with the version`);
  assert.equal(edition.cover.src, `/guides/${edition.slug}/cover.webp`);
  assert.equal(edition.cover.width, 1280);
  assert.ok(edition.cover.alt.split(/\s+/).length >= 6, `${edition.slug}: cover alt says what it shows`);
  let last = 0;
  for (const chapter of edition.chapters) {
    assert.ok(chapter.page > last && chapter.page <= edition.pages, `${edition.slug}: chapters in page order inside the PDF`);
    last = chapter.page;
  }
  const pdf = fileFor(edition, edition.pdf);
  assert.ok(existsSync(pdf), `${edition.slug}: PDF exists at ${pdf}`);
  assert.equal(statSync(pdf).size, edition.bytes, `${edition.slug}: recorded size matches the file`);
  assert.equal(readFileSync(pdf).subarray(0, 5).toString("latin1"), "%PDF-");
  if (hasPdfinfo) assert.equal(pdfPages(pdf), edition.pages, `${edition.slug}: recorded pages match the file`);
  const cover = fileFor(edition, edition.cover.src);
  assert.ok(existsSync(cover), `${edition.slug}: cover exists`);
  assert.ok(statSync(cover).size < 200_000, `${edition.slug}: cover under 200 KB`);
  assert.equal(readFileSync(cover).subarray(8, 12).toString("latin1"), "WEBP");
}

test("the nine owner volumes, in order, with the owner's titles, slugs and topic lines", () => {
  assert.deepEqual(EDITIONS.map((e) => e.title), OWNER_TITLES);
  assert.deepEqual(EDITIONS.map((e) => e.number), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(EDITIONS.map((e) => e.slug), [
    "mathematical-prerequisites", "mechanics-i", "mechanics-ii", "oscillations-and-waves", "electricity-and-magnetism",
    "thermodynamics", "optics", "relativity-and-modern-physics", "experimental-physics",
  ]);
  assert.equal(new Set(EDITIONS.map((e) => e.slug)).size, EDITIONS.length);
  assert.deepEqual(EDITIONS.map((e) => e.topics), [
    "Calculus, vectors, geometry, approximations, complex numbers, differential equations, vector calculus",
    "Kinematics, Newton's laws, constraints, statics, energy, momentum, collisions, rigid bodies, rolling",
    "Gravitation, orbital mechanics, non-inertial frames, drag, variable mass, elasticity, fluids, spatial rotation, Lagrangian mechanics",
    "SHM, small oscillations, damping, driving, resonance, coupled oscillators, normal modes, waves, dispersion",
    "Electrostatics, capacitors, DC circuits, magnetostatics, induction, AC circuits, electromagnetic fields",
    "Kinetic theory, thermodynamic laws, processes, heat engines, entropy, phase transitions, elementary statistical physics",
    "Geometrical optics, optical instruments, interference, diffraction, polarization",
    "Special relativity, quantum mechanics, atomic physics, nuclear and particle physics",
    "Measurement, instruments, uncertainty, statistics, graphical analysis, regression, experimental design",
  ]);
  assert.deepEqual(EDITIONS.map(statusText), ["Available", "Available", "In review", ...Array(6).fill("Coming soon")]);
});

test("Volume 2 is Mechanics I as the owner sent it", () => {
  const volume = findAvailableEdition("mechanics-i", {});
  assert.ok(volume);
  assert.equal(volume.number, 2);
  assert.equal(volume.version, "v1.0");
  assert.equal(volume.updated, "2026-12-29");
  assert.equal(volume.pages, 86);
  assert.equal(volume.bytes, 910404);
  assert.equal(volume.pdf, "/guides/mechanics-i/physcratic-physics-guides-volume-2-mechanics-i-v1.0.pdf");
  assert.deepEqual(volume.prerequisites, ["School algebra and geometry", "Volume 1 as a reference for calculus and vectors"]);
  assert.deepEqual(volume.chapters.map((c) => [c.title, c.page]), [
    ["Kinematics", 5], ["Newton's Laws", 14], ["Constraints and Connected Systems", 23], ["Equilibrium and Statics", 31],
    ["Work, Energy and Power", 39], ["Momentum and Collisions", 48], ["Rigid-Body Kinematics and Moment of Inertia", 57],
    ["Rotational Dynamics and Angular Momentum", 65], ["Rolling and Combined Motion", 73], ["Mixed Mechanics Problems", 82],
  ]);
});

test("a moved volume slug redirects for good to a volume that has a page, and no live slug is moved", () => {
  assert.deepEqual(guideRedirects(), [{ source: "/guides/classical-mechanics", destination: "/guides/mechanics-i", permanent: true }]);
  for (const [from, to] of Object.entries(GUIDE_SLUG_MOVES)) {
    assert.equal(findEdition(from, {}), undefined, `${from} has no page of its own`);
    assert.ok(findEdition(to, {}), `${to} has a page`);
  }
});

test("every production record is valid", () => {
  for (const edition of EDITIONS) checkRecord(edition);
});

// Expectations come from EDITIONS, so publishing an edition changes only lib/guides/editions.ts and its files.
const productionAvailable = EDITIONS.filter((e): e is AvailableEdition => e.status === "available");
const productionComingSoon = EDITIONS.filter((e) => e.status === "coming-soon");

test("production shows exactly the editions in the data, with no fixture", () => {
  assert.deepEqual(guideEditions({}), EDITIONS);
  assert.deepEqual(availableEditions({}).map((e) => e.slug), productionAvailable.map((e) => e.slug));
  for (const edition of productionAvailable) assert.equal(findAvailableEdition(edition.slug, {}), edition);
  for (const edition of productionComingSoon) assert.equal(findAvailableEdition(edition.slug, {}), undefined, `${edition.slug} is not available`);
  for (const edition of EDITIONS) assert.equal(findEdition(edition.slug, {}), edition, `${edition.slug} has a page`);
  assert.equal(findEdition(fixtureEdition.slug, {}), undefined);
  assert.equal(findEdition("no-such-edition", {}), undefined);
  assert.equal(firstAvailableEdition({}), productionAvailable[0]);
  assert.equal(findAvailableEdition(fixtureEdition.slug, {}), undefined);
  assert.equal(findAvailableEdition("no-such-edition", {}), undefined);
  assert.equal(nextEdition({}), productionComingSoon[0]);
});

test("only an available volume is indexable, and a coming soon preview says what it covers from its topics alone", () => {
  for (const edition of productionAvailable) assert.equal(editionIndexable(edition), true);
  for (const edition of productionComingSoon) {
    assert.equal(editionIndexable(edition), false, `${edition.slug} is noindex`);
    assert.equal(editionDescription(edition), coverageSentence(edition));
    const named = `Volume ${edition.number}, ${edition.title}, covers `;
    assert.ok(coverageSentence(edition).startsWith(named) || (named.length + edition.topics.length + 1 >= 155 && coverageSentence(edition).startsWith(`Volume ${edition.number} covers `)), edition.slug);
    assert.ok(coverageSentence(edition).toLowerCase().includes(edition.topics.toLowerCase()));
  }
  assert.equal(topicsInSentence("Kinematics, statics"), "kinematics, statics");
  assert.equal(topicsInSentence("SHM, damping"), "SHM, damping");
  assert.equal(volumeLabel({ number: 3 }), "Volume 3");
});

test("the fixture joins only a flagged build off Vercel", () => {
  assert.equal(guidesFixtureEnabled({}), false);
  assert.equal(guidesFixtureEnabled({ [FIXTURE_FLAG]: "true" }), false);
  assert.equal(guidesFixtureEnabled({ [FIXTURE_FLAG]: "1", VERCEL: "1" }), false);
  assert.equal(guidesFixtureEnabled({ [FIXTURE_FLAG]: "1", VERCEL_ENV: "production" }), false);
  assert.equal(guidesFixtureEnabled({ [FIXTURE_FLAG]: "1", VERCEL_ENV: "preview" }), false);
  const env = { [FIXTURE_FLAG]: "1" };
  assert.deepEqual(availableEditions(env).map((e) => e.slug), [...productionAvailable.map((e) => e.slug), fixtureEdition.slug]);
  assert.deepEqual(guideEditions(env), [...EDITIONS, fixtureEdition]);
  assert.ok(!EDITIONS.some((e) => e.slug === fixtureEdition.slug || e.number === fixtureEdition.number), "the fixture never collides with a real edition");
});

test("the fixture record is valid and matches its 150 page PDF and cover", () => {
  checkRecord(fixtureEdition);
  assert.equal(fixtureEdition.pages, 150);
  assert.ok(!existsSync(join(root, "public/guides/fixture-edition")), "the fixture is never under public");
});

test("hub copy fits search limits, uses the series name and has no banned punctuation", () => {
  assert.equal(GUIDES_NAME, "Physcratic Physics Guides");
  assert.ok(GUIDES_TITLE.startsWith(GUIDES_NAME));
  for (const text of [GUIDES_TITLE, GUIDES_DESCRIPTION]) assert.doesNotMatch(text, /\bEditions?\b|\beditions?\b/);
  assert.ok((GUIDES_TITLE + TEMPLATE).length < 60);
  assert.ok(GUIDES_DESCRIPTION.length < 155);
  for (const text of [GUIDES_TITLE, GUIDES_DESCRIPTION]) assert.doesNotMatch(text, BANNED);
});

test("the Learn hub leads with the series in its title and description, and has no olympiad disclaimer", () => {
  const source = readFileSync(join(root, "app/learn/page.tsx"), "utf8");
  const title = /const TITLE = "([^"]+)"/.exec(source)?.[1] ?? "";
  const description = /const DESCRIPTION =\s*"([^"]+)"/.exec(source)?.[1] ?? "";
  assert.ok(title && description);
  assert.doesNotMatch(`${title} ${description}`, /Physcratic guides/);
  assert.ok(description.startsWith("Physcratic Physics Guides"));
  assert.doesNotMatch(source, /Physcratic does not run these olympiads/);
  assert.ok((title + TEMPLATE).length < 60);
  assert.ok(description.length < 155);
  for (const text of [title, description]) assert.doesNotMatch(text, BANNED);
});

// Page and reader copy is scanned by lib/copy-rules.test.ts, which covers every JSX text and string in app/ and components/.

test("the series credit is the owner's text, links to the coaches and has no banned punctuation", () => {
  assert.equal(GUIDES_CREDIT.text, "Written with contributions from International Physics Olympiad (IPhO) medallists of team Physcratic.");
  assert.deepEqual(GUIDES_CREDIT.link, { label: "Meet the coaches", href: "/coaching#tutors" });
  for (const text of [GUIDES_CREDIT.text, GUIDES_CREDIT.link.label]) assert.doesNotMatch(text, BANNED);
  // The anchor the link lands on.
  assert.match(readFileSync(join(root, "components/coaching/coaching-tutors.tsx"), "utf8"), /id="tutors"/);
});

test("formatting helpers", () => {
  assert.equal(formatBytes(235951), "236 KB");
  assert.equal(formatBytes(4_200_000), "4.2 MB");
  assert.equal(formatBytes(10), "1 KB");
  assert.equal(formatGuideDate("2026-12-21"), "21 December 2026");
});

test("reader page logic", () => {
  assert.equal(clampPage(0, 150), 1);
  assert.equal(clampPage(151, 150), 150);
  assert.equal(clampPage(7.9, 150), 7);
  assert.equal(clampPage(500, null), 500);
  assert.equal(clampPage(Number.NaN, 10), 1);
  assert.equal(parsePageInput(" 137 ", 150), 137);
  assert.equal(parsePageInput("151", 150), null);
  assert.equal(parsePageInput("0", 150), null);
  assert.equal(parsePageInput("1e2", 150), null);
  assert.equal(parsePageInput("-3", 150), null);
  assert.equal(parsePageInput("", 150), null);
  assert.equal(parsePageInput("42", null), 42);
  assert.equal(pageFromHash("#page=12"), 12);
  assert.equal(pageFromHash("#page=0"), null);
  assert.equal(pageFromHash("#chapters"), null);
  const chapters = [{ page: 3 }, { page: 12 }, { page: 30 }];
  assert.equal(chapterAt(chapters, 1), null);
  assert.equal(chapterAt(chapters, 3), 0);
  assert.equal(chapterAt(chapters, 29), 1);
  assert.equal(chapterAt(chapters, 150), 2);
});

test("guides discovery lists the hub and every available volume in the sitemap routes and both llms files", async () => {
  const { indexableRoutes } = await import("./seo/public-routes");
  const { llmsIndex, llmsFull } = await import("./seo/llms");
  const paths = new Set(indexableRoutes.map((route) => route.path));
  const index = llmsIndex("https://example.test");
  const full = llmsFull("https://example.test");
  assert.ok(paths.has("/guides"));
  assert.ok(availableEditions().length >= 1);
  for (const edition of availableEditions()) {
    assert.ok(paths.has(`/guides/${edition.slug}`), edition.slug);
    assert.ok(index.includes(`https://example.test/guides/${edition.slug})`), `index ${edition.slug}`);
    assert.ok(full.includes(`https://example.test/guides/${edition.slug})`), `full ${edition.slug}`);
  }
  assert.ok(index.includes("https://example.test/guides)") && full.includes("https://example.test/guides)"));
});

test("guides discovery leaves every coming soon volume out of the sitemap routes and both llms files", async () => {
  const { publicRoutes } = await import("./seo/public-routes");
  const { llmsIndex, llmsFull } = await import("./seo/llms");
  const soon = EDITIONS.filter((edition) => edition.status === "coming-soon");
  assert.ok(soon.length > 0);
  for (const edition of soon) {
    assert.ok(!publicRoutes.some((route) => route.path === `/guides/${edition.slug}`), edition.slug);
    assert.ok(!llmsIndex("https://example.test").includes(`/guides/${edition.slug}`));
    assert.ok(!llmsFull("https://example.test").includes(`/guides/${edition.slug}`));
  }
});
