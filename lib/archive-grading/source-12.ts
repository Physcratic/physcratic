import "server-only";
import { expression as e, numeric as n, type ArchiveKeyPart } from "./definitions";
const S = String.raw;
/** The option number of a part with numbered options. Exact, with no unit. */
const option = (id: string, label: string, target: number) =>
  n(id, label, target, "", { absTol: 0, relTol: 0, help: "Enter the number of the correct option, such as 1." });
// Keys for Arena set F2, batch 12: mechanics, optics and waves. Each lettered part has one answer box.
export const keys12: Record<string, ArchiveKeyPart[]> = {
  "arena-parcel-from-a-rising-drone": [
    e("a.time", "Time from release to landing", S`\frac{u+\sqrt{u^2+2gh}}{g}`, "u h g", "u is the drone’s upward speed at release. u, h and g are positive.", { positive: ["u", "h", "g"] }),
    n("b.time", "Time for the given values", 2.3987, "s", { canonical: "2.4" }),
    n("c.speed", "Landing speed", 18.007, "m/s", { canonical: "18" }),
  ],
  "arena-coin-on-a-speeding-turntable": [
    e("a.time", "Time at which the coin begins to slip", S`\frac{1}{\alpha}\left(\frac{\mu^2g^2}{r^2}-\alpha^2\right)^{1/4}`, S`\mu g r \alpha`,
      "Write mu for μ and alpha for α. The coin does not slip at the start, so α is less than μg/r. All four are positive.",
      { positive: [S`\mu`, "g", "r", S`\alpha`], ranges: { [S`\mu`]: [0.2, 0.6], g: [9, 10], r: [0.1, 0.3], [S`\alpha`]: [0.5, 4] } }),
    n("b.time", "Time for the given values", 0.38073, "s", { canonical: "0.38" }),
    e("c.acceleration", "Largest angular acceleration", S`\sqrt{\frac{\mu^2g^2}{r^2}-\omega_0^4}`, S`\mu g r \omega_0`,
      "Write mu for μ and omega_0 for ω₀. The coin can stay put at ω₀ on a steady turntable, so ω₀² is less than μg/r. All four are positive.",
      { positive: [S`\mu`, "g", "r", S`\omega_0`], ranges: { [S`\mu`]: [0.2, 0.6], g: [9, 10], r: [0.1, 0.3], [S`\omega_0`]: [0.5, 2] } }),
  ],
  "arena-lens-mirror-and-pool": [
    option("a.option", "What the screen shows with half the lens covered", 2),
    option("b.option", "Focal length of the lens under water", 4),
    option("c.option", "Speed at which the image approaches Bob", 1),
    option("d.option", "Apparent depth of the coin", 3),
  ],
  "arena-light-through-a-lens-twice": [
    n("a.distance", "Distance from the lens to the final image", 40, "cm"),
    n("b.magnification", "Final image height divided by object height", 2, "1", { help: "Enter a number, positive for an upright image and negative for an upside down one." }),
    e("c.distance", "Lens to mirror distance that puts the image on the object", S`\frac{uf}{u-f}`, "u f", "u is the object distance and f the focal length, with u greater than f. Both are positive.",
      { positive: ["u", "f"], ranges: { u: [3, 6], f: [1, 2] } }),
  ],
  "arena-light-and-heavy-strings-joined": [
    e("a.frequency", "Lowest frequency with the knot at rest", S`\frac{1}{L}\sqrt{\frac{T}{\mu}}`, S`T \mu L`, "Write mu for μ, the mass per unit length of the light half. T, μ and L are positive.", { positive: ["T", S`\mu`, "L"] }),
    n("b.frequency", "Fundamental frequency", 40.067, "Hz", { canonical: "40" }),
    n("c.ratio", "Largest displacement on the light half divided by that on the heavy half", (2 * Math.SQRT2) / 3, "1",
      { canonical: S`\frac{2\sqrt{2}}{3}`, help: "Enter a number, as a decimal or an exact form." }),
  ],
};
