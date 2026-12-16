# Arena F2, batch 10

Seeds in `lib/arena/source-10.ts` (export `source10`), keys in `lib/archive-grading/source-10.ts` (export `keys10`), tests in `lib/arena-set-f2-10.test.ts`. importedOn is 2026-12-08. Not wired into `lib/arena/sources.ts` or `lib/archive-grading/sources.ts`. No figures, so no card-images entry.

| Id | Title | Topic | Proposed rating | Reasoning |
| --- | --- | --- | --- | --- |
| arena-heater-on-a-long-lead | Heater on a Long Lead | Electromagnetism | 550 | Series circuit and I²R, with one inverse step where the trap is to treat power as linear in current. |
| arena-electron-and-photon-wavelengths | Electron and Photon Wavelengths | Modern physics | 650 | de Broglie wavelength plus E = pc, then the ratio run backwards to a voltage. Few steps. |
| arena-a-magnet-and-a-ring | A Magnet and a Ring | Electromagnetism | 700 | Option problem on Lenz’s law. The magnet leaving the ring and the thicker ring are the parts that catch people. |
| arena-photon-hits-a-free-electron | Photon Hits a Free Electron | Modern physics | 900 | Derive the backscatter shift from relativistic conservation laws with no formula given, then an inverse share question. |
| arena-sliding-rod-and-capacitor | Sliding Rod and Capacitor | Electromagnetism | 1050 | Needs the impulse and charge link, an energy balance where R drops out, and an optimisation over C. |

The option problem (F=ma style) is `arena-a-magnet-and-a-ring`. Its answers are option numbers keyed as numeric with no unit, absTol 0 and relTol 0.

## Part ids

- arena-heater-on-a-long-lead: a.power, b.power, c.resistance
- arena-a-magnet-and-a-ring: a.option, b.option, c.option, d.option
- arena-sliding-rod-and-capacitor: a.speed, b.heat, c.capacitance
- arena-electron-and-photon-wavelengths: a.wavelength, b.ratio, c.voltage
- arena-photon-hits-a-free-electron: a.wavelength, b.energy, c.wavelength

## Taxonomy

Every tag used resolves in `lib/physics-taxonomy.ts`. A "Compton scattering" tag would suit arena-photon-hits-a-free-electron if one is added later, and "Lenz’s law" would suit arena-a-magnet-and-a-ring. Neither is needed now.

## For the integrator

- `lib/arena-set-f2-10.test.ts` builds its grading definitions from `keys10` because the batch is not in the catalogue yet. Once wired, it can use `getArchiveDefinition` like `lib/arena-beginner.test.ts`.
- `lib/arena-beginner.test.ts` asserts F1 ratings of 500 to 1000 in steps of 50. These ratings are multiples of 25 as the F2 brief asks.
