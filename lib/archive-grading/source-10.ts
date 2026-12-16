import "server-only";
import { expression as e, numeric as n, type ArchiveKeyPart } from "./definitions";
const S = String.raw;
const option = (id: string, label: string, target: number) =>
  n(id, label, target, "", { absTol: 0, relTol: 0, canonical: String(target), help: "Enter the number of the option you choose, from 1 to 4." });
// Keys for Arena set F2, batch 10, electromagnetism and modern physics. Each lettered part has one answer box.
export const keys10: Record<string, ArchiveKeyPart[]> = {
  "arena-heater-on-a-long-lead": [
    e("a.power", "Power delivered to the heater", S`\frac{V_0^2R}{(R+r)^2}`, "V_0 R r", "Use V_0 for the supply voltage, R for the heater and r for the lead. All three are positive.", { positive: ["V_0", "R", "r"] }),
    n("b.power", "Heater power with the 1.0 Ω lead", 230 * 230 * 23 / (24 * 24) / 1000, "kW", { canonical: "2.11" }),
    n("c.resistance", "Lead resistance for 64 percent of the power", 23 / 4, "Ω", { canonical: "5.75" }),
  ],
  "arena-a-magnet-and-a-ring": [
    option("a.option", "Option number for the current while the magnet falls towards the ring", 3),
    option("b.option", "Option number for the acceleration below the ring", 2),
    option("c.option", "Option number for when the hand exerts a horizontal force", 4),
    option("d.option", "Option number for the force with the thicker ring", 1),
  ],
  "arena-sliding-rod-and-capacitor": [
    e("a.speed", "Speed of the rod after a long time", S`\frac{mv_0}{m+CB^2L^2}`, "m v_0 B L C R", "Use v_0 for the starting speed. You may not need every symbol. All six are positive.", { positive: ["m", "v_0", "B", "L", "C", "R"] }),
    e("b.heat", "Total heat produced in the resistor", S`\frac{mv_0^2CB^2L^2}{2(m+CB^2L^2)}`, "m v_0 B L C R", "Use v_0 for the starting speed. You may not need every symbol. All six are positive.", { positive: ["m", "v_0", "B", "L", "C", "R"] }),
    n("c.capacitance", "Capacitance that stores the most energy", 0.2 / (0.5 * 0.5 * 0.4 * 0.4), "F", { canonical: "5.0" }),
  ],
  "arena-electron-and-photon-wavelengths": [
    n("a.wavelength", "Electron’s de Broglie wavelength at 150 V", 6.63e-34 / Math.sqrt(2 * 9.11e-31 * 1.6e-19 * 150) * 1e9, "nm", { canonical: "0.100" }),
    e("b.ratio", "Photon energy divided by the electron’s kinetic energy", S`\sqrt{\frac{2mc^2}{K}}`, "m c K", "Use m for the electron’s mass and K for its kinetic energy. m, c and K are positive.", { positive: ["m", "c", "K"] }),
    n("c.voltage", "Accelerating potential difference for a ratio of 50", (2 * 9.11e-31 * 3e8 * 3e8) / 2500 / 1.6e-19, "V", { canonical: "410" }),
  ],
  "arena-photon-hits-a-free-electron": [
    e("a.wavelength", "Wavelength of the photon after it bounces back", S`\lambda+\frac{2h}{mc}`, S`\lambda h m c`, "Write lambda for λ. λ, h, m and c are positive.", { positive: [S`\lambda`, "h", "m", "c"] }),
    n("b.energy", "Kinetic energy of the electron for 50 pm light", (6.63e-34 * 3e8 * (1 / 50e-12 - 1 / (50e-12 + 2 * 6.63e-34 / (9.11e-31 * 3e8)))) / 1.6e-19 / 1000, "keV", { canonical: "2.20" }),
    n("c.wavelength", "Incident wavelength for a one third share of the incoming energy", 4 * 6.63e-34 / (9.11e-31 * 3e8) * 1e12, "pm", { canonical: "9.70" }),
  ],
};
