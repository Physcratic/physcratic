import React from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import { MathPad } from "../components/physics/math-pad";
import { paletteItems } from "../components/physics/answer-palette";

// Symbols like the ones on ipho-2009-t1 and others: letter, Greek and digit subscripts, a prime and plain symbols.
const symbols = ["I_E", "M_E", "r_o", "rho_i", "omega_E1", "g_E", "R_E", "omega_ss", "k_B", "T_{max}", "Omega_E", "varphi_0x", "r_0", "\\theta_0", "v_10", "x", "theta", "x'", "v_1'"];
const items = paletteItems(symbols);
(window as unknown as { __inserted: string[] }).__inserted = [];

function Harness() {
  return <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4"><h1 className="text-2xl">Answer palette names test</h1>
    <MathPad items={items} mode="full" tour={false} onInsert={(item) => (window as unknown as { __inserted: string[] }).__inserted.push(item.insert)} />
  </main>;
}
createRoot(document.getElementById("root")!).render(<React.StrictMode><Harness /></React.StrictMode>);
