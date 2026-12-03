/** Speaks the LaTeX of an equation chip in reading order, so a screen reader says "a equals one half" and not what the layout shows. Pure, no MathLive. */

export const SPOKEN_MAX = 160;

const GREEK = "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega".split(" ");
const WORDS: Record<string, string> = {
  cdot: "times", times: "times", div: "divided by", pm: "plus or minus", mp: "minus or plus", leq: "is at most", le: "is at most", geq: "is at least", ge: "is at least",
  neq: "is not equal to", ne: "is not equal to", approx: "is approximately", sim: "is about", propto: "is proportional to", to: "to", rightarrow: "goes to", infty: "infinity",
  partial: "partial", nabla: "nabla", hbar: "h bar", ell: "ell", degree: "degrees", circ: "degrees", ldots: "and so on", dots: "and so on", cdots: "and so on",
  sin: "sine", cos: "cosine", tan: "tangent", ln: "natural log", log: "log", exp: "exponential", min: "min", max: "max", lim: "limit",
};
const SKIP = new Set(["left", "right", "big", "Big", "bigg", "Bigg", "displaystyle", "mathrm", "mathbf", "mathit", "boldsymbol", "operatorname", ",", ";", ":", "!", " ", "quad", "qquad"]);
const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const PART = [null, null, "half", "third", "quarter", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const SYMBOL: Record<string, string> = { "+": "plus", "-": "minus", "−": "minus", "=": "equals", "<": "is less than", ">": "is greater than", "/": "over", "(": "open paren", ")": "close paren", "[": "open bracket", "]": "close bracket", "|": "bar", "!": "factorial", "%": "percent", "°": "degrees", "×": "times", "·": "times", "±": "plus or minus" };

type Tok = { t: "cmd" | "ch" | "num"; v: string };
type Piece = { s: string; atom: boolean };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\\([A-Za-z]+|.)|(\d+(?:\.\d+)?)|(\s+)|([\s\S])/gs;
  for (let m: RegExpExecArray | null; (m = re.exec(src)); ) {
    if (m[1] !== undefined) out.push({ t: "cmd", v: m[1] });
    else if (m[2] !== undefined) out.push({ t: "num", v: m[2] });
    else if (m[4] !== undefined) out.push({ t: "ch", v: m[4] });
  }
  return out;
}

class Reader {
  i = 0;
  depth = 0;
  constructor(private toks: Tok[]) {}
  more() { return this.i < this.toks.length; }
  peek() { return this.toks[this.i]; }
  isCh(v: string) { const k = this.toks[this.i]; return !!k && k.t === "ch" && k.v === v; }

