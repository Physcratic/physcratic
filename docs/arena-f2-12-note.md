# Arena F2, batch 12

Five original problems for the integrator to wire in. Seeds are in `lib/arena/source-12.ts` (export `source12`), keys are in `lib/archive-grading/source-12.ts` (export `keys12`), and the checks are in `lib/arena-set-f2-12.test.ts`. importedOn is 2026-12-08. No figures, so no card-images entry.

## Problems and proposed ratings

| Id | Title | Topic | Rating | Reasoning |
| --- | --- | --- | --- | --- |
| arena-parcel-from-a-rising-drone | Parcel from a Rising Drone | Mechanics | 550 | One quadratic in time. The only catch is that the parcel starts moving up at the drone’s speed. |
| arena-lens-mirror-and-pool | Lens, Mirror and Pool | Optics | 700 | The option problem. Four standard conceptual points, and each wrong option is a common mistake. |
| arena-light-through-a-lens-twice | Light Through a Lens Twice | Optics | 800 | Three imaging steps, including a virtual object behind the mirror. Part (c) is a short inverse question that comes from reversibility. |
| arena-coin-on-a-speeding-turntable | Coin on a Speeding Turntable | Mechanics | 975 | Students have to combine the tangential and radial acceleration (leaving out the tangential part gives 0.44 s, not 0.38 s), then answer an inverse question. |
| arena-light-and-heavy-strings-joined | Light and Heavy Strings Joined | Waves | 1250 | Needs matching conditions at a massless knot and a trig equation. The twist is that the knot-at-rest mode is not the fundamental, and the antinode sits on the heavy half. |

Three of five are at 800 or below.

## Part ids

| Problem id | Part ids |
| --- | --- |
| arena-parcel-from-a-rising-drone | a.time, b.time, c.speed |
| arena-coin-on-a-speeding-turntable | a.time, b.time, c.acceleration |
| arena-lens-mirror-and-pool | a.option, b.option, c.option, d.option |
| arena-light-through-a-lens-twice | a.distance, b.magnification, c.distance |
| arena-light-and-heavy-strings-joined | a.frequency, b.frequency, c.ratio |

The option parts are numeric with unit "", absTol 0 and relTol 0. The answers are a 2, b 4, c 1 and d 3.

## Taxonomy

No new tags are needed. Every tag used is already in `lib/physics-taxonomy.ts`: Kinematics, Projectile motion, Circular motion, Friction, Newton’s laws, Image formation, Refraction, Reflection, Geometric optics, Standing waves, String waves, Boundary conditions.

## Wiring left for the integrator

1. Import `source12` in `lib/arena/sources.ts` and `keys12` in `lib/archive-grading/sources.ts`. Put each after the last entry, in the agreed order.
2. Add the five ratings above to the owner ratings.
3. Run build:arena, then update the snapshot fixture and any test that counts catalogue entries.
