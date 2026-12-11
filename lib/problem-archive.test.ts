import assert from "node:assert/strict";
import test from "node:test";
import { apho2017OwnerRatings, aphoA2OwnerRatings, archiveA1RatingUpdates, beginnerOwnerRatings, beginnerOwnerRatingSource, euphoA3OwnerRatings, f2OwnerRatings, f2OwnerRatingSource, iphoA1OwnerRatings, ownerRatings, ownerRatingSource } from "./owner-ratings";
import { readFileSync } from "node:fs";
import { beginnerOwnerRatingSource as beginnerSource, getArchiveStats, getEstimatedProblemElo, matchesEstimatedDifficulty } from "./problem-archive";
import arena from "./arena/index.json";
import { source09 } from "./arena/source-09";
import { source10 } from "./arena/source-10";
import { source11 } from "./arena/source-11";
import { source12 } from "./arena/source-12";
import { catalogProblems } from "./corpus-catalog";
import { corpusProblems } from "./corpus-pilot";
import { problems, topics, viewTitles } from "./physics";
import { maxRating, ratingBand, ratingBands } from "./rating-bands"
import difficultyReview from "../docs/engineering/problem-difficulty-review.json"

const now = Date.parse("2026-10-28T12:00:00Z");

test("archive statistics count the full collection without inventing missing dates", () => {
  assert.deepEqual(getArchiveStats(problems, now), {
    total: problems.length,
    addedLast24Hours: null,
  });
});

test("rolling 24-hour count excludes old dates, the cutoff, and future additions", () => {
  const dates = [
    "2026-10-27T11:59:59Z",
    "2026-10-27T12:00:00Z",
    "2026-10-27T12:00:01Z",
    "2026-10-28T12:00:00Z",
    "2026-10-28T12:00:01Z",
  ];
  assert.deepEqual(getArchiveStats(dates.map((addedAt) => ({ addedAt })), now), {
    total: 5,
    addedLast24Hours: 2,
  });
});

test("a missing or invalid addition date makes the daily count unavailable", () => {
  assert.equal(getArchiveStats([{ addedAt: "invalid" }], now).addedLast24Hours, null);
  assert.equal(getArchiveStats([{ addedAt: "2026-10-28T11:00:00Z" }, {}], now).addedLast24Hours, null);
  assert.deepEqual(getArchiveStats([], now), { total: 0, addedLast24Hours: 0 });
});

// The beginner Arena set F1 was added on 14 November 2026, after the difficulty review. Its ratings are the owner's,
// set on 15 November 2026, so each has an owner rating and no ledger entry. These 15 ratings are fixed.
const f1Ratings: Readonly<Record<string, number>> = {
  "arena-cat-on-a-plank": 500, "arena-a-lamp-under-a-raft": 600, "arena-two-sleds-one-rope": 600, "arena-ice-in-the-flask": 650,
  "arena-the-loading-voltmeter": 700, "arena-round-the-funnel": 700, "arena-two-isotopes-one-sample": 700,
  "arena-the-magnetic-slab": 800, "arena-the-unknown-pipe": 800, "arena-the-rectangular-cycle": 800,
  "arena-two-colours-one-cathode": 850, "arena-rough-ramp-smooth-ramp": 850, "arena-walking-past-two-speakers": 900,
  "arena-two-charges-head-on": 950, "arena-hosing-the-wall": 1000,
}
const beginnerSet = new Set(Object.keys(f1Ratings));
// Every original Physcratic problem, F1 and every later batch, comes from the original flag. Originals were all
// written after the difficulty review, so none has a ledger entry, and each may be rated from 500 to 1300.
const originalSet = new Set(arena.problems.filter((problem) => "original" in problem && problem.original).map((problem) => problem.id));
const originalMin = 500
const originalMax = 1300

