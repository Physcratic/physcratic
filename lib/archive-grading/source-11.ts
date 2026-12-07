import "server-only";
import { expression as e, numeric as n, type ArchiveKeyPart } from "./definitions";
const S = String.raw;
const option = (id: string, label: string, target: number) =>
  n(id, label, target, "", { absTol: 0, relTol: 0, canonical: String(target), help: "Enter the number of the option you choose, from 1 to 4." });
// Keys for Arena set F2, batch 11, thermodynamics and waves. Each lettered part has one answer box.
export const keys11: Record<string, ArchiveKeyPart[]> = {
  "arena-cork-in-a-warm-bottle": [
    e("a.temperature", "Temperature at which the cork starts to move", S`T_1\left(1+\frac{F}{p_0A}\right)`, "T_1 F p_0 A", "Use T_1 for the starting temperature and p_0 for the outside pressure. All four are positive.", { positive: ["T_1", "F", "p_0", "A"] }),
    n("b.temperature", "Temperature for the given values", 348, "K"),
    n("c.fraction", "Fraction of the molecules that leave", 1 / 6, "1", { relTol: 0.025, canonical: S`\frac{1}{6}`, help: "Enter a number between 0 and 1, as a decimal or a fraction." }),
  ],
  "arena-pulses-on-a-stretched-cord": [
    option("a.option", "Option number for the pulse speed at twice the tension", 2),
    option("b.option", "Option number for the wavelength when Jeff shakes twice as fast", 4),
    option("c.option", "Option number for the pulse that comes back from the post", 1),
    option("d.option", "Option number for the energy when the cord is straight", 3),
  ],
  "arena-insulating-a-shed-wall": [
    e("a.flux", "Heat flow through the wall per unit area", S`\frac{T_i-T_o}{\frac{d_1}{k_1}+\frac{d_2}{k_2}}`, "T_i T_o d_1 d_2 k_1 k_2", "Use T_i and T_o for the inside and outside face temperatures. All six are positive and T_i is greater than T_o.", { positive: ["T_i", "T_o", "d_1", "d_2", "k_1", "k_2"] }),
    n("b.temperature", "Temperature where the foam meets the wood", -2, "°C", { canonical: "-2.0", help: "Enter the temperature in degrees Celsius. It can be negative." }),
    n("c.thickness", "Foam thickness for one tenth of the bare wall’s heat flow", 6.75, "cm", { canonical: "6.75" }),
  ],
  "arena-driving-towards-a-cliff": [
    e("a.frequency", "Frequency of the echo in still air", S`f\frac{c+u}{c-u}`, "f c u", "u is less than c. f, c and u are positive.", { positive: ["f", "c", "u"], ranges: { c: [300, 400], u: [1, 60] } }),
    n("b.beat", "Beat frequency between the horn and its echo", 50, "Hz"),
    e("c.frequency", "Frequency of the echo with the wind", S`f\frac{(c-w)(c+w+u)}{(c-w-u)(c+w)}`, "f c u w", "The wind blows from the cliff towards the car, and u + w is less than c. f, c, u and w are positive.", { positive: ["f", "c", "u", "w"], ranges: { c: [300, 400], u: [1, 60], w: [1, 40] } }),
  ],
  "arena-pumping-up-a-tyre": [
    e("a.pressure", "Tyre pressure after n strokes with no gap", S`p_0\left(1+\frac{nv}{V}\right)`, "p_0 n v V", "Use p_0 for the outside pressure, v for the pump’s stroke volume and V for the tyre. All four are positive.", { positive: ["p_0", "n", "v", "V"] }),
    e("b.pressure", "Highest tyre pressure the pump can approach", S`p_0\left(1+\frac{v}{v_c}\right)`, "p_0 v v_c", "Use v_c for the gap the piston cannot empty. p_0, v and v_c are positive.", { positive: ["p_0", "v", "v_c"] }),
    n("c.strokes", "Smallest number of strokes to reach 4.0 × 10⁵ Pa", 36, "1", { absTol: 0, relTol: 0, help: "Enter a whole number." }),
  ],
};
