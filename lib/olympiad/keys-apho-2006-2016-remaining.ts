import "server-only";
import { expression, numeric, review, type ArchiveKeyPart, type OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for the APhO 2006 to 2016 problems that keys-apho-2006-2017.ts leaves unkeyed: apho-2006-t1, apho-2006-t3,
// apho-2009-t2, apho-2009-t3, apho-2011-t1, apho-2011-t3, apho-2012-t2, apho-2013-t2, apho-2014-t1 and apho-2016-t2.
// Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// Where the official print disagrees with its own working, both values are accepted and the help says so.
const t = String.raw;
const label = (part: ArchiveKeyPart, sourcePart: string): ArchiveKeyPart => ({ ...part, sourcePart });
const expr = (id: string, source: string, title: string, key: string, symbols: string, help: string, options: Parameters<typeof expression>[5] = {}) => label(expression(id, title, key, symbols, help, options), source);
const manual = (id: string, source: string, title: string, help: string) => label(review(id, title, help), source);
const num = (id: string, source: string, title: string, target: number, unit: string, options: Parameters<typeof numeric>[4] = {}) => label(numeric(id, title, target, unit, options), source);
const exact = (id: string, source: string, title: string, target: number, help: string, canonical?: string) => num(id, source, title, target, "", { absTol: 0, relTol: 0, help, ...(canonical ? { canonical } : {}) });
// A band from low to high, for the official estimates that only fix an order of magnitude or a printed range.
const band = (id: string, source: string, title: string, low: number, high: number, unit: string, canonical: string, help: string) =>
  num(id, source, title, (low + high) / 2, unit, { absTol: (high - low) / 2, relTol: 0, canonical, help });

export const aphoKeys2006to2016Remaining: Record<string, OlympiadKeyEntry> = {
  "apho-2006-t1": {
    parts: [
      expr("a", "a", "Frequency in the atom frame", t`\omega(1+v_x/c)`, t`\omega v_x c`, "Use omega for the laser angular frequency, v_x for the atom speed and c.", { positive: [t`\omega`, "v_x", "c"] }),
      expr("b.force", "b", "Average force F(v_x)", t`-(\hbar\omega_0/c)(s_0\gamma/2)(1/(1+4(\delta+\omega_0v_x/c)^2/\gamma^2)-1/(1+4(\delta-\omega_0v_x/c)^2/\gamma^2))`, t`\hbar \omega_0 c s_0 \gamma \delta v_x`,
        "Use hbar, omega_0, c, s_0, gamma, delta and v_x, with the official first order Doppler shift omega_0 v_x/c.", { positive: [t`\hbar`, t`\omega_0`, "c", "s_0", t`\gamma`], ranges: { c: [2, 4], [t`\delta`]: [-3, 3], v_x: [0.5, 2] } }),
      expr("b.beta", "b", "Friction coefficient beta", t`-8\hbar\omega_0^2\delta s_0/(\gamma c^2(1+4(\delta/\gamma)^2)^2)`, t`\hbar \omega_0 \delta s_0 \gamma c`, "Use hbar, omega_0, delta, s_0, gamma and c.", { positive: [t`\hbar`, t`\omega_0`, "s_0", t`\gamma`, "c"] }),
      manual("b.sign", "b", "Sign of delta for cooling", "Give the sign of delta that slows the atom and compare with the official answer, delta below zero. This is self-review."),
      band("c", "c", "Quantum temperature T_Q", 1e-7, 1e-5, "K", "1e-6", "Enter kelvin. The question asks for an order of magnitude estimate and the official marking accepts an estimate from the uncertainty principle, which prints about 1e-6 K. Any order of magnitude estimate from 1e-7 to 1e-5 K is accepted."),
      band("d", "d", "Squared recoil momentum", 0.95e-54, 1.3e-54, "kg^2 m^2/s^2", "1e-54", "Enter kg^2 m^2/s^2. The official result prints about 1e-54, and hbar^2 omega_0^2/c^2 gives 1.25e-54 with the given data. Any value from 0.95e-54 to 1.3e-54 is accepted."),
      expr("e", "e", "Parameter x", t`2|\delta|/\gamma`, t`\delta \gamma`, "Use delta and gamma, with delta negative for cooling. The steady state form is unchanged by x to 1/x, so gamma/(2|delta|) is also accepted.", { positive: [t`\gamma`], ranges: { [t`\delta`]: [-3, -0.5] }, alternatives: [t`\gamma/(2|\delta|)`] }),
      num("f.t", "f", "Minimum temperature", 2.34e-4, "K", { relTol: 0.05, help: "Enter kelvin. The official value is hbar gamma/(2 k_B), which is 2.34e-4 K with the given data and is printed as 2.4e-4 K. Both the printed and the correctly rounded values are accepted." }),
      exact("f.ratio", "f", "Ratio delta/gamma at the minimum", -0.5, "Enter delta/gamma.", "-1/2"),
    ],
  },
  "apho-2006-t3": {
    parts: [
      expr("a1", "A1", "Density rho(x)", t`\rho_0(1+P/K)`, t`\rho_0 P K`, "Use rho_0, P for the pressure P(x) and K.", { positive: [t`\rho_0`, "P", "K"] }),
      num("a2", "A2", "Pressure at the bottom P(H)", 1.13e8, "Pa", { relTol: 0.005, help: "Enter pascals." }),
      num("b1", "B1", "Final temperature T", 325, "K", { absTol: 0.5, relTol: 0, help: "Enter kelvin." }),
      exact("b2", "B2", "Pressure ratio P_f/P_i", 1, "Enter the ratio of final to initial pressure."),
      num("b3", "B3", "Heat transferred Q", 1091, "J", { relTol: 0.01, help: "Enter joules transferred from oxygen to hydrogen." }),
      expr("c1", "C1", "Field E_1 on the plate gamma", t`(Q-q)/(2\epsilon_0S)`, t`Q q \epsilon_0 S`, "Use Q, q, epsilon_0 and S.", { positive: ["Q", "q", t`\epsilon_0`, "S"], ranges: { Q: [3, 5], q: [0.5, 2] } }),
      expr("c2.beta", "C2", "Charge Q_beta after the collision", "Q+q/2", "Q q", "Use Q and q.", { positive: ["Q", "q"], ranges: { Q: [3, 5], q: [0.5, 2] } }),
      expr("c2.gamma", "C2", "Charge Q_gamma after the collision", "q/2", "q", "Use q.", { positive: ["q"] }),
      expr("c3", "C3", "Speed v at distance d", t`(Q-q/2)\sqrt{d/(m\epsilon_0S)}`, t`Q q d m \epsilon_0 S`, "Use Q, q, d, m, epsilon_0 and S.", { positive: ["Q", "q", "d", "m", t`\epsilon_0`, "S"], ranges: { Q: [3, 5], q: [0.5, 2] } }),
      manual("d1", "D1", "Types of the lenses", "Mark each lens as + or - and compare with the official answer, both converging. This is self-review."),
      num("d2", "D2", "Difference of powers D_1 - D_2", 3, "diopters", { absTol: 0.01, relTol: 0, help: "Enter diopters." }),
    ],
  },
  "apho-2009-t2": {
    parts: [
      expr("2.1", "2.1", "Induced emf in the circuit equation", "L j+R i", "L j R i", "Enter the emf E from L di/dt + R i = E. Use j for di/dt.", { positive: ["L", "R"] }),
      expr("2.2", "2.2", "Magnetic flux density B", t`\mu_0 N i/\ell`, t`\mu_0 N i \ell`, "Use mu_0, N, i and ell for the solenoid length.", { positive: [t`\mu_0`, "N", "i", t`\ell`] }),
      expr("2.3", "2.3", "Induced emf E", t`\mu_0 N i\omega a^2/(2\ell)`, t`\mu_0 N i \omega a \ell`, "Use mu_0, N, i, omega, a and ell.", { positive: [t`\mu_0`, "N", "i", t`\omega`, "a", t`\ell`] }),
      expr("2.4", "2.4", "Current i(t)", t`i_0\exp((\mu_0Na^2\omega/(2\ell)-R)t/L)`, t`i_0 \mu_0 N a \omega \ell R t L`, "Use i_0 for i(0).",
        { positive: ["i_0", t`\mu_0`, "N", "a", t`\omega`, t`\ell`, "R", "t", "L"], ranges: { [t`\mu_0`]: [0.5, 1], N: [0.5, 1], a: [0.5, 1], [t`\omega`]: [0.5, 1], [t`\ell`]: [1, 2], R: [0.5, 1], t: [0.5, 1], L: [1, 2] } }),
      expr("2.5", "2.5", "Minimum angular velocity", t`2\ell R/(\mu_0Na^2)`, t`\ell R \mu_0 N a`, "Use ell, R, mu_0, N and a.", { positive: [t`\ell`, "R", t`\mu_0`, "N", "a"] }),
      expr("2.6", "2.6", "Applied torque magnitude", t`\mu_0Na^2i_0^2\exp(2(\mu_0Na^2\omega/(2\ell)-R)t/L)/(2\ell)`, t`i_0 \mu_0 N a \omega \ell R t L`, "Use i_0 for i(0). Enter the magnitude.",
        { positive: ["i_0", t`\mu_0`, "N", "a", t`\omega`, t`\ell`, "R", "t", "L"], ranges: { [t`\mu_0`]: [0.5, 1], N: [0.5, 1], a: [0.5, 1], [t`\omega`]: [0.5, 1], [t`\ell`]: [1, 2], R: [0.5, 1], t: [0.5, 1], L: [1, 2] } }),
    ],
  },
  "apho-2009-t3": {
    parts: [
      manual("3.1", "3.1", "Velocity profile v(z)", "Show the given form by integrating once in z. This derivation is self-review."),
      expr("3.2", "3.2", "Constant C", t`-b^2D/(8\eta)`, t`b D \eta`, "Use D for dP/dr, b and eta.", { positive: ["b", t`\eta`] }),
      expr("3.3", "3.3", "Volume flow rate Q", t`-\pi r b^3D/(6\eta)`, t`r b D \eta`, "Use D for dP/dr, r, b and eta.", { positive: ["r", "b", t`\eta`] }),
      expr("3.4", "3.4", "Pressure P(r)", t`P_a+3\eta K\Delta T(R^2-r^2)/(\rho_V\ell b^4)`, t`P_a \eta K \Delta T R r \rho_V \ell b`, "Use P_a, eta, K, ell for the latent heat, rho_V, b, R, r and write Delta T for the temperature difference.",
        { positive: ["P_a", t`\eta`, "K", t`\Delta`, "T", "R", "r", t`\rho_V`, t`\ell`, "b"] }),
      expr("3.5", "3.5", "Vapour layer thickness b", t`(9\eta KR\Delta T/(4\rho_0\rho_V\ell g))^{1/4}`, t`\eta K R \Delta T \rho_0 \rho_V \ell g`, "Use eta, K, R, rho_0, rho_V, ell for the latent heat, g and write Delta T for the temperature difference.",
        { positive: [t`\eta`, "K", "R", t`\Delta`, "T", t`\rho_0`, t`\rho_V`, t`\ell`, "g"] }),
      expr("3.6", "3.6", "Mass rate of vaporization", t`(4\pi^4K^3\rho_V\rho_0g\Delta T^3/(9\eta\ell^3))^{1/4}R^{7/4}`, t`K \rho_V \rho_0 g \Delta T \eta \ell R`, "Enter Q rho_V. Use K, rho_V, rho_0, g, eta, ell, R and write Delta T for the temperature difference.",
        { positive: ["K", t`\rho_V`, t`\rho_0`, "g", t`\Delta`, "T", t`\eta`, t`\ell`, "R"] }),
      expr("3.7", "3.7", "Lifetime of the drop", t`\frac{8}{5}(9\eta\rho_0^3\ell^3/(4K^3\rho_Vg\Delta T^3))^{1/4}R^{5/4}`, t`\eta \rho_0 \ell K \rho_V g \Delta T R`, "Use R for the initial radius, eta, rho_0, ell, K, rho_V, g and write Delta T for the temperature difference.",
        { positive: [t`\eta`, t`\rho_0`, t`\ell`, "K", t`\rho_V`, "g", t`\Delta`, "T", "R"] }),
    ],
  },
  "apho-2011-t1": {
    parts: [
      expr("a", "a", "Mutual inductance M_21", t`\pi\mu_0r^2/(2R)`, t`\mu_0 r R`, "Use mu_0, r and R.", { positive: [t`\mu_0`, "r", "R"] }),
      expr("b", "b", "Induced emf in the larger loop", t`\pi\mu_0r^2j/(2R)`, t`\mu_0 r R j`, "Use j for dI_1/dt, mu_0, r and R.", { positive: [t`\mu_0`, "r", "R", "j"] }),
      expr("c", "c", "Tangential field E at radius R", t`\mu_0r^2j/(4R^2)`, t`\mu_0 r R j`, "Use j for dI_1/dt, mu_0, r and R.", { positive: [t`\mu_0`, "r", "R", "j"] }),
      expr("d", "d", "Impulse on the point charge", t`\mu_0r^2IQ/(4R^2)`, t`\mu_0 r I Q R`, "Enter the magnitude. Use mu_0, r, I, Q and R.", { positive: [t`\mu_0`, "r", "I", "Q", "R"] }),
      expr("e", "e", "Momentum of the charge carriers", t`(m I l/q)(1-(I/(nAqc))^2)^{-1/2}`, "m I l q n A c", "Use m, I, l, q, n, A and c.",
        { positive: ["m", "I", "l", "q", "n", "A", "c"], ranges: { I: [0.5, 1], n: [1, 2], A: [1, 2], q: [1, 2], c: [3, 5] } }),
      expr("f", "f", "Hidden momentum p_hid", t`kQIl^2/(R^2c^2)`, "k Q I l R c", "Use k, Q, I, l, R and c. The official equivalent mu_0 Q I l^2/(4 pi R^2) is also accepted.", { positive: ["k", "Q", "I", "l", "R", "c"], alternatives: [t`\mu_0QIl^2/(4\pi R^2)`] }),
      expr("g.d", "g", "Impulse of part d in terms of mu", t`\mu_0Q\mu/(4\pi R^2)`, t`\mu_0 Q \mu R`, "Use mu for the magnetic moment, mu_0, Q and R.", { positive: [t`\mu_0`, "Q", t`\mu`, "R"] }),
      expr("g.f", "g", "Hidden momentum in terms of mu", t`\mu_0Q\mu/(4\pi R^2)`, t`\mu_0 Q \mu R`, "Use mu for the magnetic moment, mu_0, Q and R. The official form k Q mu/(R^2 c^2) is equal.", { positive: [t`\mu_0`, "Q", t`\mu`, "R"] }),
      manual("h", "h", "True or false statements", "Decide A, B and C and compare with the official answer, A and C true. This is self-review."),
    ],
  },
  "apho-2011-t3": {
    parts: [
      exact("a", "a", "Ratio sigma_L/sigma_t", 0.5, "Enter the ratio of longitudinal to transverse surface tension.", "1/2"),
      expr("b.p", "b", "Pressure P(V)", t`P_0+k(1/r_0-\sqrt{\pi L_0/V})`, "P_0 k r_0 L_0 V", "Use P_0, k, r_0, L_0 and V.", { positive: ["P_0", "k", "r_0", "L_0", "V"] }),
      manual("b.sketch", "b", "Sketch of P - P_0 against V", "Sketch the curve rising from zero towards k/r_0. This graph is self-review."),
      expr("b.max", "b", "Maximal pressure P_max", "P_0+k/r_0", "P_0 k r_0", "Use P_0, k and r_0.", { positive: ["P_0", "k", "r_0"] }),
      manual("c.sketch", "c", "Sketch of P - P_0 for a realistic balloon", "Sketch the rise, fall and second rise and mark the extrema. This graph is self-review."),
      num("c.1", "c", "P - P_0 at r = 1 cm", 3000, "Pa", { relTol: 0.1, help: "Enter pascals. The statement asks for 10% accuracy." }),
      num("c.2", "c", "P - P_0 at r = 2.5 cm", 1200, "Pa", { relTol: 0.1, help: "Enter pascals. The statement asks for 10% accuracy." }),
      expr("d.pc", "d", "Transition pressure P_c", "P_0+a c", "P_0 a c", "Use P_0, a and c.", { positive: ["P_0", "a", "c"] }),
      expr("d.v1", "d", "Volume V_1 before the jump", t`u-\sqrt{b}`, "u b", "Use u and b.", { positive: ["u", "b"], ranges: { u: [3, 5], b: [0.5, 4] } }),
      expr("d.v2", "d", "Volume V_2 after the jump", t`u+\sqrt{b}`, "u b", "Use u and b.", { positive: ["u", "b"], ranges: { u: [3, 5], b: [0.5, 4] } }),
      manual("e", "e", "Sketch with the split", "Sketch the plateau at P_c between V_1 and V_2. This graph is self-review."),
      expr("f", "f", "Length L_thin of the thin domain", t`V_1(V_2-V)/(\pi r_1^2(V_2-V_1))`, "V_1 V_2 V r_1", "Use V_1, V_2, V and r_1.", { positive: ["V_1", "V_2", "V", "r_1"], ranges: { V_1: [1, 2], V_2: [4, 5], V: [2, 4] } }),
      expr("g", "g", "Latent work per unit length", t`\pi r_1^2P_c(V_2-V_1)/V_1`, "r_1 P_c V_1 V_2", "Use r_1, P_c, V_1 and V_2.", { positive: ["r_1", "P_c", "V_1", "V_2"], ranges: { V_1: [1, 2], V_2: [4, 5] } }),
    ],
  },
  "apho-2012-t2": {
    parts: [
      expr("ii.1", "II.1", "Gravitational self energy E_G", "-3G M^2/(5R)", "G M R", "Use G, M and R.", { positive: ["G", "M", "R"] }),
      expr("ii.2", "II.2", "White dwarf radius R_wd", t`\hbar^2\pi^3/(6Gm_e4^{2/3})(3/\pi)^{7/3}2N_e^{5/3}/M^2`, t`\hbar G m_e N_e M`, "Use hbar, G, m_e, N_e and M.", { positive: [t`\hbar`, "G", "m_e", "N_e", "M"] }),
      num("ii.3", "II.3", "White dwarf radius R_wd", 2.28e4, "km", { relTol: 0.02, help: "Enter kilometres." }),
      num("ii.4", "II.4", "Electron separation r_sep", 2.13e-12, "m", { relTol: 0.02, help: "Enter metres." }),
      // The official speed is printed as 1.08e8 m/s (and 1.06e8 m/s with the relativistic correction), but its own formulas
      // h/(2 m_e r_sep) and h/sqrt(4 m_e^2 r_sep^2 + h^2/c^2) give 1.71e8 and 1.48e8 m/s with its r_sep. All four are accepted.
      num("ii.5", "II.5", "Electron speed v", 1.08e8, "m/s", { relTol: 0.02, alternatives: ["1.06e8", "1.71e8", "1.48e8"], help: "Enter metres per second. The official solution prints 1.08e8 m/s, and 1.06e8 m/s with relativistic momentum, but its own formulas give 1.71e8 and 1.48e8 m/s with r_sep = 2.13e-12 m. All four are accepted." }),
      expr("ii.6", "II.6", "Critical mass M_c", t`3(125\pi)^{1/2}/(16m_p^2)(\hbar c/G)^{3/2}`, t`\hbar h c G m_p`, "Use hbar, c, G and m_p. The same result with h/(2 pi) for hbar is also accepted.",
        { positive: [t`\hbar`, "h", "c", "G", "m_p"], alternatives: [t`3(125\pi)^{1/2}/(16m_p^2)(h c/(2\pi G))^{3/2}`] }),
      manual("ii.7", "II.7", "Expand or contract", "Tick expand or contract for M above M_c and compare with the official answer, contract. This is self-review."),
      num("ii.8", "II.8", "Critical mass in solar masses", 6.8, "M_S", { relTol: 0.02, help: "Enter M_c in units of the solar mass. The official value is 1.36e31 kg, or 6.8 M_S." }),
    ],
  },
  "apho-2013-t2": {
    parts: [
      expr("a.1", "A.1", "Acceleration a", "F(1-v^2/c^2)^{3/2}/m", "F v c m", "Use F, v, c and m.", { positive: ["F", "v", "c", "m"], ranges: { v: [0.5, 2], c: [3, 5] } }),
      expr("a.2", "A.2", "Velocity beta(t)", "(F t/(m c))/\\sqrt{1+(F t/(m c))^2}", "F t m c", "Use F, t, m and c.", { positive: ["F", "t", "m", "c"] }),
      expr("a.3", "A.3", "Position x(t)", "(m c^2/F)(\\sqrt{1+(F t/(m c))^2}-1)", "F t m c", "Use F, t, m and c.", { positive: ["F", "t", "m", "c"] }),
      manual("a.4", "A.4", "Constant proper acceleration", "Show that the proper acceleration is F/m. This proof is self-review."),
      expr("a.5", "A.5", "Velocity beta(tau)", t`\tanh(g\tau/c)`, t`g \tau c`, "Use g, tau and c.", { positive: ["g", t`\tau`, "c"] }),
      expr("a.6", "A.6", "Rest frame time t", t`(c/g)\sinh(g\tau/c)`, t`g \tau c`, "Use g, tau and c.", { positive: ["g", t`\tau`, "c"] }),
      expr("b.1", "B.1", "Observed reading t_0", t`(c/g)(1-\exp(-g\tau/c))`, t`g \tau c`, "Use g, tau and c.", { positive: ["g", t`\tau`, "c"] }),
      expr("b.1.limit", "B.1", "Limit of t_0 for long times", "c/g", "c g", "Enter the value t_0 approaches.", { positive: ["c", "g"] }),
      expr("b.2", "B.2", "Observed reading tau_0", t`(c/g)\ln(g t/c+1)`, "g t c", "Use g, t and c.", { positive: ["g", "t", "c"] }),
      manual("b.2.limit", "B.2", "Does tau_0 approach a value", "Say whether tau_0 approaches a value and compare with the official answer, it does not. This is self-review."),
      expr("c.1", "C.1", "Length in the moving frame", t`L\sqrt{1-\beta^2}`, t`L \beta`, "Use L and beta.", { positive: ["L"], ranges: { [t`\beta`]: [0.1, 0.9] } }),
      manual("c.2", "C.2", "Minkowski diagram", "Plot ct against x and draw the x' and ct' axes at gt/c = 1. This drawing is self-review."),
      expr("d.1", "D.1", "Second clock reading tau_2", t`\tau_1`, t`\tau_1`, "Use tau_1.", { positive: [t`\tau_1`] }),
      expr("d.2", "D.2", "Constant C_1", "g L/c^2", "g L c", "Use g, L and c.", { positive: ["g", "L", "c"] }),
      expr("d.3", "D.3", "Constant C_2", "g L/c", "g L c", "Use g, L and c.", { positive: ["g", "L", "c"] }),
      expr("e.1", "E.1", "Fixed point x_p", "-c^2/g_1", "c g_1", "Use c and g_1.", { positive: ["c", "g_1"] }),
      expr("e.2", "E.2", "Proper acceleration g_2", "g_1/(1+g_1L/c^2)", "g_1 L c", "Use g_1, L and c.", { positive: ["g_1", "L", "c"] }),
      expr("e.3", "E.3", "Clock rate ratio", "1+g_1L/c^2", "g_1 L c", "Enter d tau_2/d tau_1. Use g_1, L and c.", { positive: ["g_1", "L", "c"] }),
      num("f.1.r", "F.1", "Orbit radius", 2.66e7, "m", { relTol: 0.01, help: "Enter metres." }),
      num("f.1.v", "F.1", "Orbital speed", 3.87e3, "m/s", { relTol: 0.01, help: "Enter metres per second." }),
      num("f.2.g", "F.2", "General relativistic difference in one day", 4.55e-5, "s", { relTol: 0.01, help: "Enter seconds, positive when the satellite clock runs ahead." }),
      num("f.2.s", "F.2", "Special relativistic difference in one day", -7.18e-6, "s", { relTol: 0.01, help: "Enter seconds, negative when the satellite clock runs behind." }),
      num("f.2.total", "F.2", "Total difference in one day", 3.83e-5, "s", { relTol: 0.01, help: "Enter seconds, positive when the satellite clock runs ahead." }),
      manual("f.2.faster", "F.2", "Which clock is faster", "Name the faster clock and compare with the official answer, the satellite clock. This is self-review."),
      num("f.3", "F.3", "Position error after one day", 1.15e4, "m", { relTol: 0.01, help: "Enter metres." }),
    ],
  },
  "apho-2014-t1": {
    parts: [
      expr("a", "a", "East-west wind u_Y", t`\Omega a(1/\cos(\phi_d)-\cos(\phi_d))`, t`\Omega a \phi_d`, "Use Omega, a and phi_d in radians.", { positive: [t`\Omega`, "a"], ranges: { [t`\phi_d`]: [0.1, 1.2] } }),
      manual("b", "b", "Why angular momentum is not conserved", "Tick the statements and compare with the official answer, (I) and (II). This is self-review."),
      num("c.p", "c", "Wind u_P", 105, "m/s", { relTol: 0.02, help: "Enter metres per second, positive from west to east." }),
      num("c.q", "c", "Wind u_Q", -8.97, "m/s", { relTol: 0.02, help: "Enter metres per second, positive from west to east." }),
      num("c.r", "c", "Wind u_R", 48.1, "m/s", { relTol: 0.02, help: "Enter metres per second, positive from west to east." }),
      manual("c.hemisphere", "c", "Hemisphere with the stronger jet", "Choose the hemisphere and compare with the official answer, the winter hemisphere (I). This is self-review."),
      manual("d", "d", "Coriolis force arrows", "Draw the east-west Coriolis arrows north and south of the equator. This drawing is self-review."),
      manual("e", "e", "Near-surface wind pattern", "Sketch the near-surface winds and compare with the official figure. This drawing is self-review."),
      manual("f", "f", "Order of the pressures", "Order p_A to p_E and compare with the official chain p_E > p_A > p_D > p_B > p_C. This is self-review."),
      num("g", "g", "Temperature T_C", 195, "K", { absTol: 1, relTol: 0, help: "Enter kelvin." }),
      num("h", "h", "Pressure p_B", 220, "hPa", { relTol: 0.01, help: "Enter hectopascals. The exact value is 220.6 and the official printed T_C of 195 K gives 221.4, so both are accepted." }),
      expr("i.a", "i(A)", "Net work per mole W_net", t`R(T_H-T_C)\ln(p_E/p_A)`, "R T_H T_C p_E p_A p_D p_B", "Use R, T_H, T_C and the pressures. The official equivalents R(T_H-T_C)ln(p_D/p_B) and R T_H ln(p_E/p_A) + R T_C ln(p_B/p_D) are also accepted.",
        { positive: ["R", "T_H", "T_C", "p_E", "p_A", "p_D", "p_B"], ranges: { T_H: [3, 5], T_C: [1, 2], p_E: [5, 6], p_A: [4, 5], p_D: [2, 3], p_B: [1, 2] },
          alternatives: [t`R(T_H-T_C)\ln(p_D/p_B)`, t`R T_H\ln(p_E/p_A)+R T_C\ln(p_B/p_D)`] }),
      expr("i.b", "i(B)", "Heat loss per mole Q_loss", t`R T_C\ln(p_D/p_C)`, "R T_C p_D p_C", "Use R, T_C, p_D and p_C.", { positive: ["R", "T_C", "p_D", "p_C"], ranges: { p_D: [2, 3], p_C: [0.5, 1] } }),
      num("j", "j", "Ideal efficiency", 0.35, "", { absTol: 0.005, relTol: 0, help: "Enter the efficiency as a decimal." }),
      manual("k", "k", "Proof that the efficiency is below ideal", "Show every step of the inequality. This proof is self-review."),
      manual("l", "l", "Why the efficiency is lower", "Tick the statements and compare with the official answer, (II) and (III). This is self-review."),
    ],
  },
  "apho-2016-t2": {
    parts: [
      expr("a", "A", "Matter density rho_m(t)", t`\rho_0(a_0/a)^3`, t`\rho_0 a_0 a`, "Use rho_0 for rho_m(t_0), a_0 for a(t_0) and a for a(t).", { positive: [t`\rho_0`, "a_0", "a"] }),
      expr("b", "B", "Radiation density rho_r(t)", t`\rho_0(a_0/a)^4`, t`\rho_0 a_0 a`, "Use rho_0 for rho_r(t_0), a_0 for a(t_0) and a for a(t).", { positive: [t`\rho_0`, "a_0", "a"] }),
      exact("c", "C", "Exponent gamma", -1, "Enter gamma in T proportional to a^gamma."),
      expr("d", "D", "Rate d rho_X/dt", t`-3v(\rho+p)/a`, t`v \rho p a`, "Use v for da/dt, a for a(t), rho for rho_X and p for p_X.", { positive: ["v", t`\rho`, "p", "a"] }),
      expr("e", "E", "Received power P_r", t`A a_e^2P_e/(4\pi a_0^4r^2)`, "A a_e P_e a_0 r", "Use A, P_e, r, a_e for a(t_e) and a_0 for a(t_0).", { positive: ["A", "a_e", "P_e", "a_0", "r"] }),
      manual("f", "F", "Relation for da/dt", "Write the energy relation for the shell and compare with the official form with its integration constant. This is self-review."),
      manual("g", "G", "Accelerating or decelerating", "Choose (a) or (b) and compare with the official answer, (b) decelerating. This is self-review."),
    ],
  },
};