test("every Arena, archive and guided problem has an explicit editorial difficulty estimate", () => {
  const entries = [...arena.problems, ...catalogProblems, ...corpusProblems];
  assert.equal(new Set(entries.map((problem) => problem.id)).size, arena.problems.length + catalogProblems.length)
  const estimates = entries.map((problem) => {
    const elo = getEstimatedProblemElo(problem.id);
    // An original Arena problem is rated 500 to 1300. Every imported or older problem is 800 or more.
    if (originalSet.has(problem.id)) assert.ok(Number.isInteger(elo) && elo >= originalMin && elo <= originalMax, problem.id);
    else assert.ok(Number.isInteger(elo) && elo >= 800 && elo <= maxRating, problem.id);
    // Originals may use steps of 25 (owner decision, 7 December 2026). The exact owner ratings for archive problems
    // (IPhO A1, archive A1 updates, APhO A2, EuPhO A3) are checked exactly. Every other problem keeps steps of 50.
    const exactArchiveOwnerRating = iphoA1OwnerRatings[problem.id] ?? archiveA1RatingUpdates[problem.id] ?? aphoA2OwnerRatings[problem.id] ?? euphoA3OwnerRatings[problem.id];
    if (exactArchiveOwnerRating !== undefined) assert.equal(elo, exactArchiveOwnerRating, problem.id);
    else assert.equal(elo % (originalSet.has(problem.id) ? 25 : 50), 0, problem.id);
    assert.ok(matchesEstimatedDifficulty(problem.id, ratingBand(elo).id));
    assert.ok(matchesEstimatedDifficulty(problem.id, "all"));
    assert.equal(matchesEstimatedDifficulty(problem.id, "unrated"), false);
    return elo;
  });
  assert.ok(new Set(estimates).size > 15);
  assert.equal(getEstimatedProblemElo("arena-mind-the-gap"), 1350);
  assert.equal(getEstimatedProblemElo("arena-the-cosmic-kitchen"), 2200);
  assert.throws(() => getEstimatedProblemElo("unknown-problem"), /Missing editorial difficulty estimate/);
  for (const problem of corpusProblems) {
    const archiveProblem = catalogProblems.find((entry) => entry.id === problem.id)!;
    assert.equal(getEstimatedProblemElo(problem.id), getEstimatedProblemElo(archiveProblem.id));
  }
});

test("topic navigation and records share the updated taxonomy", () => {
  assert.equal(viewTitles.problems, "Problems");
  for (const name of ["Electromagnetism", "Optics", "Modern"]) {
    assert.ok(topics.some((topic) => topic.name === name));
  }
  for (const problem of problems) {
    assert.ok(topics.some((topic) => topic.name === problem.topic));
  }
  assert.equal(problems.filter((problem) => problem.topic === "Electromagnetism").length, 3);
});

test("difficulty review covers exactly the imported and original identities", () => {
  const importedIds = new Set(catalogProblems.filter((p) => p.year < 2026).map((problem) => problem.id))
  const originalIds = new Set(arena.problems.map((problem) => problem.id))
  assert.equal(importedIds.size, catalogProblems.filter((p) => p.year < 2026).length)
  assert.equal(originalIds.size, arena.count)
  assert.equal(beginnerSet.size, 15)
  assert.ok(originalSet.size >= beginnerSet.size)
  for (const id of beginnerSet) {
    assert.ok(originalSet.has(id), id)
    assert.ok(id in ownerRatings, id)
    assert.ok(getEstimatedProblemElo(id) >= 500 && getEstimatedProblemElo(id) <= 1000, id)
  }
  for (const id of originalSet) {
    assert.ok(!difficultyReview.problems.some((problem) => problem.id === id), id)
    assert.ok(getEstimatedProblemElo(id) >= originalMin && getEstimatedProblemElo(id) <= originalMax, id)
  }
  assert.ok([...originalIds].every((id) => !importedIds.has(id)))
  // Archive expansions after the calibration review have owner-set ratings and no ledger entry.
  const addedAfterReview = [...importedIds].filter((id) => !difficultyReview.problems.some((problem) => problem.id === id))
  for (const id of addedAfterReview) assert.ok(id in ownerRatings, id)
  const expectedIds = [...importedIds, ...originalIds].filter((id) => !addedAfterReview.includes(id) && !originalSet.has(id)).sort()
  assert.deepEqual(difficultyReview.problems.map((problem) => problem.id).sort(), expectedIds)
  for (const problem of difficultyReview.problems) {
    assert.equal(getEstimatedProblemElo(problem.id), ownerRatings[problem.id] ?? problem.proposed, problem.id)
    assert.ok(problem.assessment.length > 0, problem.id)
    for (const value of [problem.old, problem.proposed]) {
      assert.ok(Number.isInteger(value) && value >= 800 && value <= 3000, problem.id)
      assert.equal(value % 50, 0, problem.id)
    }
  }
})

test("editorial estimates match exactly one current band and retain legacy filter ranges", () => {
  for (const problem of [...arena.problems, ...catalogProblems, ...corpusProblems]) {
    const estimate = getEstimatedProblemElo(problem.id)
    const expectedBand = ratingBand(estimate)
    for (const band of ratingBands) {
      assert.equal(matchesEstimatedDifficulty(problem.id, band.id), band.id === expectedBand.id, problem.id)
    }
    for (const [filter, min, max] of [
      ["under-1200", 0, 1200],
      ["1200-1599", 1200, 1600],
      ["1600-plus", 1600, Infinity],
    ] as const) {
      assert.equal(matchesEstimatedDifficulty(problem.id, filter), estimate >= min && estimate < max, problem.id)
    }
  }
})

