import "server-only";
import { expression, numeric, review, type ArchiveKeyPart, type OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for IPhO 2026, ids ipho-2026-t1 to ipho-2026-t3. Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// An entry is the plain parts array, as in keys-batch-5.ts, or { referenceNotation, parts } to show one short line
// above the boxes naming the symbols they use. Add an id here and run the build script. Nothing else needs editing.
const t = String.raw;
const label = (part: ArchiveKeyPart, sourcePart: string): ArchiveKeyPart => ({ ...part, sourcePart });
const expr = (id: string, source: string, title: string, key: string, symbols: string, help: string, options: Parameters<typeof expression>[5] = {}) => label(expression(id, title, key, symbols, help, options), source);
const manual = (id: string, source: string, title: string, help: string) => label(review(id, title, help), source);
const num = (id: string, source: string, title: string, target: number, unit: string, help: string, tolerance: { absTol?: number; relTol?: number } = {}) => label(numeric(id, title, target, unit, { ...tolerance, help }), source);

export const iphoKeys2026: Record<string, OlympiadKeyEntry> = {
  "ipho-2026-t1": [
    num("a1", "T1-A1", "Block side length a", 0.5, "m", "Enter metres. Use the given level difference of 1.41 m and block density 3 rho_0."),
    expr("b1", "T1-B1", "Maximum separation r_max", "1600*a_0/9", "a_0", "Enter the separation in terms of the Bohr radius a_0.", { positive: ["a_0"] }),
    num("b2", "T1-B2", "Angle between u_infinity and the initial e+ direction", -16.6, "degrees", "Enter degrees with the official sign convention. The angle is measured from the initial e+ velocity along +x and is negative when the asymptote turns downward."),
    expr("c1", "T1-C1", "Minimum angular frequency omega_min", t`(3*m*c^2-\sqrt{3*m*c^2*(3*m*c^2+2*U*(\cos(2*\theta)-2))})/(\hbar*(2-\cos(2*\theta)))`, t`m c U \theta \hbar`,
      "Use m for the oxygen atom mass, U for Delta U and theta in radians. This is the official result for theta up to 90 degrees.",
      { positive: ["m", "c", "U", t`\hbar`], ranges: { m: [1, 2], c: [1, 2], U: [0.1, 0.5], [t`\theta`]: [0.1, 1.5] } }),
    num("c2", "T1-C2", "hbar omega_min minus Delta U", 2.03e-11, "eV", "Enter electronvolts for theta equal to pi/6."),
  ],
  "ipho-2026-t2": [
    expr("a1", "T2-A1", "Limit x_N for at most N reflections", t`R*\cos(\pi/(2*N+1))`, "R N", "Use R and N.", { positive: ["R", "N"], ranges: { N: [1, 6] } }),
    expr("b1.alpha", "T2-B1", "Coefficient alpha", "R", "R", "Enter alpha in terms of R.", { positive: ["R"] }),
    expr("b1.beta", "T2-B1", "Coefficient beta", "-R/2", "R", "Enter beta in terms of R, with its sign.", { positive: ["R"] }),
    expr("b2", "T2-B2", "Power ratio P/P_0", t`1/(1-\cos(\theta_m))`, t`\theta_m`, "Use theta_m for theta_max.", { ranges: { [t`\theta_m`]: [0.2, 1.4] } }),
    num("b3", "T2-B3", "Container radius a for P equal to 5 P_0", 12, "cm", "Enter centimetres for R equal to 1.0 m."),
    expr("c1.m", "T2-C1", "Slope m_A", t`\cot(2*\theta)`, t`\theta`, "Use theta in radians.", { ranges: { [t`\theta`]: [0.1, 0.7] } }),
    expr("c1.b", "T2-C1", "Intercept b_A", t`R/(2*\cos(\theta))`, t`R \theta`, "Use R and theta in radians.", { positive: ["R"], ranges: { [t`\theta`]: [0.1, 0.7] } }),
    expr("c2.m", "T2-C2", "Slope m_B to first order", t`\cot(2*\theta)-2*\csc(2*\theta)^2*\delta`, t`\theta \delta`, "Use delta for Delta theta. Keep terms to first order in delta.", { ranges: { [t`\theta`]: [0.1, 0.7], [t`\delta`]: [0.001, 0.05] } }),
    expr("c2.b", "T2-C2", "Intercept b_B to first order", t`R/2*\sec(\theta)*(1+\tan(\theta)*\delta)`, t`R \theta \delta`, "Use delta for Delta theta. Keep terms to first order in delta.", { positive: ["R"], ranges: { [t`\theta`]: [0.1, 0.7], [t`\delta`]: [0.001, 0.05] } }),
    expr("c3.x", "T2-C3", "Intersection X_C", t`R*\sin(\theta)^3`, t`R \theta`, "Use R and theta in radians.", { positive: ["R"], ranges: { [t`\theta`]: [0.1, 0.7] } }),
    expr("c3.y", "T2-C3", "Intersection Y_C", t`R/2*\cos(\theta)*(2-\cos(2*\theta))`, t`R \theta`, "Use R and theta in radians.", { positive: ["R"], ranges: { [t`\theta`]: [0.1, 0.7] } }),
    expr("c4.v", "T2-C4", "Coefficient v", "3/4*R^{1/3}", "R", "Enter v in terms of R.", { positive: ["R"] }),
    expr("c4.u", "T2-C4", "Offset u", "R/2", "R", "Enter u in terms of R.", { positive: ["R"] }),
    expr("c4.pq", "T2-C4", "Exponent p/q", "2/3", "", "Enter the rational number p/q."),
  ],
  "ipho-2026-t3": [
    expr("a1", "T3-A1", "Field magnitude H", "N*I*A/V", "N I A V", "Use N, I, A and V.", { positive: ["N", "I", "A", "V"] }),
    expr("a2", "T3-A2", "Work dW_emf", "V*H*d_B", "V H d_B", "Write the differential as dB.", { positive: ["V", "H"], aliases: { d_B: ["dB"] } }),
    expr("a3", "T3-A3", "Work on the material dW", t`\mu_0*V*H*d_M`, t`\mu_0 V H d_M`, "Write the differential as dM.", { positive: [t`\mu_0`, "V", "H"], aliases: { d_M: ["dM"] } }),
    expr("b1", "T3-B1", "Heat Q in the isothermal process", t`-\mu_0*n*K/T*(H_f^2-H_i^2)/2`, t`\mu_0 n K T H_f H_i`, "Q is positive when heat flows into the torus.", { positive: [t`\mu_0`, "n", "K", "T", "H_f", "H_i"] }),
    expr("b2", "T3-B2", "Temperature change Delta T", t`T_i*(\sqrt{(\lambda+\mu_0*K*H_f^2)/(\lambda+\mu_0*K*H_i^2)}-1)`, t`T_i \lambda \mu_0 K H_f H_i`, "Enter T_f minus T_i.", { positive: ["T_i", t`\lambda`, t`\mu_0`, "K", "H_f", "H_i"] }),
    manual("c1", "T3-C1", "Labels on the H versus T diagram", "Mark T_h and T_c on the T axis and label the processes where Q_h and Q_c are transferred. Compare your diagram with the official figure. This is self-review."),
    expr("c2", "T3-C2", "Magnetization M_1", t`\sqrt{M_2^2-M_3^2+M_4^2}`, "M_2 M_3 M_4", "Use M_2, M_3 and M_4.", { positive: ["M_2", "M_3", "M_4"], ranges: { M_2: [3, 4], M_3: [1, 2], M_4: [1, 2] } }),
    num("c3", "T3-C3", "Final helium temperature", 0.99008, "K", "Enter kelvin after one cycle. The tolerance is 0.0001 K so that a no-change answer is not accepted.", { absTol: 0.0001, relTol: 0 }),
    expr("c4", "T3-C4", "Operating time t", t`C_c*T_h/P*(\ln(T_0/T)-(T_0-T)/T_h)`, "C_c T_h P T_0 T", "Use C_c, T_h, P, T_0 and T, with T below T_0.", { positive: ["C_c", "T_h", "P", "T_0", "T"], ranges: { T_0: [2, 3], T: [0.5, 1.5], T_h: [5, 10] } }),
    expr("c5", "T3-C5", "Overall COP", t`(T_h/(T_0-T)*\ln(T_0/T)-1)^{-1}`, "T_h T_0 T", "Use T_h, T_0 and T, with T below T_0.", { positive: ["T_h", "T_0", "T"], ranges: { T_0: [2, 3], T: [0.5, 1.5], T_h: [5, 10] } }),
  ],
};
