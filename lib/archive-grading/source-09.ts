import "server-only";
import { expression as e, numeric as n, type ArchiveKeyPart } from "./definitions";
const S = String.raw;
/** The option number of a part with numbered options. Exact, with no unit. */
const option = (id: string, label: string, target: number) =>
  n(id, label, target, "", { absTol: 0, relTol: 0, help: "Enter the number of the correct option, such as 1." });
// Keys for Arena set F2, batch 09, five mechanics problems. Each lettered part has one answer box.
export const keys09: Record<string, ArchiveKeyPart[]> = {
  "arena-crate-on-a-braking-truck": [
    e("a.deceleration", "Largest deceleration without sliding", S`\mu_sg`, S`\mu_s g`, "Write mu_s for μ_s. μ_s and g are positive.", { positive: [S`\mu_s`, "g"] }),
    e("b.distance", "Distance the crate slides along the bed", S`\frac{v_0^2}{2}\left(\frac{1}{\mu_kg}-\frac{1}{a}\right)`, S`v_0 a \mu_k g`, "Write mu_k for μ_k. The deceleration a is more than μ_k g. All four are positive.", { positive: ["v_0", "a", S`\mu_k`, "g"] }),
    n("c.distance", "Distance for the given values", 4.4844, "m", { canonical: "4.5" }),
  ],
  "arena-jeff-on-a-swing": [
    option("a.option", "Direction of the acceleration at the lowest point", 2),
    option("b.option", "Direction of the acceleration at the end of the arc", 4),
    option("c.option", "Rope pull compared with the weight at the lowest point", 1),
    option("d.option", "Path of the dropped ball", 3),
  ],
  "arena-buoy-in-still-water": [
    e("a.period", "Period of the bobbing", S`2\pi\sqrt{\frac{m}{\rho Ag}}`, S`m \rho A g`, "Write pi for π and rho for ρ. m, ρ, A and g are positive.", { positive: ["m", S`\rho`, "A", "g"] }),
    n("b.period", "Period for the given values", 1.9041, "s", { canonical: "1.9" }),
    n("c.distance", "Largest push for simple harmonic motion", 0.6, "m", { canonical: "0.60" }),
  ],
  "arena-water-jet-on-a-cart": [
    e("a.force", "Force of the water on the plate", S`\rho A(u-v)^2`, S`\rho A u v`, "Write rho for ρ. ρ, A, u and v are positive, and v is less than u.", { positive: [S`\rho`, "A", "u", "v"], ranges: { v: [0.1, 1], u: [2, 5] } }),
    e("b.speed", "Cart speed for the greatest power", S`\frac{u}{3}`, "u", "Give the speed in terms of u, which is positive.", { positive: ["u"] }),
    n("c.speed", "Speed the cart approaches", 7.2566, "m/s", { canonical: "7.3" }),
  ],
  "arena-box-pulled-towards-a-pulley": [
    e("a.work", "Work done by the rope on the box", S`T\left(\sqrt{x_0^2+h^2}-h\right)`, "T x_0 h", "T, x_0 and h are positive.", { positive: ["T", "x_0", "h"] }),
    e("b.work", "Work done against friction", S`\mu\left(mgx_0-Th\ln\left(\frac{x_0+\sqrt{x_0^2+h^2}}{h}\right)\right)`, S`\mu m g T x_0 h`, "Write the answer using the natural logarithm ln, and write mu for μ. All six are positive and T is less than mg.", { positive: [S`\mu`, "m", "g", "T", "x_0", "h"] }),
    n("c.speed", "Speed of the box below the pulley", 3.9864, "m/s", { canonical: "4.0" }),
  ],
};