test("source-reviewed anchors and relative difficulty reflect independent construction", () => {
  for (const [id, expected] of [
    ["apho-2019-t3", 2950],
    ["apho-2023-t2", 2950],
    ["apho-2021-t2", 2900],
    ["apho-2021-t3", 2900],
    ["apho-2024-t3", 2300],
    ["apho-2025-t1", 2300],
    ["ipho-2025-t1", 2200],
  ] as const) {
    // The owner's own rating replaces the calibrated value, so only the other anchors are checked here.
    if (id in ownerRatings) continue
    assert.equal(getEstimatedProblemElo(id), expected, id)
  }
  for (const [harder, easier] of [
    ["apho-2019-t3", "apho-2017-t1"],
    ["apho-2021-t2", "apho-2019-t2"],
    ["eupho-2023-t3", "apho-2025-t1"],
    ["eupho-2022-t3", "ipho-2025-t1"],
    ["arena-a-grin-and-a-wiggle", "arena-the-bending-beam-riddle"],
    ["arena-the-bending-beam-riddle", "arena-an-atom-with-stage-fright"],
    ["ipho-2025-t1", "apho-2022-t1"],
    ["arena-the-dodecahedron-conspiracy", "arena-mind-the-gap"],
  ]) {
    if (harder in ownerRatings || easier in ownerRatings) continue
    assert.ok(getEstimatedProblemElo(harder) > getEstimatedProblemElo(easier), `${harder} > ${easier}`)
  }
})

test("the owner's ratings for the 15 beginner Arena problems, set on 15 November 2026, replace the author's targets", () => {
  assert.equal(beginnerOwnerRatingSource, "owner-set, 15 November 2026")
  assert.equal(beginnerSource, beginnerOwnerRatingSource)
  assert.deepEqual(beginnerOwnerRatings, f1Ratings)
  // Exactly the 15 F1 originals, each in the catalogue with the original flag and the F1 date, rated once by the
  // owner and no longer by a calibrated target.
  const f1Dated = arena.problems.filter((problem) => problem.importedOn === "2026-11-14" && "original" in problem && problem.original)
  assert.deepEqual(Object.keys(beginnerOwnerRatings).sort(), f1Dated.map((problem) => problem.id).sort())
  for (const [id, rating] of Object.entries(beginnerOwnerRatings)) assert.equal(getEstimatedProblemElo(id), rating, id)
  // The 14 November ratings keep their own source.
  assert.equal(ownerRatingSource, "owner-set, 14 November 2026")
  assert.ok(Object.keys(beginnerOwnerRatings).every((id) => !readFileSync("lib/problem-archive.ts", "utf8").includes(`"${id}"`)))
})

test("owner-set ratings are exactly the owner's file, with their source, and change no other problem", () => {
  const file = JSON.parse(readFileSync("assets-src/archive-imports/owner-ratings-2026-11-14.json", "utf8")) as { ratings: Record<string, number> }
  assert.equal(ownerRatingSource, "owner-set, 14 November 2026")
  assert.equal(Object.keys(file.ratings).length, 60)
  // The owner's twelve Arena ratings of 14 November 2026 sit after the 60 archive ratings.
  const arenaRatings = {
    "arena-a-grin-and-a-wiggle": 2000, "arena-an-atom-with-stage-fright": 1700, "arena-the-bending-beam-riddle": 1900,
    "arena-the-bubble-treaty": 1550, "arena-the-capacitors-missing-energy": 2000, "arena-the-clock-in-the-racing-mirror": 1950,
    "arena-the-cosmic-kitchen": 2200, "arena-the-five-fold-collision": 1650, "arena-the-gas-with-elbows": 2100,
    "arena-the-quantum-escape-room": 1950, "arena-the-string-that-answered-back": 1750, "arena-the-three-way-wave-split": 1550,
  }
  assert.deepEqual(ownerRatings, { ...file.ratings, ...arenaRatings, ...beginnerOwnerRatings, ...apho2017OwnerRatings, ...iphoA1OwnerRatings, ...archiveA1RatingUpdates, ...f2OwnerRatings, ...aphoA2OwnerRatings, ...euphoA3OwnerRatings })
  for (const [id, rating] of Object.entries({ ...file.ratings, ...arenaRatings, ...beginnerOwnerRatings, ...apho2017OwnerRatings, ...iphoA1OwnerRatings, ...archiveA1RatingUpdates, ...f2OwnerRatings, ...aphoA2OwnerRatings, ...euphoA3OwnerRatings })) assert.equal(getEstimatedProblemElo(id), rating, id)
  assert.equal(Object.keys(arenaRatings).filter((id) => !arena.problems.some((problem) => problem.id === id)).length, 0)
  const reviewed = new Map(difficultyReview.problems.map((problem) => [problem.id, problem.proposed]))
  for (const problem of [...arena.problems, ...catalogProblems].filter((entry) => !(entry.id in ownerRatings))) {
    const expected = reviewed.get(problem.id)
    if (expected !== undefined) assert.equal(getEstimatedProblemElo(problem.id), expected, problem.id)
  }
})

