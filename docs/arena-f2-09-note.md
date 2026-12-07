# Arena set F2, batch 09

Five original Mechanics problems, imported on 2026-12-08. Seeds are in `lib/arena/source-09.ts` (export `source09`) and keys in `lib/archive-grading/source-09.ts` (export `keys09`). Verification is in `lib/arena-set-f2-09.test.ts`. Nothing shared is wired yet.

## Problems

| Id | Title | Topic | Proposed rating | Reasoning |
| --- | --- | --- | --- | --- |
| `arena-crate-on-a-braking-truck` | Crate on a Braking Truck | Mechanics | 600 | Friction limit plus two stopping distances. The one twist is that the crate keeps sliding after the truck stops. |
| `arena-jeff-on-a-swing` | Jeff on a Swing | Mechanics | 700 | Numbered-option problem. Four short questions on acceleration and rope force on a pendulum, each with a well-known trap. |
| `arena-buoy-in-still-water` | Buoy in Still Water | Mechanics | 775 | Standard buoyant spring constant, then a limit question on when the motion stops being simple harmonic. |
| `arena-water-jet-on-a-cart` | Water Jet on a Cart | Mechanics | 925 | Needs the reduced mass rate onto a moving plate, an optimisation and a force balance. The mass rate is a common miss. |
| `arena-box-pulled-toward-a-pulley` | Box Pulled Toward a Pulley | Mechanics | 1200 | Work by a constant tension through rope length, friction with a position-dependent normal force and an integral giving a log. |

Three of five are at 800 or below.

## Part ids

| Problem | Part ids | Kind |
| --- | --- | --- |
| `arena-crate-on-a-braking-truck` | `a.deceleration`, `b.distance`, `c.distance` | expression, expression, numeric (m) |
| `arena-jeff-on-a-swing` | `a.option`, `b.option`, `c.option`, `d.option` | numeric, no unit, absTol 0 and relTol 0. Answers 2, 4, 1, 3 |
| `arena-buoy-in-still-water` | `a.period`, `b.period`, `c.distance` | expression, numeric (s), numeric (m) |
| `arena-water-jet-on-a-cart` | `a.force`, `b.speed`, `c.speed` | expression, expression, numeric (m/s) |
| `arena-box-pulled-toward-a-pulley` | `a.work`, `b.work`, `c.speed` | expression, expression, numeric (m/s) |

## Wiring for the integrator

- Add `source09` to `lib/arena/sources.ts` and `keys09` to `lib/archive-grading/sources.ts`, below the entries for 08.
- Add the five ratings above to `lib/owner-ratings.ts`.
- No figures, so no `card-images.ts` entry.

## Taxonomy

Every tag resolves in `lib/physics-taxonomy.ts` as it stands: Friction, Kinematics, Newton’s laws, Circular motion, Oscillations, Buoyancy, Hydrostatics, Momentum transfer, Fluid flow, Energy conservation. No new tag is needed.

## Unitless option parts

A numeric key with unit `""` works end to end. `components/physics/answer-check-form.tsx` shows the unit in the label and after the box only when it is not empty. `checkArchivePart` reads the number and, with absTol and relTol both 0, accepts it within 1e-9 relative, so 2 and 2.0 pass and 2.01 fails.
