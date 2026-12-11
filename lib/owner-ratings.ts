/**
 * The owner's own difficulty ratings. They replace the calibrated estimates in lib/problem-archive.ts for the
 * problems named here, and for those problems only. Source of the first 72: Owner-set ratings, 14 November 2026.
 * Archive ratings come first, then the twelve Arena problems the owner rated on the same day. The 15 beginner
 * Arena problems follow, rated on 15 November 2026 (see below).
 */
export const ownerRatingSource = "owner-set, 14 November 2026"

const earlierOwnerRatings: Readonly<Record<string, number>> = {
  "ipho-2026-t1": 1800,
  "ipho-2026-t2": 2100,
  "ipho-2026-t3": 2100,
  "apho-2025-t1": 2000,
  "apho-2025-t2": 2400,
  "apho-2025-t3": 2100,
  "eupho-2025-t1": 1800,
  "eupho-2025-t2": 1800,
  "eupho-2025-t3": 2100,
  "ipho-2025-t1": 1900,
  "ipho-2025-t2": 2600,
  "ipho-2025-t3": 2500,
  "apho-2024-t1": 1600,
  "apho-2024-t2": 1600,
  "apho-2024-t3": 1700,
  "eupho-2024-t1": 1500,
  "eupho-2024-t2": 1950,
  "eupho-2024-t3": 2100,
  "ipho-2024-t1": 2000,
  "ipho-2024-t2": 2200,
  "ipho-2024-t3": 2400,
  "apho-2023-t1": 2200,
  "apho-2023-t2": 3000,
  "apho-2023-t3": 2850,
  "eupho-2023-t1": 1700,
  "eupho-2023-t2": 1900,
  "eupho-2023-t3": 2150,
  "ipho-2023-t1": 2500,
  "ipho-2023-t2": 2250,
  "ipho-2023-t3": 1900,
  "apho-2022-t1": 2300,
  "apho-2022-t2": 2200,
  "apho-2022-t3": 2050,
  "eupho-2022-t1": 1700,
  "eupho-2022-t2": 1500,
  "eupho-2022-t3": 1800,
  "ipho-2022-t1": 2400,
  "ipho-2022-t2": 2700,
  "ipho-2022-t3": 2800,
  "apho-2021-t1": 2800,
  "apho-2021-t2": 3600,
  "apho-2021-t3": 3050,
  "eupho-2021-t1": 2100,
  "eupho-2021-t2": 2000,
  "eupho-2021-t3": 2600,
  "ipho-2021-t1": 2200,
  "ipho-2021-t2": 2050,
  "ipho-2021-t3": 2500,
  "eupho-2020-t1": 1600,
  "eupho-2020-t2": 1750,
  "eupho-2020-t3": 2400,
  "apho-2019-t1": 2400,
  "apho-2019-t2": 2750,
  "apho-2019-t3": 2900,
  "eupho-2019-t1": 1700,
  "eupho-2019-t2": 2000,
  "eupho-2019-t3": 2000,
  "ipho-2019-t1": 2850,
  "ipho-2019-t2": 2500,
  "ipho-2019-t3": 2400,
  "arena-a-grin-and-a-wiggle": 2000,
  "arena-an-atom-with-stage-fright": 1700,
  "arena-the-bending-beam-riddle": 1900,
  "arena-the-bubble-treaty": 1550,
  "arena-the-capacitors-missing-energy": 2000,
  "arena-the-clock-in-the-racing-mirror": 1950,
  "arena-the-cosmic-kitchen": 2200,
  "arena-the-five-fold-collision": 1650,
  "arena-the-gas-with-elbows": 2100,
  "arena-the-quantum-escape-room": 1950,
  "arena-the-string-that-answered-back": 1750,
  "arena-the-three-way-wave-split": 1550,
}

/**
 * The owner's ratings for the 15 original beginner Arena problems (set F1), source "owner-set, 15 November 2026".
 * They replaced the author's targets of 14 November, which are gone from lib/problem-archive.ts.
 */