test("the owner's APhO 2017 ratings override only those three archive estimates", () => {
  assert.deepEqual(apho2017OwnerRatings, {
    "apho-2017-t1": 3000,
    "apho-2017-t2": 2600,
    "apho-2017-t3": 3000,
  })
  for (const [id, rating] of Object.entries(apho2017OwnerRatings)) {
    assert.ok(catalogProblems.some((problem) => problem.id === id), id)
    assert.equal(getEstimatedProblemElo(id), rating, id)
  }
  assert.equal(ratingBand(getEstimatedProblemElo("apho-2017-t1")).id, "mastery")
  assert.equal(ratingBand(getEstimatedProblemElo("apho-2017-t2")).id, "advanced")
  assert.equal(ratingBand(getEstimatedProblemElo("apho-2017-t3")).id, "mastery")
})

test("the IPhO A1 expansion keeps every exact owner rating", () => {
  assert.deepEqual(iphoA1OwnerRatings, {
    "ipho-2004-t1": 1700,
    "ipho-2004-t2": 1600,
    "ipho-2005-t3": 1600,
    "ipho-2007-t1": 1600,
    "ipho-2007-t3": 1500,
    "ipho-2008-t3": 1900,
    "ipho-2009-t3": 1750,
    "ipho-2010-t3": 1750,
    "ipho-2011-t2": 1950,
    "ipho-2011-t3": 1725,
    "ipho-2012-t1": 2100,
    "ipho-2012-t3": 1750,
    "ipho-2014-t1": 1700,
    "ipho-2014-t2": 1700,
    "ipho-2016-t3": 1725,
    "ipho-2017-t1": 2100,
  })
  assert.equal(catalogProblems.filter(({ competition }) => competition === "IPhO").length, 63)
  for (const [id, rating] of Object.entries(iphoA1OwnerRatings)) {
    assert.ok(catalogProblems.some((problem) => problem.id === id), id)
    assert.equal(getEstimatedProblemElo(id), rating, id)
  }
})

test("the owner’s A1 updates apply the exact ratings to the 40 existing archive identities", () => {
  assert.deepEqual(archiveA1RatingUpdates, {
  "eupho-2017-t1": 1850,
  "eupho-2017-t2": 1675,
  "eupho-2017-t3": 2200,
  "ipho-2017-t2": 2000,
  "ipho-2017-t3": 2300,
  "apho-2016-t1": 2150,
  "apho-2016-t3": 1800,
  "ipho-2016-t1": 1600,
  "ipho-2016-t2": 2275,
  "apho-2015-t1": 2200,
  "apho-2015-t2": 1950,
  "apho-2015-t3": 2150,
  "ipho-2015-t1": 1850,
  "ipho-2015-t2": 2050,
  "ipho-2015-t3": 1950,
  "apho-2014-t2": 1800,
  "apho-2014-t3": 1775,
  "ipho-2014-t3": 1800,
  "apho-2013-t1": 1800,
  "apho-2013-t3": 2100,
  "ipho-2013-t1": 1900,
  "ipho-2013-t2": 2100,
  "ipho-2013-t3": 2000,
  "apho-2012-t1": 1700,
  "apho-2012-t3": 1875,
  "ipho-2012-t2": 1800,
  "apho-2011-t2": 2200,
  "ipho-2011-t1": 1800,
  "ipho-2010-t1": 1675,
  "ipho-2010-t2": 1750,
  "apho-2009-t1": 1650,
  "ipho-2009-t1": 1600,
  "ipho-2009-t2": 1800,
  "ipho-2008-t1": 1700,
  "ipho-2008-t2": 1700,
  "ipho-2007-t2": 1750,
  "apho-2006-t2": 1700,
  "ipho-2005-t1": 1550,
  "ipho-2005-t2": 1475,
  "ipho-2004-t3": 1750,
  })
  for (const [id, rating] of Object.entries(archiveA1RatingUpdates)) {
    assert.ok(catalogProblems.some((problem) => problem.id === id), id)
    assert.ok(!(id in iphoA1OwnerRatings), id)
    assert.equal(getEstimatedProblemElo(id), rating, id)
  }
})

