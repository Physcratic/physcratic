import "server-only";
import { expression, numeric, review, type ArchiveKeyPart, type OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for APhO 2026, ids apho-2026-t1 to apho-2026-t3. Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// Where the official print disagrees with its own working, both forms are accepted and the help says so.
const t = String.raw;
const label = (part: ArchiveKeyPart, sourcePart: string): ArchiveKeyPart => ({ ...part, sourcePart });
const expr = (id: string, source: string, title: string, key: string, symbols: string, help: string, options: Parameters<typeof expression>[5] = {}) => label(expression(id, title, key, symbols, help, options), source);
const manual = (id: string, source: string, title: string, help: string) => label(review(id, title, help), source);
const num = (id: string, source: string, title: string, target: number, unit: string, options: Parameters<typeof numeric>[4] = {}) => label(numeric(id, title, target, unit, options), source);
const exact = (id: string, source: string, title: string, target: number, help: string, canonical?: string) => num(id, source, title, target, "", { absTol: 0, relTol: 0, help, ...(canonical ? { canonical } : {}) });

// Part B of T1 shares the moment of inertia sum of the beams and the moving masses.
const inertia = t`(I_1+I_2+(2m+m_L+m_R)l^2)`;
const robervalRanges = { m_L: [2, 3] as [number, number], m_R: [0.5, 1] as [number, number] };
// Part C of T1 uses m_1 at least m_2, and part A.5 needs (m_1+m_2)b larger than M d.
const beamRanges = { m_1: [2, 3] as [number, number], m_2: [0.5, 1] as [number, number] };
const omegaSum = t`(\omega_0+\omega_2)`;

export const aphoKeys2026: Record<string, OlympiadKeyEntry> = {
  "apho-2026-t1": {
    parts: [
      expr("a.1", "A.1", "Torque from the left pan", t`(-b\sin(\theta)+l\cos(\theta))m_1g`, t`b \theta l m_1 g`, "Use b, l, m_1, g and theta in radians, counter-clockwise positive. The official marking ignores the overall sign, so the negative is also accepted.",
        { positive: ["b", "l", "m_1", "g"], ranges: { [t`\theta`]: [0, 1] }, alternatives: [t`(b\sin(\theta)-l\cos(\theta))m_1g`] }),
      expr("a.2", "A.2", "Clockwise torque from the right pan", t`(b\sin(\theta)+l\cos(\theta))m_2g`, t`b \theta l m_2 g`, "Use b, l, m_2, g and theta in radians. The official marking ignores the overall sign, so the negative is also accepted.",
        { positive: ["b", "l", "m_2", "g"], ranges: { [t`\theta`]: [0, 1] }, alternatives: [t`-(b\sin(\theta)+l\cos(\theta))m_2g`] }),
      expr("a.3", "A.3", "Equilibrium angle theta_0", t`\arctan((m_1-m_2)l/((m_1+m_2)b))`, "m_1 m_2 l b", "Enter radians. Use m_1, m_2, l and b.", { positive: ["m_1", "m_2", "l", "b"], ranges: beamRanges }),
      manual("a.4", "A.4", "Condition for higher sensitivity", "Choose the option and compare with the official answer, option 3 (larger l or smaller b). This is self-review."),
      expr("a.5", "A.5", "Equilibrium angle theta_1", t`\arctan((m_1-m_2)l/((m_1+m_2)b-M d))`, "m_1 m_2 l b M d", "Enter radians. Use m_1, m_2, l, b, M and d.",
        { positive: ["m_1", "m_2", "l", "b", "M", "d"], ranges: { ...beamRanges, b: [1, 2], M: [0.5, 1], d: [0.5, 1] } }),
      expr("a.6", "A.6", "Largest d for a stable angle", "(m_1+m_2)b/M", "m_1 m_2 b M", "The official condition is (M d - m_1 b) below m_2 b. Enter the bound that d must stay below, using m_1, m_2, b and M.", { positive: ["m_1", "m_2", "b", "M"] }),
      expr("b.1", "B.1", "Potential energy U(theta)", t`(m_R-m_L)g l\sin(\theta)`, t`m_R m_L g l \theta`, "Use m_L, m_R, g, l and theta in radians.", { positive: ["m_R", "m_L", "g", "l"], ranges: { ...robervalRanges, [t`\theta`]: [0, 1] } }),
      expr("b.2", "B.2", "Kinetic energy", t`\frac{1}{2}(I_1+I_2)w^2+\frac{1}{2}(2m+m_L+m_R)l^2w^2`, "I_1 I_2 m m_L m_R l w", "Use w for d theta/dt, I_1, I_2, m, m_L, m_R and l.", { positive: ["I_1", "I_2", "m", "m_L", "m_R", "l", "w"] }),
      expr("b.3", "B.3", "Angular acceleration d^2 theta/dt^2", t`(m_L-m_R)g l\cos(\theta)/${inertia}`, t`m_L m_R g l \theta I_1 I_2 m`, "Enter the angular acceleration from the equation of motion. Use theta in radians.",
        { positive: ["m_L", "m_R", "g", "l", "I_1", "I_2", "m"], ranges: { ...robervalRanges, [t`\theta`]: [0, 1] } }),
      expr("b.4", "B.4", "Sum T_L2 + T_R1", t`(m+m_L)g(I_1+I_2+(2m+2m_R)l^2)/${inertia}-I_1(m_L-m_R)g/${inertia}`, "m m_L m_R g I_1 I_2 l", "Use m, m_L, m_R, g, I_1, I_2 and l.",
        { positive: ["m", "m_L", "m_R", "g", "I_1", "I_2", "l"], ranges: robervalRanges }),
      manual("b.5", "B.5", "Which forces can be calculated", "Answer yes or no for each force and write the equations. Compare with the official answer, no for both. This is self-review."),
      // The official final line drops l^2 in the second term, which its own line (1*) and the given angular acceleration keep.
      expr("b.6", "B.6", "Normal force N", t`(M_T+m_R+m_L)g-(m_L-m_R)^2g l^2/${inertia}`, "M_T m m_L m_R g I_1 I_2 l", "Use M_T, m, m_L, m_R, g, I_1, I_2 and l. The official final line misprints the second term without l^2, and that printed form is also accepted.",
        { positive: ["M_T", "m", "m_L", "m_R", "g", "I_1", "I_2", "l"], ranges: robervalRanges, alternatives: [t`(M_T+m_R+m_L)g-(m_L-m_R)^2g/${inertia}`] }),
      expr("c.1.a", "C.1", "Coefficient A", "I_1+I_2+(m_1+m_2)l^2", "I_1 I_2 m_1 m_2 l", "Use the official scaling, where B is (m_1-m_2)g l. Use I_1, I_2, m_1, m_2 and l.", { positive: ["I_1", "I_2", "m_1", "m_2", "l"] }),
      expr("c.1.b", "C.1", "Coefficient B", "(m_1-m_2)g l", "m_1 m_2 g l", "Use the official scaling, where A is the moment of inertia sum. Use m_1, m_2, g and l.", { positive: ["m_1", "m_2", "g", "l"], ranges: beamRanges }),
      expr("c.1.c", "C.1", "Coefficient C", "-M g d", "M g d", "Use the official scaling, where A is the moment of inertia sum. Use M, g and d.", { positive: ["M", "g", "d"] }),
      expr("c.2", "C.2", "Small oscillation equation", t`-g\sqrt{(m_1-m_2)^2l^2+M^2d^2}\eta/(I_1+I_2+(m_1+m_2)l^2)`, t`g m_1 m_2 l M d \eta I_1 I_2`, "Enter d^2 eta/dt^2 as a multiple of eta. Use g, m_1, m_2, l, M, d, I_1 and I_2.",
        { positive: ["g", "m_1", "m_2", "l", "M", "d", "I_1", "I_2"], ranges: beamRanges }),
      exact("c.3.ratio", "C.3", "Ratio m_1/m_2 for the longest period", 1, "Enter m_1/m_2 for a fixed total mass."),
      expr("c.3.t", "C.3", "Period for empty pans", t`2\pi\sqrt{(I_1+I_2)/(M d g)}`, "I_1 I_2 M d g", "Use I_1, I_2, M, d and g. The official I is I_1 + I_2.", { positive: ["I_1", "I_2", "M", "d", "g"] }),
    ],
  },
  "apho-2026-t2": {
    parts: [
      manual("a.1", "A.1", "Path difference", "Write Delta L_out and compare with the official r dot k_f/k_f. This vector answer is self-review."),
      manual("a.2", "A.2", "Phase difference", "Write Delta phi and compare with the official q dot r. This vector answer is self-review."),
      manual("a.3", "A.3", "Complex amplitude", "Write the total complex amplitude and compare with the official f_0(1 + exp(i q dot r)). This complex answer is self-review."),
      expr("a.4", "A.4", "Intensity of the two electrons", t`2f_0^2(1+\cos(x))`, "f_0 x", "Use f_0 and x for the dot product q dot r.", { positive: ["f_0"] }),
      expr("b.1", "B.1", "Time averaged intensity in the coherence window", t`2I_0(1+(1-\lambda_0|x|/(2\pi L_0))\cos(x))`, t`I_0 \lambda_0 L_0 x`, "Use I_0, lambda_0, L_0 and x for q dot r, with |x| at most 2 pi L_0/lambda_0.",
        { positive: ["I_0", t`\lambda_0`, "L_0"], ranges: { [t`\lambda_0`]: [0.5, 1], L_0: [2, 5], x: [-5, 5] } }),
      expr("b.1.out", "B.1", "Time averaged intensity outside the window", "2I_0", "I_0", "Enter the intensity for |q dot r| above 2 pi L_0/lambda_0. Use I_0.", { positive: ["I_0"] }),
      expr("c.1", "C.1", "Total charge Q_0", t`\rho_0\pi^{3/2}R_0^3`, t`\rho_0 R_0`, "Enter Q_0 in terms of rho_0 and R_0.", { positive: [t`\rho_0`, "R_0"] }),
      expr("c.2", "C.2", "Amplitude A_2(q)", t`Q_0\exp(-q^2R_0^2/4)`, "Q_0 q R_0", "Use Q_0, q and R_0.", { positive: ["Q_0", "q", "R_0"] }),
      num("c.3", "C.3", "Intensity ratio I_2/I_1", Math.exp(-2), "", { absTol: 0.005, relTol: 0, canonical: "e^{-2}", help: "Enter the ratio at q = 2/R_0. The official value is e^-2, about 0.14." }),
      num("d.1.a", "D.1", "Intensity ratio at q_z = pi/(2d)", (1 + Math.exp(-(Math.PI ** 2) / 25)) / 2, "", { absTol: 0.005, relTol: 0, canonical: t`(1+e^{-\pi^2/25})/2`, help: "Enter the ratio. The official value is about 0.84." }),
      num("d.1.b", "D.1", "Intensity ratio at q_z = 2 pi/d", 1, "", { absTol: 0.001, relTol: 0, help: "Enter the ratio, taking the limit." }),
      num("e.1", "E.1", "Intensity ratio I(0.8 t_0)/I(3.6 t_0)", 4, "", { absTol: 0.01, relTol: 0, help: "Enter the ratio." }),
    ],
  },
  "apho-2026-t3": {
    parts: [
      expr("a.1.q", "A.1", "Position q(T_0)", t`A\sin(\delta)-4f_0/\omega_0^2`, t`A \delta f_0 \omega_0`, "Use A, delta, f_0 and omega_0.", { positive: ["A", "f_0", t`\omega_0`], ranges: { [t`\delta`]: [-3, 3] } }),
      expr("a.1.v", "A.1", "Velocity dq/dt at T_0", t`A\omega_0\cos(\delta)`, t`A \omega_0 \delta`, "Use A, omega_0 and delta.", { positive: ["A", t`\omega_0`], ranges: { [t`\delta`]: [-3, 3] } }),
      expr("a.2", "A.2", "Energy change Delta E", t`4m f_0(2f_0/\omega_0^2-A\sin(\delta))`, t`m f_0 \omega_0 A \delta`, "Use m, f_0, omega_0, A and delta.", { positive: ["m", "f_0", t`\omega_0`, "A"], ranges: { [t`\delta`]: [-3, 3] } }),
      expr("a.3.mean", "A.3", "Average absorbed energy", t`8m f_0^2/\omega_0^2`, t`m f_0 \omega_0`, "Use m, f_0 and omega_0.", { positive: ["m", "f_0", t`\omega_0`] }),
      expr("a.3.second", "A.3", "Second moment of Delta E", t`8m^2f_0^2A^2+64m^2f_0^4/\omega_0^4`, t`m f_0 A \omega_0`, "Use m, f_0, A and omega_0.", { positive: ["m", "f_0", "A", t`\omega_0`] }),
      expr("b.1.x", "B.1", "Component M_x", t`-\omega_1`, t`\omega_1`, "Use omega_1.", { positive: [t`\omega_1`] }),
      exact("b.1.y", "B.1", "Component M_y", 0, "Enter M_y."),
      expr("b.1.z", "B.1", "Component M_z", t`-\omega_0-\omega_2`, t`\omega_0 \omega_2`, "Use omega_0 and omega_2.", { positive: [t`\omega_0`, t`\omega_2`] }),
      manual("b.2", "B.2", "Equations in the rotated frame", "Write the three equations and compare with the official equations (3) to (5). This is self-review."),
      expr("b.3.tan", "B.3", "tan Theta", t`\omega_1/${omegaSum}`, t`\omega_0 \omega_1 \omega_2`, "Use omega_0, omega_1 and omega_2.", { positive: [t`\omega_0`, t`\omega_1`, t`\omega_2`] }),
      expr("b.3.omega", "B.3", "Frequency Omega", t`\sqrt{${omegaSum}^2+\omega_1^2}`, t`\omega_0 \omega_1 \omega_2`, "Use omega_0, omega_1 and omega_2.", { positive: [t`\omega_0`, t`\omega_1`, t`\omega_2`] }),
      expr("b.4", "B.4", "Average S_z(t)", t`S_0(\omega_1^2\cos(t\sqrt{${omegaSum}^2+\omega_1^2})+${omegaSum}^2)/(\omega_1^2+${omegaSum}^2)`, t`S_0 \omega_0 \omega_1 \omega_2 t \Theta \Omega`,
        "Use S_0 for the average of S_z(0), omega_0, omega_1, omega_2 and t. The official form S_0(sin^2 Theta cos(Omega t) + cos^2 Theta) in Theta and Omega is also accepted.",
        { positive: ["S_0", t`\omega_0`, t`\omega_1`, t`\omega_2`, "t", t`\Omega`], ranges: { [t`\Theta`]: [0.1, 1.4] }, alternatives: [t`S_0(\sin^2(\Theta)\cos(\Omega t)+\cos^2(\Theta))`] }),
      num("b.5", "B.5", "Product omega_1 T_1", Math.PI / Math.SQRT2, "", { absTol: 0.002, relTol: 0, canonical: t`\pi/\sqrt{2}`, help: "Enter omega_1 T_1." }),
    ],
  },
};