export const beginnerOwnerRatingSource = "owner-set, 15 November 2026"

export const beginnerOwnerRatings: Readonly<Record<string, number>> = {
  "arena-cat-on-a-plank": 500,
  "arena-a-lamp-under-a-raft": 600,
  "arena-two-sleds-one-rope": 600,
  "arena-ice-in-the-flask": 650,
  "arena-the-loading-voltmeter": 700,
  "arena-round-the-funnel": 700,
  "arena-two-isotopes-one-sample": 700,
  "arena-the-magnetic-slab": 800,
  "arena-the-unknown-pipe": 800,
  "arena-the-rectangular-cycle": 800,
  "arena-two-colours-one-cathode": 850,
  "arena-rough-ramp-smooth-ramp": 850,
  "arena-walking-past-two-speakers": 900,
  "arena-two-charges-head-on": 950,
  "arena-hosing-the-wall": 1000,
}

/** Owner-directed APhO 2017 archive ratings, 6 December 2026. */
export const apho2017OwnerRatings: Readonly<Record<string, number>> = {
  "apho-2017-t1": 3000,
  "apho-2017-t2": 2600,
  "apho-2017-t3": 3000,
}

/** Owner-directed IPhO archive expansion ratings, 7 December 2026. */
export const iphoA1OwnerRatings: Readonly<Record<string, number>> = {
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
}

/** Owner updates to existing archive estimates for A1, 7 December 2026. */
export const archiveA1RatingUpdates: Readonly<Record<string, number>> = {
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
}

/**
 * The owner's ratings for the 20 original Arena problems of set F2, batches 09 to 12, imported on 8 December 2026.
 * Originals are rated 500 to 1300, in steps of 25.
 */
export const f2OwnerRatingSource = "owner-set, 7 December 2026"

export const f2OwnerRatings: Readonly<Record<string, number>> = {
  "arena-crate-on-a-braking-truck": 600,
  "arena-jeff-on-a-swing": 600,
  "arena-buoy-in-still-water": 725,
  "arena-water-jet-on-a-cart": 925,
  "arena-box-pulled-towards-a-pulley": 1100,
  "arena-heater-on-a-long-lead": 550,
  "arena-electron-and-photon-wavelengths": 650,
  "arena-a-magnet-and-a-ring": 700,
  "arena-photon-hits-a-free-electron": 900,
  "arena-sliding-rod-and-capacitor": 1050,
  "arena-cork-in-a-warm-bottle": 550,
  "arena-pulses-on-a-stretched-cord": 650,
  "arena-insulating-a-shed-wall": 700,
  "arena-driving-towards-a-cliff": 875,
  "arena-pumping-up-a-tyre": 1150,
  "arena-parcel-from-a-rising-drone": 550,
  "arena-lens-mirror-and-pool": 700,
  "arena-light-through-a-lens-twice": 800,
  "arena-coin-on-a-speeding-turntable": 975,
  "arena-light-and-heavy-strings-joined": 1250,
}

/** Owner-directed APhO archive expansion ratings, 8 December 2026. */
export const aphoA2OwnerRatings: Readonly<Record<string, number>> = {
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
}

/** Owner-directed EuPhO archive expansion ratings, 8 December 2026. */
export const euphoA3OwnerRatings: Readonly<Record<string, number>> = {
  "eupho-2026-t1": 1575,
  "eupho-2026-t2": 2050,
  "eupho-2026-t3": 2450,
}

/** Every owner-set rating, in chronological order. */
export const ownerRatings: Readonly<Record<string, number>> = { ...earlierOwnerRatings, ...beginnerOwnerRatings, ...apho2017OwnerRatings, ...iphoA1OwnerRatings, ...archiveA1RatingUpdates, ...f2OwnerRatings, ...aphoA2OwnerRatings, ...euphoA3OwnerRatings }