// The 20 originals of set F2, batches 09 to 12, imported on 8 December 2026. The owner set these ratings, so each is
// fixed here, in the original range and in steps of 25.
const f2Ratings: Readonly<Record<string, number>> = {
  "arena-crate-on-a-braking-truck": 600, "arena-jeff-on-a-swing": 600, "arena-buoy-in-still-water": 725,
  "arena-water-jet-on-a-cart": 925, "arena-box-pulled-towards-a-pulley": 1100,
  "arena-heater-on-a-long-lead": 550, "arena-electron-and-photon-wavelengths": 650, "arena-a-magnet-and-a-ring": 700,
  "arena-photon-hits-a-free-electron": 900, "arena-sliding-rod-and-capacitor": 1050,
  "arena-cork-in-a-warm-bottle": 550, "arena-pulses-on-a-stretched-cord": 650, "arena-insulating-a-shed-wall": 700,
  "arena-driving-towards-a-cliff": 875, "arena-pumping-up-a-tyre": 1150,
  "arena-parcel-from-a-rising-drone": 550, "arena-lens-mirror-and-pool": 700, "arena-light-through-a-lens-twice": 800,
  "arena-coin-on-a-speeding-turntable": 975, "arena-light-and-heavy-strings-joined": 1250,
}

test("the owner's ratings for the 20 originals of set F2 are exact and cover exactly that set", () => {
  assert.equal(f2OwnerRatingSource, "owner-set, 7 December 2026")
  assert.deepEqual(f2OwnerRatings, f2Ratings)
  // The F2 set is exactly the seeds of source files 09 to 12, each an original in the catalogue dated 8 December 2026.
  const f2Ids = [source09, source10, source11, source12].flat().map((seed) => seed.id)
  assert.equal(f2Ids.length, 20)
  for (const id of f2Ids) {
    const entry = arena.problems.find((problem) => problem.id === id)
    assert.ok(entry && "original" in entry && entry.original, id)
    assert.equal(entry.importedOn, "2026-12-08", id)
  }
  assert.deepEqual(Object.keys(f2OwnerRatings).sort(), [...f2Ids].sort())
  for (const [id, rating] of Object.entries(f2OwnerRatings)) {
    assert.ok(originalSet.has(id), id)
    assert.equal(getEstimatedProblemElo(id), rating, id)
    assert.ok(rating >= originalMin && rating <= originalMax && rating % 25 === 0, id)
  }
  assert.ok(Object.keys(f2OwnerRatings).every((id) => !readFileSync("lib/problem-archive.ts", "utf8").includes(`"${id}"`)))
})

test("the APhO A2 expansion adds 13 problems at the exact owner ratings", () => {
  assert.deepEqual(aphoA2OwnerRatings, {
    "apho-2006-t1": 1700,
    "apho-2006-t3": 1650,
    "apho-2009-t2": 1600,
    "apho-2009-t3": 1950,
    "apho-2011-t1": 1775,
    "apho-2011-t3": 1925,
    "apho-2012-t2": 1700,
    "apho-2013-t2": 1700,
    "apho-2014-t1": 1800,
    "apho-2016-t2": 1750,
    "apho-2026-t1": 1550,
    "apho-2026-t2": 2525,
    "apho-2026-t3": 2350,
  })
  assert.equal(catalogProblems.filter(({ competition }) => competition === "APhO").length, 51)
  for (const [id, rating] of Object.entries(aphoA2OwnerRatings)) {
    assert.equal(catalogProblems.find((problem) => problem.id === id)?.competition, "APhO", id)
    assert.equal(getEstimatedProblemElo(id), rating, id)
  }
})

test("the EuPhO A3 expansion uses the three exact owner ratings", () => {
  assert.deepEqual(euphoA3OwnerRatings, {
    "eupho-2026-t1": 1575,
    "eupho-2026-t2": 2050,
    "eupho-2026-t3": 2450,
  })
  assert.equal(catalogProblems.length, 144)
  assert.equal(catalogProblems.filter(({ competition }) => competition === "EuPhO").length, 30)
  for (const [id, rating] of Object.entries(euphoA3OwnerRatings)) {
    assert.equal(catalogProblems.find((problem) => problem.id === id)?.competition, "EuPhO", id)
    assert.equal(getEstimatedProblemElo(id), rating, id)
  }
})
