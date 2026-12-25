import assert from "node:assert/strict";
import test from "node:test";
import { findBannedWords, findCopyProblems } from "./copy-rules";
import { latestRelease, releases } from "./changelog";
import { isoDate, parseNote, plainNote } from "./changelog-text";
import { announcesOn, firstVisitKey, hasPhyscraticKey, onFirstVisit, readSeenRelease, seenReleaseKey, shouldAnnounce, visitedKey, writeSeenRelease } from "./changelog-visit";

function store(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
}
const blocked = () => { throw new DOMException("denied", "SecurityError"); };
const latest = latestRelease.id;

test("releases are complete, unique and newest first", () => {
  assert.equal(new Set(releases.map((r) => r.id)).size, releases.length);
  const days = releases.map((r) => isoDate(r.date));
  assert.deepEqual(days, [...days].sort().reverse());
  for (const release of releases) {
    assert.match(release.date, /^\d{2}\/\d{2}\/\d{4}$/);
    assert.ok(!Number.isNaN(Date.parse(isoDate(release.date))), release.date);
    assert.ok(release.title && release.intro && release.items.length && release.outro);
    for (const text of [release.title, release.intro, ...release.items, release.outro]) {
      assert.deepEqual([...findCopyProblems(plainNote(text)), ...findBannedWords(plainNote(text))], [], text);
      assert.doesNotMatch(plainNote(text), /[*[\]]/, `markup that did not parse: ${text}`);
    }
  }
});

test("the first release keeps the owner's words exactly", () => {
  const first = releases.find((r) => r.id === "2026-12-25");
  assert.ok(first);
  assert.equal(first.date, "25/12/2026");
  assert.equal(first.title, "waddup problem solvers 😎");
  assert.equal(plainNote(first.intro), "Merry Christmas and happy new year 🎄 As a lil Christmas gift this year, here's some new stuff:");
  assert.deepEqual(first.items.map(plainNote), [
    "Volume 1 of Physcratic Physics Guides is out now ✨ Click Learn in the sidebar or head over to physcratic.com/learn. We still highly recommend searching for more problems on related topics on your own.",
    "All IPhO, APhO and EuPhO problem archives have answer checkers now, yay! This took a lot of time to do so hope it helps all of you guys",
    "Wayyyyy stronger servers. We've finally hit 1000+ users and y'all took our servers down. How amazing. So we've decided to spend a bit more money on this. Hope you guys contribute and collaborate on more problems :D",
    "Bug fixes in Problem Studio and problem solving, plus several UI tweaks",
    "New Christmas theme! (changeable in Settings)",
    "Upcoming: personal Elo, forums, way better Problem Studio UI",
  ]);
  assert.equal(plainNote(first.outro), "Let's start sharing more problems y'all, it's what this site is for 🔥 Happy problem solving and go get that gold!");
  assert.deepEqual(parseNote(first.items[0]).filter((p) => p.kind !== "text"), [
    { kind: "strong", text: "Volume 1 of Physcratic Physics Guides" },
    { kind: "link", text: "physcratic.com/learn", href: "/learn" },
  ]);
  assert.deepEqual(parseNote(first.items.at(-2)!), [
    { kind: "tree", text: "" },
    { kind: "strong", text: "New Christmas theme!" },
    { kind: "text", text: " (changeable in " },
    { kind: "link", text: "Settings", href: "/settings#appearance-settings" },
    { kind: "text", text: ")" },
  ]);
  assert.ok(parseNote(first.items[1]).some((p) => p.kind === "em" && p.text === "yay!"));
});

test("a link goes to this site or to https only", () => {
  assert.deepEqual(parseNote("[a](/b) c"), [{ kind: "link", text: "a", href: "/b" }, { kind: "text", text: " c" }]);
  assert.deepEqual(parseNote("[a](javascript:x)"), [{ kind: "text", text: "[a](javascript:x)" }]);
});

