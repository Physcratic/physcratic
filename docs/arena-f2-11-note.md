# Arena F2, batch 11

Author A3. Three thermodynamics and two waves problems, all original, imported on 2026-12-08. No figures, so no card-images entry.

Files: `lib/arena/source-11.ts` (exports `source11`), `lib/archive-grading/source-11.ts` (exports `keys11`) and `lib/arena-set-f2-11.test.ts`. They are not wired into `lib/arena/sources.ts` or `lib/archive-grading/sources.ts`. The integrator adds `source11` and `keys11` after the previous batch.

## Problems

| Id | Title | Topic | Proposed rating | Why |
| --- | --- | --- | --- | --- |
| `arena-cork-in-a-warm-bottle` | Cork in a Warm Bottle | Thermodynamics | 550 | Force balance on the cork plus a constant-volume gas law, then a ratio of pressures. One idea per part. |
| `arena-pulses-on-a-stretched-cord` | Pulses on a Stretched Cord | Waves | 650 | Option problem. Four standard ideas (speed against tension, v = fλ, fixed-end inversion, energy when pulses cancel). Only part (d) needs real thought. |
| `arena-insulating-a-shed-wall` | Insulating a Shed Wall | Thermodynamics | 700 | Series thermal resistances. Part (b) needs the right side for the foam and gives a negative answer. Part (c) is an inverse question. |
| `arena-driving-towards-a-cliff` | Driving Towards a Cliff | Waves | 875 | Double Doppler shift, the exact beat (the small-speed shortcut fails by 6 percent), then the same with wind, where the frame has to be handled with care. |
| `arena-pumping-up-a-tyre` | Pumping Up a Tyre | Thermodynamics | 1150 | Valve logic with a dead volume, a recursion per stroke, a limit and an integer inverse count. Several steps and a model the student builds alone. |

Three of five are at 800 or below.

## Part ids

| Problem | Part ids | Kind |
| --- | --- | --- |
| `arena-cork-in-a-warm-bottle` | `a.temperature`, `b.temperature`, `c.fraction` | expression, numeric (K), numeric (1, relTol 0.025 so 0.17 passes) |
| `arena-pulses-on-a-stretched-cord` | `a.option`, `b.option`, `c.option`, `d.option` | numeric, unit "", absTol 0, relTol 0. Answers 2, 4, 1, 3 |
| `arena-insulating-a-shed-wall` | `a.flux`, `b.temperature`, `c.thickness` | expression, numeric (°C, target -2), numeric (cm) |
| `arena-driving-towards-a-cliff` | `a.frequency`, `b.beat`, `c.frequency` | expression, numeric (Hz), expression |
| `arena-pumping-up-a-tyre` | `a.pressure`, `b.pressure`, `c.strokes` | expression, expression, numeric (1, exact integer 36) |

## Taxonomy

Every tag resolves in `lib/physics-taxonomy.ts`. No new tag is needed.

## Verification

Run `node --require ./tests/server-only-register.cjs --import tsx --test lib/arena-set-f2-11.test.ts`. 10 tests pass. Check A recomputes every key by simulation or a numerical solve. Check B types second-route forms and common mistakes into `checkArchivePart`. Every option number is tried. The copy rules are checked on the prose. Six key mutations each made at least one test fail, and the keys were restored after each one.