  /** A run of pieces up to the closing brace (or the end), in written order. */
  seq(): Piece {
    const parts: Piece[] = [];
    while (this.more() && !this.isCh("}")) {
      const p = this.item();
      if (p) parts.push(p);
    }
    return { s: parts.map((p) => p.s).join(" ").replace(/\s+/g, " ").trim(), atom: parts.length === 1 && parts[0].atom };
  }
  /** One argument: a braced group or a single token. */
  arg(): Piece {
    if (this.isCh("{")) {
      this.i++;
      const p = this.seq();
      if (this.isCh("}")) this.i++;
      return p;
    }
    if (!this.more()) return { s: "", atom: true };
    // Unbraced, LaTeX takes one digit only: \frac12 is 1 over 2.
    const k = this.peek();
    if (k.t === "num" && k.v.length > 1) this.toks.splice(this.i, 1, { t: "num", v: k.v[0] }, { t: "num", v: k.v.slice(1) });
    return this.base() ?? { s: "", atom: true };
  }
  item(): Piece | null {
    const b = this.base();
    if (!b) return null;
    return this.scripts(b);
  }
  scripts(b: Piece): Piece {
    let s = b.s, atom = b.atom;
    for (;;) {
      if (this.isCh("_")) { this.i++; const a = this.arg(); s += ` sub ${a.s}`; atom = false; }
      else if (this.isCh("^")) {
        this.i++;
        const a = this.arg();
        s += a.s === "2" ? " squared" : a.s === "3" ? " cubed" : a.atom ? ` to the power ${a.s}` : ` to the power ${a.s} end power`;
        atom = false;
      } else if (this.isCh("'")) { this.i++; s += " prime"; atom = false; }
      else break;
    }
    return { s, atom };
  }
  /** Limits after a sum or an integral: "from a to b of". */
  limits(word: string): Piece {
    let lo = "", hi = "";
    for (let k = 0; k < 2; k++) {
      if (this.isCh("_")) { this.i++; lo = this.arg().s; }
      else if (this.isCh("^")) { this.i++; hi = this.arg().s; }
    }
    return { s: [word, lo && `from ${lo}`, hi && `to ${hi}`, "of"].filter(Boolean).join(" "), atom: false };
  }
  base(): Piece | null {
    const k = this.toks[this.i++];
    if (!k) return null;
    if (k.t === "num") return { s: k.v, atom: true };
    if (k.t === "ch") {
      if (k.v === "{") { const p = this.seq(); if (this.isCh("}")) this.i++; return p.s ? p : null; }
      if (k.v === "}" || k.v === "^" || k.v === "_" || k.v === "&") return null;
      if (/\s/.test(k.v)) return null;
      return { s: SYMBOL[k.v] ?? k.v, atom: !SYMBOL[k.v] };
    }
    const c = k.v;
    if (c === "frac" || c === "dfrac" || c === "tfrac") {
      const n = this.arg(), d = this.arg();
      const ni = /^\d+$/.test(n.s) ? Number(n.s) : -1, di = /^\d+$/.test(d.s) ? Number(d.s) : -1;
      if (ni >= 1 && ni <= 10 && di >= 2 && di <= 10 && ni !== di) {
        const word = di === 2 && ni > 1 ? "halves" : `${PART[di]}${ni > 1 ? "s" : ""}`;
        return { s: `${NUM[ni]} ${word}`, atom: true };
      }
      return { s: `fraction ${n.s} over ${d.s} end fraction`, atom: true };
    }
    if (c === "sqrt") {
      let root = "square";
      if (this.isCh("[")) {
        this.i++;
        const o = this.seq2("]");
        root = o === "3" ? "cube" : `${o}th`;
      }
      const a = this.arg();
      return { s: a.atom ? `${root} root of ${a.s}` : `${root} root of ${a.s} end root`, atom: true };
    }
    if (c === "sum") return this.limits("sum");
    if (c === "prod") return this.limits("product");
    if (c === "int") return this.limits("integral");
    if (c === "oint") return this.limits("closed integral");
    if (c === "text" || c === "mathrm" || c === "textrm") { const a = this.arg(); return { s: a.s, atom: true }; }
    if (c === "vec") { const a = this.arg(); return { s: `vector ${a.s}`, atom: true }; }
    if (c === "hat") { const a = this.arg(); return { s: `${a.s} hat`, atom: true }; }
    if (c === "bar" || c === "overline") { const a = this.arg(); return { s: `${a.s} bar`, atom: true }; }
    if (c === "dot") { const a = this.arg(); return { s: `${a.s} dot`, atom: true }; }
    if (c === "ddot") { const a = this.arg(); return { s: `${a.s} double dot`, atom: true }; }
    if (c === "mathbf" || c === "boldsymbol") { const a = this.arg(); return { s: a.s, atom: a.atom }; }
    if (c === "\\") return { s: "", atom: true };
    if (GREEK.includes(c)) return { s: c.replace(/^var/, ""), atom: true };
    if (WORDS[c]) return { s: WORDS[c], atom: false };
    if (SKIP.has(c)) return null;
    if (c === "{" || c === "}") return { s: c === "{" ? "open brace" : "close brace", atom: false };
    if (c === "%") return { s: "percent", atom: true };
    return { s: c.replace(/[^A-Za-z]/g, ""), atom: true };
  }
  seq2(close: string): string {
    const parts: string[] = [];
    while (this.more() && !this.isCh(close)) { const p = this.item(); if (p) parts.push(p.s); }
    if (this.isCh(close)) this.i++;
    return parts.join(" ");
  }
}

/** Reads the LaTeX aloud, in reading order. Long output is cut at a word under SPOKEN_MAX characters. */
export function spokenEquation(latex: string): string {
  const r = new Reader(tokenize(latex));
  const parts: string[] = [];
  while (r.more()) {
    if (r.isCh("}")) { r.i++; continue; }
    const p = r.item();
    if (p?.s) parts.push(p.s);
  }
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  if (text.length <= SPOKEN_MAX) return text;
  const cut = text.slice(0, SPOKEN_MAX - 12);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length)} and so on`;
}