test("each release shows once: seen stays quiet, unseen and older show", () => {
  const returning = { latest, firstVisit: false, signedIn: false };
  assert.equal(shouldAnnounce({ ...returning, seen: null }), true);
  assert.equal(shouldAnnounce({ ...returning, seen: "an-older-release" }), true);
  assert.equal(shouldAnnounce({ ...returning, seen: latest }), false);
  assert.equal(shouldAnnounce({ ...returning, seen: latest, signedIn: true }), false);
  const local = store();
  assert.equal(readSeenRelease(() => local), null);
  assert.equal(writeSeenRelease(latest, () => local), true);
  assert.equal(local.getItem(seenReleaseKey), latest);
  assert.equal(readSeenRelease(() => local), latest);
});

test("blocked storage never throws and never shows, because it could not be remembered", () => {
  assert.equal(readSeenRelease(blocked), undefined);
  assert.equal(writeSeenRelease(latest, blocked), false);
  assert.equal(hasPhyscraticKey(blocked), false);
  assert.equal(onFirstVisit(blocked, blocked), true);
  assert.equal(shouldAnnounce({ latest, seen: undefined, firstVisit: false, signedIn: true }), false);
});

test("a returning visitor has any Physcratic key or is signed in", () => {
  for (const key of ["theme", "physcratic-colour", "physcratic-effects", "physcratic.solved.v1", "physcratic.tour.welcome.v1", "physcratic:profile-setup:v1:u", seenReleaseKey]) {
    assert.equal(hasPhyscraticKey(() => store({ [key]: "x" })), true, key);
    assert.equal(onFirstVisit(() => store({ [key]: "x" }), () => store()), false, key);
  }
  assert.equal(hasPhyscraticKey(() => store({ "someone-else": "x" })), false);
  assert.equal(shouldAnnounce({ latest, seen: null, firstVisit: true, signedIn: true }), true);
  assert.equal(shouldAnnounce({ latest, seen: null, firstVisit: true, signedIn: false }), false);
});

test("the first visit stays the first visit on every page of that tab, and the next visit is a return", () => {
  const local = store(), tab = store();
  assert.equal(onFirstVisit(() => local, () => tab), true);
  assert.equal(tab.getItem(firstVisitKey), "1");
  assert.equal(local.getItem(visitedKey), "1");
  assert.equal(onFirstVisit(() => local, () => tab), true);
  assert.equal(onFirstVisit(() => local, () => store()), false);
});

test("a failed tab marker cannot turn page two into a return visit", () => {
  for (const session of [blocked, () => ({ getItem: blocked, setItem: blocked }), () => ({ getItem: () => null, setItem: blocked })]) {
    const local = store();
    for (let page = 1; page <= 2; page++) {
      const firstVisit = onFirstVisit(() => local, session);
      assert.equal(shouldAnnounce({ latest, seen: null, firstVisit, signedIn: false }), false, `page ${page}`);
    }
    assert.equal(local.getItem(visitedKey), null);
    // Once tab storage works, the first tab stays quiet and the next one can show the release.
    assert.equal(onFirstVisit(() => local, () => store()), true);
    assert.equal(onFirstVisit(() => local, () => store()), false);
  }
});

test("it opens on the Lobby, Learn and problem lists only", () => {
  const on = (url: string) => { const { pathname, searchParams } = new URL(url, "http://x"); return announcesOn(pathname, searchParams); };
  for (const url of ["/", "/dashboard", "/dashboard?view=overview", "/dashboard?view=problems&topic=Mechanics", "/learn", "/problems", "/problems?collection=arena", "/problems/archive", "/problems/topics/mechanics"])
    assert.equal(on(url), true, url);
  for (const url of [
    "/dashboard/problems/arena-a-lamp-under-a-raft", "/dashboard/authored/1", "/dashboard?view=problems&collection=pilot&exercise=x", "/problems?collection=pilot&exercise=x",
    "/dashboard/author", "/dashboard/author?draft=1", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/email-change",
    "/dashboard?view=contests", "/dashboard?view=rankings", "/dashboard/contests/1", "/settings", "/learn/some-guide", "/guides", "/coaching", "/changelog", "/problems/topics/a/b",
  ]) assert.equal(on(url), false, url);
});
