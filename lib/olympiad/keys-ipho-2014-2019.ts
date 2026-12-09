import "server-only";
import { expression, numeric, review, type ArchiveKeyPart, type OlympiadKeyEntry } from "../archive-grading/definitions";

// Keys for IPhO 2014 to 2019, ids ipho-2014-t1 to ipho-2019-t3. Only those ids belong in this file.
// Keys follow the official solution PDF as written: its answers, its symbols and its approximations. Do not correct,
// simplify or extend the official result. A part the PDF does not answer in closed form gets review(), not a guessed key.
// An entry is the plain parts array, as in keys-batch-5.ts, or { referenceNotation, parts } to show one short line
// above the boxes naming the symbols they use. Add an id here and run the build script. Nothing else needs editing.
const t = String.raw;
const label = (part: ArchiveKeyPart, sourcePart: string): ArchiveKeyPart => ({ ...part, sourcePart });
const expr = (id: string, source: string, title: string, key: string, symbols: string, help: string, options: Parameters<typeof expression>[5] = {}) =>
  label(expression(id, title, key, symbols, help, options), source);
/** A value read from the official solution. relTol stays at the default unless the solution gives fewer figures or an accepted range. */
/** Very large values print as long digit strings, so their canonical and wrong forms are written in scientific notation. */
const sci = (value: number) => { const [m, e] = value.toExponential().split("e"); return m + t`\times10^{` + Number(e) + "}"; };
const num = (id: string, source: string, title: string, target: number, unit: string, help: string, relTol = 0.01) => {
  const part = numeric(id, title, target, unit, { relTol, help, ...(Math.abs(target) >= 1e14 ? { canonical: sci(target) } : {}) });
  return label(Math.abs(target) >= 1e14 ? { ...part, wrong: [sci(Number((target * 3).toPrecision(4)))] } as ArchiveKeyPart : part, source);
};
const within = (id: string, source: string, title: string, target: number, unit: string, absTol: number, help: string) =>
  label(numeric(id, title, target, unit, { absTol, relTol: 0, help }), source);
const exact = (id: string, source: string, title: string, target: number, help: string) =>
  label(numeric(id, title, target, "", { absTol: 1e-9, relTol: 0, help }), source);
const manual = (id: string, source: string, title: string, help: string) => label(review(id, title, help), source);

