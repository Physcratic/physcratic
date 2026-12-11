import "server-only";
import { expression, numeric, type ArchiveKeyPart, type OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for EuPhO 2026, ids eupho-2026-t1 to eupho-2026-t3. Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. Where the official marking prints an accepted range, the key accepts that range.
const t = String.raw;
const label = (part: ArchiveKeyPart, sourcePart: string): ArchiveKeyPart => ({ ...part, sourcePart });
const expr = (id: string, source: string, title: string, key: string, symbols: string, help: string, options: Parameters<typeof expression>[5] = {}) => label(expression(id, title, key, symbols, help, options), source);
const num = (id: string, source: string, title: string, target: number, unit: string, options: Parameters<typeof numeric>[4] = {}) => label(numeric(id, title, target, unit, options), source);
// A band from low to high, for the official estimates whose marking scheme prints an accepted range.
const band = (id: string, source: string, title: string, low: number, high: number, unit: string, canonical: string, help: string) =>
  num(id, source, title, (low + high) / 2, unit, { absTol: (high - low) / 2, relTol: 0, canonical, help });

const solenoid = { positive: ["N", t`\ell`, "H_0", "M_0", "I_i"], ranges: { N: [10, 20] as [number, number], [t`\ell`]: [0.5, 1] as [number, number], H_0: [0.5, 1] as [number, number], M_0: [0.5, 1] as [number, number], I_i: [1, 2] as [number, number] } };

export const euphoKeys2026: Record<string, OlympiadKeyEntry> = {
  "eupho-2026-t1": {
    parts: [
      num("answer", "Answer", "Coefficient in h = C k/(m g)", 0.780, "", { relTol: 0.01, help: "Enter C in h = C k/(m g), to better than 1%. The official value is 0.780, with the small elevation of the centre of mass at take-off neglected." }),
    ],
  },
  "eupho-2026-t2": {
    parts: [
      expr("a", "a", "Drop in maximum current after one oscillation", t`4\ell^2H_0M_0/(N^2I_i)`, t`\ell H_0 M_0 N I_i`,
        "Enter I_i minus the new maximum, using ell, H_0, M_0, N and I_i. The official working prints I_2 - I_i, so the negative is also accepted, and so is the unapproximated form I_i - sqrt(I_i^2 - 8 ell^2 H_0 M_0/N^2).",
        { ...solenoid, alternatives: [t`-4\ell^2H_0M_0/(N^2I_i)`, t`I_i-\sqrt{I_i^2-8\ell^2H_0M_0/N^2}`, t`\sqrt{I_i^2-8\ell^2H_0M_0/N^2}-I_i`] }),
      expr("b", "b", "Maximum current after many oscillations", t`H_0\ell/N`, t`H_0 \ell N`, "Use H_0, ell and N.", { positive: ["H_0", t`\ell`, "N"] }),
      expr("c", "c", "Longest phase B interval", t`2\sqrt{N^2\pi R^2\mu_0CM_0/(\ell H_0)}`, t`N R \mu_0 C M_0 \ell H_0`, "Use N, R, mu_0, C, M_0, ell and H_0.", { positive: ["N", "R", t`\mu_0`, "C", "M_0", t`\ell`, "H_0"] }),
    ],
  },
  "eupho-2026-t3": {
    parts: [
      band("a", "a", "Critical temperature difference", 3, 300, "mK", "40", "Enter millikelvin. The official estimate is about 40 mK and its marking accepts 3 mK to 300 mK."),
      band("b", "b", "Maximal displacement L_max", 0.1, 10, "m", "1.7", "Enter metres. The official estimate is about 1.7 m and its marking accepts 0.1 m to 10 m."),
    ],
  },
};