/** Common spellings of the same symbol. An alias is added only when the part has no other symbol by that name. */
const variants: Record<string, string[]> = {
  [t`\epsilon_0`]: [t`\varepsilon_0`], [t`\epsilon_r`]: [t`\varepsilon_r`], [t`\phi`]: [t`\varphi`], [t`\ell`]: ["l"], [t`\ell_0`]: ["l_0"],
  [t`\tau_{cr}`]: [t`\tau_{\rm cr}`, t`\tau_{\mathrm{cr}}`, t`\tau_{\text{cr}}`], [t`\omega_{ss}`]: [t`\omega_{\rm ss}`, t`\omega_{\mathrm{ss}}`],
};
const withVariants = (part: ArchiveKeyPart): ArchiveKeyPart => ({
  ...part, symbols: part.symbols.map(symbol => ({ ...symbol, aliases: [...symbol.aliases, ...(variants[symbol.latex] ?? []).filter(alias => !part.symbols.some(other => other.latex === alias))] })),
});
const keys: Record<string, OlympiadKeyEntry> = {
  "ipho-2014-t3": {
    parts: [
      exact("a1.n0", "A1", "Constant n_0", 0, "Enter the value of n_0."),
      expr("a1.a", "A1", "Constant a", t`\sqrt{Z_{ext}/r}`, t`Z_{ext} r`, "Use Z_ext and r.", { positive: ["Z_{ext}", "r"] }),
      expr("a1.b", "A1", "Constant b", t`\sqrt{r Z_{ext}}`, t`Z_{ext} r`, "Use Z_ext and r.", { positive: ["Z_{ext}", "r"] }),
      num("a2", "A2", "Equilibrium electron density with both ionizers", 20.0e10, "cm^-3", "Enter the number density in cm^-3, for example 20e10."),
      expr("a3", "A3", "Current I", t`e\beta^2U^2S/(rL^3)*(\sqrt{1+4rZ_{ext}L^4/(\beta^2U^2)}-1)`, t`e \beta U S r L Z_{ext}`, "Use e for the elementary charge, beta, U, S, r, L and Z_ext.", { positive: ["e", t`\beta`, "U", "S", "r", "L", "Z_{ext}"] }),
      expr("a4", "A4", "Resistivity at low voltage", t`\frac{1}{2e\beta}\sqrt{r/Z_{ext}}`, t`e \beta r Z_{ext}`, "Use e, beta, r and Z_ext.", { positive: ["e", t`\beta`, "r", "Z_{ext}"] }),
      expr("b1.a1", "B1", "Constant A_1", t`\alpha`, t`\alpha`, "Use alpha.", { positive: [t`\alpha`] }),
      expr("b1.a2", "B1", "Constant A_2", t`-eZ_{ext}S/\alpha`, t`e Z_{ext} S \alpha`, "Use e, Z_ext, S and alpha.", { positive: ["e", "Z_{ext}", "S", t`\alpha`] }),
      expr("b2.b1", "B2", "Constant B_1", "-C_1", "C_1", "Use C_1."),
      expr("b2.b2", "B2", "Constant B_2", t`\alpha`, t`\alpha`, "Use alpha.", { positive: [t`\alpha`] }),
      exact("b3", "B3", "Ion current I_i(L) at the anode", 0, "Enter the value of I_i at x = L."),
      expr("b4", "B4", "Ratio I_e(0)/I_i(0) at the cathode", t`\gamma`, t`\gamma`, "Enter the ratio of the electron current to the ion current at x = 0.", { positive: [t`\gamma`] }),
      expr("b5", "B5", "Total current I", t`eZ_{ext}S/\alpha*(1/(\exp(-\alpha L)(1+\gamma)-\gamma)-1)`, t`e Z_{ext} S \alpha L \gamma`, "Use e, Z_ext, S, alpha, L and gamma. Write the exponential as exp(-alpha L).", { positive: ["e", "Z_{ext}", "S", t`\alpha`, "L", t`\gamma`], ranges: { L: [0.01, 0.1] } }),
      expr("b6", "B6", "Critical length L_cr", t`\frac{1}{\alpha}\ln(1+1/\gamma)`, t`\alpha \gamma`, "Use alpha and gamma.", { positive: [t`\alpha`, t`\gamma`] }),
    ],
  },
  "ipho-2015-t1": {
    parts: [
      num("a1", "A1", "Solar surface temperature T_s", 5.76e3, "K", "Enter kelvin."),
      expr("a2", "A2", "Incident power P_in", t`12\pi k_B^4T_s^4AR^2/(c^2h^3d^2)`, t`k_B T_s A R d c h`, "Use k_B, T_s, A, R for the solar radius, d for the Earth-Sun distance, c and h.", { positive: ["k_B", "T_s", "A", "R", "d", "c", "h"] }),
      expr("a3", "A3", "Photon number rate n_gamma(nu)", t`AR^2/d^2*2\pi/c^2*\nu^2\exp(-h\nu/(k_BT_s))`, t`A R d c \nu h k_B T_s`, "Use A, R for the solar radius, d for the Earth-Sun distance, c, nu, h, k_B and T_s.", { positive: ["A", "R", "d", "c", t`\nu`, "h", "k_B", "T_s"] }),
      expr("a4", "A4", "Useful output power P_out", t`2\pi k_B^4T_s^4/(c^2h^3)*AR^2/d^2*x_g(x_g^2+2x_g+2)\exp(-x_g)`, t`k_B T_s c h A R d x_g`, "Use k_B, T_s, c, h, A, R for the solar radius, d for the Earth-Sun distance and x_g.", { positive: ["k_B", "T_s", "c", "h", "A", "R", "d", "x_g"] }),
      expr("a5", "A5", "Efficiency eta(x_g)", t`x_g/6*(x_g^2+2x_g+2)\exp(-x_g)`, "x_g", "Use x_g.", { positive: ["x_g"] }),
      expr("a6.zero", "A6", "Slope of eta at x_g = 0", "1/3", "", "Enter the slope as a number."),
      exact("a6.infinity", "A6", "Slope of eta as x_g goes to infinity", 0, "Enter the limiting slope."),
      manual("a6.sketch", "A6", "Sketch of eta against x_g", "Sketch eta(x_g) showing eta = 0 at both ends and a single maximum. Compare with the official figure."),
      expr("a7.cubic", "A7", "Cubic p(x_g) whose root is x_0", "x_g^3-x_g^2-2x_g-2", "x_g", "Enter the left side of p(x_g) = 0 with leading coefficient 1."),
      within("a7.x0", "A7", "Value of x_0", 2.27, "", 0.25, "The question asks for x_0 within plus or minus 0.25."),
      num("a7.eta", "A7", "Maximum efficiency eta(x_0)", 0.457, "", "Enter a number from 0 to 1."),
      num("a8", "A8", "Silicon cell efficiency eta_Si", 0.457, "", "Enter a number from 0 to 1."),
      expr("a9", "A9", "Gravitational potential energy Omega", t`-3GM^2/(5R)`, "G M R", "Use G, M and R for the solar mass and radius.", { positive: ["G", "M", "R"] }),
      num("a10", "A10", "Kelvin-Helmholtz time tau_KH", 1.88e7, "years", "Enter years."),
      num("b1", "B1", "Neutrino flux density Phi_nu", 6.8e14, "m^-2 s^-1", "Enter the flux in m^-2 s^-1."),
      expr("b2", "B2", "Converted fraction f", t`\frac{6}{5}(1-N_2/N_1)`, "N_1 N_2", "Use N_1 and N_2.", { positive: ["N_1", "N_2"] }),
      expr("b3", "B3", "Energy imparted E_imparted", t`\alpha t+(n/\sqrt{n^2-1}-1)m_ec^2`, t`\alpha t n m_e c`, "Use alpha, t for Delta t, n, m_e and c.", { positive: [t`\alpha`, "t", "m_e", "c"], ranges: { n: [1.1, 2] } }),
      num("b4.v", "B4", "Rms speed V_Be", 2.01e5, "m/s", "Enter metres per second."),
      num("b4.t", "B4", "Core temperature T_c", 1.13e7, "K", "Enter kelvin."),
    ],
  },
  "ipho-2015-t2": {
    parts: [
      expr("a1", "A1", "Speed v_2", t`\sqrt{v_1^2-2V_0/m}`, "v_1 V_0 m", "Use v_1, V_0 and m.", { positive: ["v_1", "V_0", "m"], ranges: { v_1: [3, 5], V_0: [0.1, 1], m: [1, 2] } }),
      expr("a2", "A2", "Speed v_2 from the angles", t`v_1\sin(\theta_1)/\sin(\theta_2)`, t`v_1 \theta_1 \theta_2`, "Use v_1, theta_1 and theta_2.", { positive: ["v_1"], ranges: { [t`\theta_1`]: [0.2, 1.3], [t`\theta_2`]: [0.2, 1.3] } }),
      expr("a3.action", "A3", "Action A(alpha)", t`mv_1\sqrt{x_1^2+\alpha^2}+mv_2\sqrt{(x_0-x_1)^2+(y_0-\alpha)^2}`, t`m v_1 v_2 x_0 x_1 y_0 \alpha`, "Use m, v_1, v_2, x_0, x_1, y_0 and alpha.", { positive: ["m", "v_1", "v_2"] }),
      expr("a3.ratio", "A3", "Ratio v_1/v_2", t`(y_0-\alpha)\sqrt{x_1^2+\alpha^2}/(\alpha\sqrt{(x_0-x_1)^2+(y_0-\alpha)^2})`, t`x_0 x_1 y_0 \alpha`, "Use x_0, x_1, y_0 and alpha.", { ranges: { x_0: [3, 4], x_1: [1, 2], y_0: [3, 4], [t`\alpha`]: [1, 2] } }),
      expr("b1", "B1", "Ratio sin(i_1)/sin(i_2)", "n_2/n_1", "n_1 n_2", "Enter sin(i_1)/sin(i_2) in terms of n_1 and n_2.", { positive: ["n_1", "n_2"] }),
      expr("b2", "B2", "Slope dy/dx", t`-\sqrt{(n/(n_0\sin(i_0)))^2-1}`, "n n_0 i_0", "Use n for n(y), n_0 and i_0.", { ranges: { n: [1.6, 2], n_0: [1, 1.5], i_0: [1, 1.5] } }),
      expr("b3", "B3", "Trajectory x(y)", t`n_0/k*\ln((n_0-ky)/n_0+\sqrt{((n_0-ky)/n_0)^2-1})`, "n_0 k y", "Use n_0, k and y. The beam moves to negative y.", { ranges: { n_0: [1, 2], k: [0.05, 0.2], y: [-5, -1] } }),
      num("b4", "B4", "Landing point x_0", 24.0, "cm", "Enter centimetres."),
      expr("c1", "C1", "Phase change Delta phi", t`2\pi A/h`, "A h", "Use A for Delta A and h for the Planck constant.", { positive: ["A", "h"] }),
      exact("c2", "C2", "Phase difference Delta phi_CD", 0, "Enter the value to first order."),
      num("d1", "D1", "Accelerating potential U_1", 1.139e3, "V", "Enter volts."),
      num("d2", "D2", "Phase factor beta", 5.13, "", "Enter beta."),
      num("d3", "D3", "Nearest null Delta y", -16.2, "μm", "Enter micrometres, signed as in the official solution. Negative means below P."),
      num("d4", "D4", "Minimum flux density I_min", 4, "10^19 m^-2 s^-1", "Enter the flux in units of 10^19 electrons per square metre per second, so 1e19 is entered as 1."),
    ],
  },
  "ipho-2015-t3": {
    parts: [
      num("a1", "A1", "Fission energy Delta E", 208.684, "MeV", "Enter MeV."),
      num("a2", "A2", "Number density N of U-235", 1.702e26, "m^-3", "Enter per cubic metre. The official range is 1.650 to 1.750 times 10^26.", 0.03),
      num("a3", "A3", "Heat production rate Q", 4.917e8, "W/m^3", "Enter watts per cubic metre. The official range is 4.800 to 5.000 times 10^8.", 0.025),
      expr("a4", "A4", "Temperature difference T_c minus T_s", t`Qa^2/(4\lambda)`, t`Q a \lambda`, "Include the factor k = 1/4. Use Q, a and lambda.", { positive: ["Q", "a", t`\lambda`] }),
      num("a5", "A5", "Upper limit a_u on the pin radius", 8.267e-3, "m", "Enter metres."),
      manual("b1", "B1", "Collision in the CM frame", "Sketch the collision in the CM frame with velocities v_b minus v_m, v_a minus v_m, minus v_m and the angle theta. Compare with the official figure."),
      expr("b2.v", "B2", "Neutron speed v in the CM frame", "Av_b/(A+1)", "A v_b", "Use A and v_b.", { positive: ["A", "v_b"] }),
      expr("b2.big-v", "B2", "Moderator atom speed V in the CM frame", "v_b/(A+1)", "A v_b", "Use A and v_b.", { positive: ["A", "v_b"] }),
      expr("b3", "B3", "G(alpha, theta)", t`((1+\alpha)+(1-\alpha)\cos(\theta))/2`, t`\alpha \theta`, "Use alpha and theta.", { ranges: { [t`\alpha`]: [0.1, 0.9] } }),
      num("b4", "B4", "Maximum fractional energy loss f_l", 0.181, "", "Enter a fraction. The official range is 0.170 to 0.190.", 0.055),
      num("c1.r", "C1", "Reactor radius R", 3.175, "m", "Enter metres."),
      num("c1.h", "C1", "Reactor height H", 5.866, "m", "Enter metres."),
      within("c2.fn", "C2", "Number of fuel channels F_n", 387, "", 7, "Enter a whole number. The official range is 380 to 394."),
      num("c2.m", "C2", "Mass M of UO2", 9.892e4, "kg", "Enter kilograms. The official range is 9.000 to 10.00 times 10^4.", 0.091),
    ],
  },
  "ipho-2016-t1": {
    parts: [
      expr("a1", "A.1", "Distance b", t`r_1\sin(\Theta)/\sin(\phi)`, t`r_1 \Theta \phi`, "Use r_1, Theta and phi.", { positive: ["r_1"], ranges: { [t`\Theta`]: [0.1, 1], [t`\phi`]: [0.1, 1] } }),
      expr("a2", "A.2", "Moment of inertia I_S from the period", t`MgbT^2/(4\pi^2)`, "M g b T", "Use M, g, b and T.", { positive: ["M", "g", "b", "T"] }),
      expr("a3", "A.3", "Distance d", t`bM/(\pi h_2r_2^2(\rho_2-\rho_1))`, t`b M h_2 r_2 \rho_1 \rho_2`, "Use b, M, h_2, r_2, rho_1 and rho_2.", { positive: ["b", "M", "h_2", "r_2"], ranges: { [t`\rho_1`]: [1, 2], [t`\rho_2`]: [3, 4] } }),
      expr("a4", "A.4", "Moment of inertia I_S from the geometry", t`\pi h_1\rho_1r_1^4/2+\pi h_2(\rho_2-\rho_1)r_2^4/2+b^2M^2/(\pi r_2^2h_2(\rho_2-\rho_1))`, t`h_1 \rho_1 r_1 h_2 \rho_2 r_2 b M`, "Use h_1, rho_1, r_1, h_2, rho_2, r_2, b and M.", { positive: ["h_1", "r_1", "h_2", "r_2", "b", "M"], ranges: { [t`\rho_1`]: [1, 2], [t`\rho_2`]: [3, 4] } }),
      expr("a5.r2", "A.5", "Disk radius r_2", t`\sqrt{2/(M-\pi r_1^2h_1\rho_1)*(MbgT^2/(4\pi^2)-\pi h_1\rho_1r_1^4/2-b^2M^2/(M-\pi r_1^2h_1\rho_1))}`, t`M r_1 h_1 \rho_1 b g T`, "Use M, r_1, h_1, rho_1, b, g and T.", { ranges: { M: [10, 20], r_1: [0.1, 0.2], h_1: [0.1, 0.2], [t`\rho_1`]: [1, 2], b: [0.01, 0.02], g: [9, 10], T: [5, 10] } }),
      expr("a5.h2", "A.5", "Disk thickness h_2", t`(M-\pi r_1^2\rho_1h_1)/(\pi r_2^2(\rho_2-\rho_1))`, t`M r_1 \rho_1 h_1 r_2 \rho_2`, "Use M, r_1, rho_1, h_1, r_2 and rho_2.", { ranges: { M: [10, 20], r_1: [0.1, 0.2], h_1: [0.1, 0.2], r_2: [0.05, 0.1], [t`\rho_1`]: [1, 2], [t`\rho_2`]: [3, 4] } }),
      expr("b1", "B.1", "Angular frequency omega_ss", t`\sqrt{g_E/R}`, "g_E R", "Use g_E and R.", { positive: ["g_E", "R"] }),
      expr("b2", "B.2", "Oscillation frequency omega_E on Earth", t`\sqrt{k/m}`, "k m", "Use k and m.", { positive: ["k", "m"] }),
      expr("b3", "B.3", "Oscillation frequency omega on the station", t`\sqrt{k/m-\omega_{ss}^2}`, t`k m \omega_{ss}`, "Use k, m and omega_ss.", { ranges: { k: [5, 10], m: [1, 2], [t`\omega_{ss}`]: [0.1, 1] } }),
      expr("b4", "B.4", "Oscillation frequency with height dependent gravity", t`\sqrt{k/m-2g_E/R_E}`, "k m g_E R_E", "Use k, m, g_E and R_E.", { ranges: { k: [5, 10], m: [1, 2], g_E: [1, 2], R_E: [10, 20] } }),
      expr("b5", "B.5", "Station radius R", "R_E/2", "R_E", "Use R_E.", { positive: ["R_E"] }),
      expr("b6.v", "B.6", "Horizontal velocity v_x", t`2H\omega_{ss}`, t`H \omega_{ss}`, "Enter the magnitude. Use H and omega_ss.", { positive: ["H", t`\omega_{ss}`] }),
      expr("b6.d", "B.6", "Horizontal displacement d_x", t`\frac{2}{3}\sqrt{2H^3/R}`, "H R", "Enter the magnitude. Use H and R.", { positive: ["H", "R"] }),
      num("b7", "B.7", "Lower bound on H/R", 0.871, "", "Enter the ratio H/R."),
      expr("b8.x", "B.8", "Horizontal position x(t)", t`2\omega_{ss}d/\omega*\sin(\omega t)-2\omega_{ss}dt`, t`\omega_{ss} d \omega t`, "Use omega_ss, d, omega and t with the Coriolis sign convention of the official solution.", { positive: [t`\omega_{ss}`, "d", t`\omega`] }),
      expr("b8.y", "B.8", "Vertical position y(t)", t`-d\cos(\omega t)`, t`d \omega t`, "Use d, omega and t.", { positive: ["d", t`\omega`] }),
      manual("b8.sketch", "B.8", "Trajectory sketch", "Sketch the trajectory with peaks and cusps at y = d and y = minus d and cusps spaced 4 pi omega_ss d / omega apart. Compare with the official figure."),
    ],
  },
  "ipho-2016-t2": [
    num("a1.roff", "A.1", "R_off", 10.0, "Ω", "Enter ohms."),
    num("a1.ron", "A.1", "R_on", 1.00, "Ω", "Enter ohms."),
    num("a1.rint", "A.1", "R_int", 2.00, "Ω", "Enter ohms."),
    num("a1.i0", "A.1", "I_0", 6.00, "A", "Enter amperes."),
    exact("a2.r3", "A.2", "Number of stationary states for R = 3.00 Ω", 1, "Enter a whole number."),
    manual("a2.r1", "A.2", "Number of stationary states for R = 1.00 Ω", "The official answer lists every possible count, depending on E. Compare your list with the worked solution."),
    num("a3.i", "A.3", "Stationary current", 3.00, "A", "Enter amperes."),
    num("a3.u", "A.3", "Stationary voltage", 6.00, "V", "Enter volts."),
    manual("a4", "A.4", "Stability of the stationary state", "State stable or unstable with your reasoning and compare with the worked solution."),
    manual("b1", "B.1", "Oscillation cycle on the I-V graph", "Draw the cycle with vertical jumps at U_h and U_th and the direction of motion on each branch. Compare with the official figure."),
    num("b2.ton", "B.2", "Time on the switched on branch t_on", 2.41e-6, "s", "Enter seconds."),
    num("b2.toff", "B.2", "Time on the switched off branch t_off", 3.71e-6, "s", "Enter seconds."),
    num("b2.t", "B.2", "Period T", 6.12e-6, "s", "Enter seconds."),
    num("b3", "B.3", "Average power P", 19.3, "W", "Enter watts. This key uses the official estimate from the mean of U_h and U_th on the switched on branch. Other reasonable estimates are compared with the worked solution.", 0.05),
    num("b4", "B.4", "Antenna length s", 459, "m", "Enter metres."),
    num("c1.u", "C.1", "Initial stationary voltage", 9.23, "V", "Enter volts."),
    manual("c1.sketch", "C.1", "Voltage against time sketches", "Sketch U(t) for both pulse lengths and compare with the official figures."),
    num("c2", "C.2", "Critical time tau_crit", 9.36e-7, "s", "Enter seconds."),
    manual("c3", "C.3", "Is the circuit a neuristor", "Answer yes or no with your reasoning and compare with the worked solution."),
  ],
  "ipho-2017-t2": {
    parts: [
      expr("a1", "A.1", "Equilibrium temperature T_e", t`(m_wc_{vw}T_w+m_mc_{vm}T_m)/(m_wc_{vw}+m_mc_{vm})`, t`m_w c_{vw} T_w m_m c_{vm} T_m`, "Use m_w, c_vw, T_w, m_m, c_vm and T_m, with c_vw and c_vm the specific heats.", { positive: ["m_w", "c_{vw}", "T_w", "m_m", "c_{vm}", "T_m"] }),
      expr("a2", "A.2", "Equilibrium pressure p_e", t`R/v_e*(m_wc_{vw}T_w+m_mc_{vm}T_m)/(m_wc_{vw}+m_mc_{vm})`, t`R v_e m_w c_{vw} T_w m_m c_{vm} T_m`, "Use R, v_e, m_w, c_vw, T_w, m_m, c_vm and T_m.", { positive: ["R", "v_e", "m_w", "c_{vw}", "T_w", "m_m", "c_{vm}", "T_m"] }),
      expr("a3", "A.3", "Gas velocity u_rel", t`\kappa\sqrt{pV/m}`, t`\kappa p V m`, "Use kappa, p, V and m.", { positive: [t`\kappa`, "p", "V", "m"] }),
      num("b1", "B.1", "P-wave velocity in the crust", 5.75, "km/s", "Enter km/s. The official reading of the arrival time is 4.5 to 5.5 s.", 0.15),
      num("b2.direct", "B.2", "Travel time of the direct wave", 86.9, "s", "Enter seconds."),
      num("b2.reflected", "B.2", "Travel time of the reflected wave", 87.3, "s", "Enter seconds."),
      num("b3", "B.3", "P-wave velocity in the mantle", 7.1, "km/s", "Enter km/s.", 0.02),
      manual("b4", "B.4", "Distance to the hypocenter", "Give the distance in terms of p, v_0 and a and compare with the worked solution."),
      manual("b5", "B.5", "Travel time T as an integral over z", "Write T as an integral over z and compare with the worked solution."),
      num("b6", "B.6", "Travel time from three layers", 151.64, "s", "Enter seconds. The official value uses u_i = 1/v_i rounded to four decimals."),
      expr("c1", "C.1", "Potential energy E_p", t`h^2\rho\lambda Lg/4`, t`h \rho \lambda L g`, "Use h, rho, lambda, L and g.", { positive: ["h", t`\rho`, t`\lambda`, "L", "g"] }),
      expr("c2", "C.2", "Tsunami speed", t`\sqrt{gd}`, "g d", "Use g and d.", { positive: ["g", "d"] }),
      expr("c3", "C.3", "Amplitude A(d)", "A_0(d_0/d)^{1/4}", "A_0 d_0 d", "Use A_0, d_0 and d.", { positive: ["A_0", "d_0", "d"] }),
    ],
  },
  "ipho-2017-t3": {
    parts: [
      expr("a1", "A.1", "Constant A_1", t`8\pi G/3`, "G", "Use G.", { positive: ["G"] }),
      exact("a2", "A.2", "Constant A_2", 3, "Enter a number."),
      expr("a3.r", "A.3", "w for radiation", "1/3", "", "Enter a number."),
      exact("a3.m", "A.3", "w for nonrelativistic matter", 0, "Enter a number."),
      exact("a3.l", "A.3", "w for constant energy density", -1, "Enter a number."),
      expr("a4.radiation", "A.4", "a(t) for radiation", t`(2H_0)^{1/2}t^{1/2}`, "H_0 t", "Use H_0 and t with a_0 = 1.", { positive: ["H_0", "t"] }),
      expr("a4.matter", "A.4", "a(t) for nonrelativistic matter", t`(3H_0/2)^{2/3}t^{2/3}`, "H_0 t", "Use H_0 and t with a_0 = 1.", { positive: ["H_0", "t"] }),
      expr("a4.constant", "A.4", "a(t) for constant energy density", t`\exp(H_0(t-t_0))`, "H_0 t t_0", "Use H_0, t and t_0 with a_0 = 1.", { positive: ["H_0"] }),
      expr("a5", "A.5", "Curvature k", t`R_0^2/c^2*a^2H^2(\Omega-1)`, t`R_0 c a H \Omega`, "Use R_0, c, a, H and Omega.", { positive: ["R_0", "c", "a", "H"] }),
      manual("a6", "A.6", "Range of Omega for each k", "Give the range of Omega for k = +1, 0 and minus 1 and compare with the worked solution."),
      expr("b1", "B.1", "Omega minus 1 for radiation or matter", t`Kt^{2(1-p)}`, "K t p", "Use K for the constant k tilde, t and the exponent p of a = a_0 (t/t_0)^p.", { positive: ["K", "t"], ranges: { p: [0.4, 0.8] } }),
      expr("b2", "B.2", "Omega minus 1 for constant energy density", t`k/H^2*t^{-2Ht}`, "k H t", "Enter the result as printed in the official solution. Use k, H and t.", { positive: ["k", "H", "t"], ranges: { H: [0.1, 1], t: [0.5, 2] } }),
      manual("b3", "B.3", "Conditions implied by inflation", "Show the negative pressure, accelerated expansion and decreasing Hubble radius and compare with the worked solution."),
      manual("b4", "B.4", "Condition epsilon < 1", "Show that a decreasing Hubble radius means epsilon < 1 and compare with the worked solution."),
      expr("c1.epsilon", "C.1", "Slow-roll epsilon", "M^2/2*(W/V)^2", "M W V", "Use M for M_pl, V and W for V prime.", { positive: ["M", "V"] }),
      expr("c1.eta", "C.1", "Slow-roll eta_V", "M^2U/V", "M U V", "Use M for M_pl, V and U for V double prime.", { positive: ["M", "V"] }),
      expr("c1.dn", "C.1", "dN/dphi", "-V/(M^2W)", "M V W", "Use M for M_pl, V and W for V prime.", { positive: ["M", "V", "W"] }),
      expr("d1", "D.1", "Field at the end of inflation phi_end", t`nM/\sqrt{2}`, "n M", "Use n and M for M_pl.", { positive: ["n", "M"] }),
      expr("d2.r", "D.2", "Tensor ratio r", "16n/(n-4N)", "n N", "Use n and N.", { ranges: { n: [-8, -2], N: [40, 80] } }),
      expr("d2.ns", "D.2", "Spectral index n_s", "1-2(n+2)/(n-4N)", "n N", "Use n and N.", { ranges: { n: [-8, -2], N: [40, 80] } }),
      manual("d2.n", "D.2", "Integer n closest to the observations", "Estimate n for N = 60 and check it against r < 0.12. Compare with the worked solution."),
    ],
  },
  "ipho-2018-t1": {
    parts: [
      exact("a1.n", "A.1", "Exponent n", 3, "Enter a whole number."),
      expr("a1.alpha", "A.1", "Constant alpha", "GM_2^3/(M_1+M_2)^2", "G M_1 M_2", "Use G, M_1 and M_2.", { positive: ["G", "M_1", "M_2"] }),
      expr("a2", "A.2", "Kinetic term A(mu, Omega, L)", t`\mu L^2\Omega^2/2`, t`\mu L \Omega`, "Use mu, L and Omega.", { positive: [t`\mu`, "L", t`\Omega`] }),
      expr("a3", "A.3", "Constant beta", "-1/2", "", "Enter a number."),
      expr("b1.k", "B.1", "Constant k", t`2\Omega`, t`\Omega`, "Use Omega.", { positive: [t`\Omega`] }),
      expr("b1.a1", "B.1", "Constant a_1", "1/3", "", "Enter a number."),
      expr("b1.a2", "B.1", "Constant a_2", "1/3", "", "Enter a number."),
      expr("b1.a3", "B.1", "Constant a_3", "-2/3", "", "Enter a number."),
      exact("b1.b1", "B.1", "Constant b_1", 1, "Enter a number."),
      exact("b1.b2", "B.1", "Constant b_2", -1, "Enter a number."),
      exact("b1.b3", "B.1", "Constant b_3", 0, "Enter a number."),
      exact("b1.c12", "B.1", "Constant c_12 = c_21", 1, "Enter a number. All other c_ij are 0."),
      expr("b2", "B.2", "Constant xi", "32/5", "", "Enter a number."),
      expr("b3", "B.3", "Chirp mass M_c", t`(\mu^3M^2)^{1/5}`, t`\mu M`, "Use mu and M.", { positive: [t`\mu`, "M"] }),
      exact("b4", "B.4", "Exponent p", 1, "Enter a number."),
      num("b5.mc", "B.5", "Chirp mass M_c", 30, "solar masses", "Enter solar masses. This is an estimate read from the figure.", 0.1),
      num("b5.m", "B.5", "Total mass M", 69, "solar masses", "Enter solar masses. This is an estimate read from the figure.", 0.1),
      num("b6.l", "B.6", "Separation L at collision", 5e2, "km", "Enter kilometres. This is an order of magnitude estimate.", 0.2),
      num("b6.ratio", "B.6", "Ratio R_sun/R_max", 3e3, "", "Enter the ratio. This is an order of magnitude estimate.", 0.2),
      num("b6.v", "B.6", "Ratio v_col/c", 0.2, "", "Enter the ratio. This is an order of magnitude estimate.", 0.25),
    ],
  },
  "ipho-2018-t2": {
    parts: [
      expr("a1", "A.1", "Radius r", t`\sqrt{2Km}/(eB)`, "K m e B", "Use K, m, e and B.", { positive: ["K", "m", "e", "B"] }),
      num("a2", "A.2", "Momentum p", 330, "MeV/c", "Enter MeV/c.", 0.02),
      expr("a3.xi", "A.3", "Constant xi", t`1/(6\pi)`, "", "Enter a number."),
      exact("a3.n", "A.3", "Exponent n", 5, "Enter a whole number."),
      exact("a3.k", "A.3", "Exponent k", 4, "Enter a whole number."),
      expr("a4", "A.4", "Constant alpha", t`e^4B^2/(6\pi\epsilon_0m^4c^5)`, t`e B \epsilon_0 m c`, "Use e, B, epsilon_0, m and c.", { positive: ["e", "B", t`\epsilon_0`, "m", "c"] }),
      num("a5", "A.5", "Energy change Delta E", -56, "MeV", "Enter MeV. Negative means energy lost.", 0.02),
      expr("a6", "A.6", "Cyclotron frequency omega(t)", t`ec^2B/E_0*(1+e^4B^2/(6\pi\epsilon_0m^4c^5)*E_0t)`, t`e c B E_0 \epsilon_0 m t`, "Use e, c, B, E_0, epsilon_0, m and t.", { positive: ["e", "c", "B", "E_0", t`\epsilon_0`, "m", "t"] }),
      manual("b1", "B.1", "Equation for p_z of the neutrino", "Write m_W squared in terms of the anti-muon and neutrino momenta and compare with the worked solution."),
      num("b2.positive", "B.2", "Positive solution for p_z", 74.0, "GeV/c", "Enter GeV/c."),
      num("b2.negative", "B.2", "Negative solution for p_z", -188.3, "GeV/c", "Enter GeV/c, with its sign."),
      num("b3.low", "B.3", "Smaller top quark mass", 169.3, "GeV/c^2", "Enter GeV/c^2."),
      num("b3.high", "B.3", "Larger top quark mass", 311.2, "GeV/c^2", "Enter GeV/c^2."),
      num("b4", "B.4", "Most likely top quark mass", 169.3, "GeV/c^2", "Enter GeV/c^2."),
      num("b5", "B.5", "Distance d before decay", 2e-16, "m", "Enter metres. The official answer has one significant figure.", 0.25),
    ],
  },
  "ipho-2018-t3": {
    parts: [
      expr("a1", "A.1", "Flow rate Q_i", t`P\pi r_0^4/(2^{i+3}N\ell_0\eta)`, t`P r_0 i N \ell_0 \eta`, "Use P for Delta P, r_0, i, N, ell_0 and eta.", { positive: ["P", "r_0", "N", t`\ell_0`, t`\eta`], ranges: { i: [0, 3] } }),
      num("a2", "A.2", "Flow rate Q_0", 1.5, "mL/h", "Enter millilitres per hour.", 0.04),
      expr("a3.amp", "A.3", "Amplitude P_out", t`P_{in}/\sqrt{(1-\omega^2LC)^2+\omega^2C^2R^2}`, t`P_{in} \omega L C R`, "Use P_in, omega, L, C and R.", { positive: ["P_{in}", t`\omega`, "L", "C", "R"] }),
      manual("a3.condition", "A.3", "Condition for P_out < P_in at low frequency", "Write the inequality in terms of eta, ell, E, h, r and rho and compare with the worked solution."),
      num("a4", "A.4", "Maximum wall thickness h", 8e-5, "m", "Enter metres.", 0.05),
      expr("b1", "B.1", "Volume fraction v", t`(1+\mu-\sqrt{(1+\mu)^2-4\mu(1-\kappa)})/(2(1-\kappa))`, t`\mu \kappa`, "Use mu and kappa.", { ranges: { [t`\mu`]: [0.1, 1], [t`\kappa`]: [0.1, 0.5] } }),
      expr("b2", "B.2", "Temperature at the tumour centre", "310.15+qR_T^2/(2k)", "q R_T k", "Enter kelvin in SI units. Use q for the heating power per unit volume, R_T and k.", { positive: ["q", "R_T", "k"] }),
      num("b3", "B.3", "Minimum heating power", 4.3, "kW/m^3", "Enter kW per cubic metre.", 0.02),
      expr("b4", "B.4", "Relative flow change in the thinnest vessels", t`-2/N*(K_Nv-(1-v)P_{cap})/((1-v)(p_c-P_{cap}))*d/r`, t`N K_N v P_{cap} p_c d r`, "Use N, K_N, v, P_cap, p_c, d for delta r_c and r for r_N-1.", { positive: ["N", "K_N", "P_{cap}", "d", "r"], ranges: { v: [0.1, 0.5], p_c: [5, 10], "P_{cap}": [1, 2] } }),
    ],
  },
  "ipho-2019-t1": {
    parts: [
      expr("a1", "A.1", "Stretched length Delta y", "Fl/(kL_0)", "F l k L_0", "Enter the stretched branch, for F above kL_0. Use F, l for Delta l, k and L_0.", { positive: ["F", "l", "k", "L_0"] }),
      expr("a2", "A.2", "Work Delta W", "kL_0/(2l)*(y^2-l^2)", "k L_0 l y", "Use k, L_0, l for Delta l and y for Delta y.", { positive: ["k", "L_0", "l", "y"] }),
      expr("a3", "A.3", "Hanging length H", t`L_0/2*(\alpha+1/\alpha)`, t`L_0 \alpha`, "Use L_0 and alpha.", { positive: ["L_0", t`\alpha`] }),
      expr("b1.formula", "B.1", "Collapse time t_c", t`\sqrt{L_0/(3g\alpha)*(1-\alpha)^3}`, t`L_0 g \alpha`, "Use L_0, g and alpha.", { positive: ["L_0", "g"], ranges: { [t`\alpha`]: [0.01, 0.5] } }),
      num("b1.value", "B.1", "Numerical collapse time t_c", 0.245, "s", "Enter seconds."),
      expr("b2.a", "B.2", "Constant A", t`2g/(3\alpha)`, t`g \alpha`, "Use g and alpha.", { positive: ["g", t`\alpha`] }),
      expr("b2.b", "B.2", "Constant B", t`(1/(3\alpha)-1)gL_0`, t`\alpha g L_0`, "Use alpha, g and L_0.", { positive: [t`\alpha`, "g", "L_0"] }),
      expr("b3", "B.3", "Minimum speed v_min", t`(1-\alpha)\sqrt{A\alpha L_0+B}`, t`\alpha A L_0 B`, "Use alpha, A, L_0 and B.", { positive: ["A", "L_0", "B"], ranges: { [t`\alpha`]: [0.01, 0.5] } }),
      expr("c1", "C.1", "Heat Q", t`MgL_0(1-\alpha)^2(2\alpha+1)/(6\alpha)`, t`M g L_0 \alpha`, "Use M, g, L_0 and alpha.", { positive: ["M", "g", "L_0", t`\alpha`] }),
    ],
  },
  "ipho-2019-t2": {
    parts: [
      num("a1", "A.1", "Estimated frequency f_est", 2.0e9, "Hz", "Enter hertz.", 0.03),
      expr("a2.drift", "A.2", "Drift velocity u_D along x", "-E_0/B_0", "E_0 B_0", "Enter the x component. It is the same in both cases.", { positive: ["E_0", "B_0"] }),
      manual("a2.draw", "A.2", "Electron trajectories", "Draw both trajectories for 0 < t < 4 pi m/(e B_0) and compare with the official figure."),
      num("a3", "A.3", "Maximal radius r", 0.318, "mm", "Enter millimetres.", 0.06),
      manual("a4", "A.4", "Drift directions at A to E", "Mark each electron as drifting toward the anode, toward the cathode or perpendicular to the radius. Compare with the worked solution."),
      manual("a5", "A.5", "Angle changes for the electron pairs", "Mark each pair as increasing, decreasing or indeterminate. Compare with the worked solution."),
      num("a6.omega", "A.6", "Spoke angular velocity omega_s", 3.85e9, "rad/s", "Enter radians per second."),
      manual("a6.draw", "A.6", "Spokes and direction of rotation", "Draw the other spokes and their direction of rotation. Compare with the official figure."),
      expr("a7", "A.7", "Static voltage V_0", t`\pi fB_0(b^2-a^2)/4`, "f B_0 a b", "Use f, B_0, a and b.", { positive: ["f", "B_0"], ranges: { a: [0.1, 0.5], b: [1, 2] } }),
      expr("b1.torque", "B.1", "Torque magnitude tau(t)", t`p_0E\sin(\theta)`, t`p_0 E \theta`, "Use p_0, E and theta.", { positive: ["p_0", "E"], ranges: { [t`\theta`]: [0.1, 3] } }),
      expr("b1.power", "B.1", "Power H_i(t)", t`-p_0E\sin(\theta)w`, t`p_0 E \theta w`, "Use p_0, E, theta and w for d theta/dt.", { positive: ["p_0", "E"], ranges: { [t`\theta`]: [0.1, 3] } }),
      expr("b2", "B.2", "Average absorbed power density", t`E_0^2\beta\epsilon_0\omega_f\sin(\delta)/2`, t`E_0 \beta \epsilon_0 \omega_f \delta`, "Use E_0, beta, epsilon_0, omega_f and delta.", { positive: ["E_0", t`\beta`, t`\epsilon_0`, t`\omega_f`], ranges: { [t`\delta`]: [0.1, 1.5] } }),
      expr("b3", "B.3", "Flux density I(z)", t`I_0\exp(-z\beta\omega\sin(\delta)/(c\sqrt{\epsilon_r}))`, t`I_0 z \beta \omega \delta c \epsilon_r`, "Use I_0 for I(0), z, beta, omega, delta, c and epsilon_r.", { positive: ["I_0", "z", t`\beta`, t`\omega`, "c", t`\epsilon_r`], ranges: { [t`\delta`]: [0.1, 1.5] } }),
      expr("b4", "B.4", "Coefficient beta", t`\epsilon_r`, t`\epsilon_r`, "Use epsilon_r.", { positive: [t`\epsilon_r`] }),
      num("b5.depth", "B.5", "Penetration depth z_1/2 at 20 C", 12, "mm", "Enter millimetres. This uses values read from Figure 5.", 0.1),
      manual("b5.trend", "B.5", "Temperature trend for water and soup", "Mark whether z_1/2 increases, decreases or stays the same for water and for soup. Compare with the worked solution."),
    ],
  },
  "ipho-2019-t3": {
    parts: [
      expr("a1", "A.1", "Largest wavelength lambda_max", "2L", "L", "Use L.", { positive: ["L"] }),
      expr("a2", "A.2", "Volume amplitude V_1(x)", t`akV_0\cos(kx)`, "a k V_0 x", "Use a, k, V_0 and x.", { positive: ["a", "k", "V_0"] }),
      expr("a3", "A.3", "Pressure amplitude p_1(x)", t`a\omega^2/k*\rho_0\cos(kx)`, t`a \omega k \rho_0 x`, "Use a, omega, k, rho_0 and x.", { positive: ["a", t`\omega`, "k", t`\rho_0`] }),
      expr("a4", "A.4", "Speed of sound c", t`\sqrt{\gamma p_0/\rho_0}`, t`\gamma p_0 \rho_0`, "Use gamma, p_0 and rho_0.", { positive: [t`\gamma`, "p_0", t`\rho_0`] }),
      expr("a5", "A.5", "Temperature amplitude T_1(x)", t`ak(\gamma-1)T_0\cos(kx)`, t`a k \gamma T_0 x`, "Use a, k, gamma, T_0 and x.", { positive: ["a", "k", "T_0"], ranges: { [t`\gamma`]: [1.2, 1.7] } }),
      manual("a6", "A.6", "Direction of heat flow at A, B and C", "Say where heat flows into and out of the gas and compare with the worked solution."),
      expr("b1", "B.1", "Stack temperature amplitude T_st", t`a\tau/(\ell\sqrt{2})`, t`a \tau \ell`, "Use a, tau and ell.", { positive: ["a", t`\tau`, t`\ell`] }),
      expr("b2", "B.2", "Critical temperature difference tau_cr", t`k\ell(\gamma-1)T_0`, t`k \ell \gamma T_0`, "Use k, ell, gamma and T_0.", { positive: ["k", t`\ell`, "T_0"], ranges: { [t`\gamma`]: [1.2, 1.7] } }),
      expr("b3", "B.3", "Heat flow dQ/dt", t`V_0P/(\gamma-1)+\gamma p_0W/(\gamma-1)`, t`V_0 P \gamma p_0 W`, "Use V_0, P for dp/dt, gamma, p_0 and W for dV/dt.", { positive: ["V_0", "p_0"], ranges: { [t`\gamma`]: [1.2, 1.7] } }),
      expr("b4.va", "B.4", "Volume coefficient V_a", t`(-p_a/\gamma-(\gamma-1)/\gamma*\beta/\omega*a/(\ell\sqrt{2})(\tau-\tau_{cr}))V_0/p_0`, t`p_a \gamma \beta \omega a \ell \tau \tau_{cr} V_0 p_0`, "Use p_a, gamma, beta, omega, a, ell, tau, tau_cr, V_0 and p_0.", { positive: [t`\beta`, t`\omega`, "a", t`\ell`, "V_0", "p_0"], ranges: { [t`\gamma`]: [1.2, 1.7] } }),
      expr("b4.vb", "B.4", "Volume coefficient V_b", t`p_bV_0/(\gamma p_0)`, t`p_b V_0 \gamma p_0`, "Use p_b, V_0, gamma and p_0.", { positive: ["V_0", "p_0"], ranges: { [t`\gamma`]: [1.2, 1.7] } }),
      expr("b5", "B.5", "Total work W_tot", t`\pi/(2\omega)*(\gamma-1)\beta(\tau-\tau_{cr})ka^2S`, t`\omega \gamma \beta \tau \tau_{cr} k a S`, "Use omega, gamma, beta, tau, tau_cr, k, a and S.", { positive: [t`\omega`, t`\beta`, "k", "a", "S"], ranges: { [t`\gamma`]: [1.2, 1.7] } }),
      expr("b6", "B.6", "Transported heat Q_tot", t`\pi/(2\omega)*\beta(\tau-\tau_{cr})a^2S/\ell`, t`\omega \beta \tau \tau_{cr} a S \ell`, "Use omega, beta, tau, tau_cr, a, S and ell.", { positive: [t`\omega`, t`\beta`, "a", "S", t`\ell`] }),
      expr("b7", "B.7", "Efficiency eta", t`\tau_{cr}/\tau*\eta_c`, t`\tau_{cr} \tau \eta_c`, "Use tau_cr, tau and eta_c for the Carnot efficiency.", { positive: [t`\tau_{cr}`, t`\tau`, t`\eta_c`] }),
    ],
  },
};

export const iphoKeys2014to2019: Record<string, OlympiadKeyEntry> = Object.fromEntries(Object.entries(keys).map(([id, entry]) =>
  [id, (Array.isArray(entry) ? entry : entry.parts).map(withVariants)]));
