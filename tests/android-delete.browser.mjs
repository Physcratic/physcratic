// Deleting in a maths answer box with an Android keyboard, in real Chromium driven over the DevTools protocol, against the real
// MathAnswerField (tests/android-delete-harness.tsx): a student answer box, and a Studio equation with Backspace undo on.
// Android keyboards delete inside a composition with shorter compositionupdate data, end an emptied or cancelled composition
// with no data, and delete committed text with a keydown of "Unidentified" (keyCode 229) and a beforeinput of
// deleteContentBackward. Each case used to keep the answer. Typing a word, a shortcut and the mu undo stay as they were.
// Each rule is also checked against a build with that rule broken, and must fail there.
// Run: node --import tsx tests/android-delete.browser.mjs   (CHROMIUM_PATH and AUTHORING_BROWSER_TOOLS optional)
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const browserTools = process.env.AUTHORING_BROWSER_TOOLS ? createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json")) : require;
const { chromium } = browserTools("playwright");
const { build } = createRequire(require.resolve("tsx"))("esbuild");
const started = Date.now();
const temp = await mkdtemp(join(tmpdir(), "physcratic-android-delete-"));
const FIELD = "components/physics/math-answer-field.tsx";

// Each mutation breaks one rule in the source before it is bundled. The cases named for it must fail on it.
const MUTATIONS = {
  // The old rule: an update of "" kept the last word, so an emptied composition typed it again.
  oldRule: { edits: [[FIELD, 'lastUpdate = (event as CompositionEvent).data ?? "";', "lastUpdate = (event as CompositionEvent).data || lastUpdate;"]], cases: ["emptied", "cancelled"] },
  // A composition with no word returns before the field goes back.
  noEmpty: { edits: [[FIELD, "if (!start || !(sink instanceof EventTarget) || sink === element) return;", "if (!word || !start || !(sink instanceof EventTarget) || sink === element) return;"]], cases: ["selection cancelled"] },
  // The delete edit is swallowed and no key is pressed for it.
  swallow: { edits: [[FIELD, "              if (key?.defaultPrevented) return;\n", "              return;\n"]], cases: ["android delete", "android word delete", "android forward delete"] },
  // The undo listener reads the 229 key press as another key and forgets the conversion before the Backspace comes.
  undoSettles: { edits: [[FIELD, '              if (event.keyCode === 229 || event.key === "Unidentified") return;\n', ""]], cases: ["android mu undo"] },
};

async function bundle(name, edits) {
  const byFile = new Map();
  for (const [file, from, to] of edits) byFile.set(file, [...(byFile.get(file) ?? []), [from, to]]);
  await build({
    entryPoints: ["tests/android-delete-harness.tsx"], outfile: join(temp, `${name}.js`), bundle: true, platform: "browser", jsx: "automatic",
    alias: { "@": process.cwd() }, define: { "process.env.NODE_ENV": '"development"', "process.env": "{}" }, logLevel: "silent",
    plugins: [{
      name: "mutate",
      setup(b) {
        b.onLoad({ filter: /\.(tsx|ts)$/ }, async (args) => {
          const changes = byFile.get(args.path.slice(process.cwd().length + 1));
          if (!changes) return undefined;
          let source = await readFile(args.path, "utf8");
          for (const [from, to] of changes) {
            assert.equal(source.split(from).length, 2, `mutation ${name}: "${from}" is in the file once`);
            source = source.replace(from, to);
          }
          return { contents: source, loader: "tsx" };
        });
      },
    }],
  });
}

// Steps, each sent the way Chrome on Android delivers it.
const compose = (text) => (cdp) => cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
const commit = (text) => (cdp) => cdp.send("Input.insertText", { text });
const keys = (text) => (_cdp, page) => page.keyboard.type(text, { delay: 30 });
const selectAll = (_cdp, page) => page.keyboard.press("Control+a");
const key = (keyName, code, keyCode, commands) => async (cdp) => {
  await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, ...(commands ? { commands } : {}) });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
};
/** Android: keydown "Unidentified" with keyCode 229, then the edit as a beforeinput. */
const androidDelete = key("Unidentified", "", 229, ["deleteBackward"]);
const androidWordDelete = key("Unidentified", "", 229, ["deleteWordBackward"]);
const androidForwardDelete = key("Unidentified", "", 229, ["deleteForward"]);
const home = (_cdp, page) => page.keyboard.press("Home");
/** A hardware Backspace, with the edit command too, so a key MathLive used must not delete a second time. */
const realBackspace = key("Backspace", "Backspace", 8, ["deleteBackward"]);
const composeWord = (word) => [...Array.from(word, (_, i) => compose(word.slice(0, i + 1))), commit(word)];

// [name, fields, steps with the value expected after each one (undefined: not checked)].
const CASES = [
  ["emptied", ["student", "studio"], [[compose("g")], [compose("gf")], [compose("gft")], [compose("gf")], [compose("g")], [compose(""), ""], [commit(""), ""]]],
  ["cancelled", ["student", "studio"], [[compose("g")], [compose("gf")], [compose("gft")], [commit(""), ""]]],
  ["android delete", ["student", "studio"], [[keys("gft"), "gft"], [androidDelete, "gf"], [androidDelete, "g"], [androidDelete, ""], [androidDelete, ""]]],
  ["android delete selection", ["student", "studio"], [[keys("gft"), "gft"], [selectAll], [androidDelete, ""]]],
  ["android word delete", ["student"], [[keys("gft"), "gft"], [androidWordDelete, "gf"]]],
  ["android forward delete", ["student"], [[keys("gft"), "gft"], [home], [androidForwardDelete, "ft"]]],
  ["selection cancelled", ["student", "studio"], [[keys("gft"), "gft"], [selectAll], [compose("x")], [compose(""), "gft"], [commit(""), "gft"]]],
  ["real Backspace once", ["student", "studio"], [[keys("gft"), "gft"], [realBackspace, "gf"], [key("Backspace", "Backspace", 8), "g"]]],
  ["composed words", ["student", "studio"], [[...composeWord("sin"), "\\sin"], [...composeWord("kz"), "\\sin kz"]]],
  ["android mu undo", ["studio"], [[keys("mu"), "\\mu"], [androidDelete, "mu"], [androidDelete, "m"]]],
  ["android mu plain", ["student"], [[keys("mu"), "\\mu"], [androidDelete, ""]]],
];

let browser, server;
const results = [];
try {
  await bundle("base", []);
  await Promise.all(Object.entries(MUTATIONS).map(([name, { edits }]) => bundle(name, edits)));
  const bundles = new Map();
  for (const name of ["base", ...Object.keys(MUTATIONS)]) bundles.set(name, await readFile(join(temp, `${name}.js`)));
  server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const name = url.searchParams.get("build") ?? "base";
    if (url.pathname === "/bundle.js" && bundles.has(name)) {
      res.setHeader("Content-Type", "application/javascript");
      return res.end(bundles.get(name));
    }
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><html lang="en"><head><title>Android delete test</title></head><body><div id="root"></div><script src="/bundle.js?build=${encodeURIComponent(name)}"></script></body></html>`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });

  /** Runs one case on one field. Returns the first failure, or null. */
  async function run(build, [name, , steps], fieldName) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await page.goto(`${origin}/?build=${build}`);
      const field = page.locator(`#${fieldName}`);
      await field.waitFor({ timeout: 15000 });
      await field.click();
      await page.waitForTimeout(100);
      const cdp = await page.context().newCDPSession(page);
      for (const [index, step] of steps.entries()) {
        const expected = step.length > 1 && typeof step.at(-1) === "string" ? step.at(-1) : undefined;
        for (const action of step) if (typeof action === "function") await action(cdp, page);
        await page.waitForTimeout(90);
        if (expected === undefined) continue;
        const value = (await field.evaluate((el) => el.value)).replace(/\\mathrm\{([^}]*)\}/g, "$1");
        if (value !== expected) return `${name} (${fieldName}), step ${index + 1}: ${JSON.stringify(value)}, expected ${JSON.stringify(expected)}`;
        // What the form sends is what the field shows.
        const reported = await page.getByTestId(`${fieldName}-reported`).textContent();
        if (reported !== value) return `${name} (${fieldName}), step ${index + 1}: reported ${JSON.stringify(reported)}, the field shows ${JSON.stringify(value)}`;
      }
      if (errors.length) return `${name} (${fieldName}): page errors ${errors.join(" ")}`;
      return null;
    } finally {
      await page.close();
    }
  }

  // Each page has its own focus, so a few run at once.
  const inBatches = async (jobs) => {
    const out = [];
    for (let i = 0; i < jobs.length; i += 4) out.push(...await Promise.all(jobs.slice(i, i + 4).map((job) => job())));
    return out;
  };
  const base = CASES.flatMap((item) => item[1].map((fieldName) => ({ item, fieldName })));
  const failures = await inBatches(base.map(({ item, fieldName }) => () => run("base", item, fieldName)));
  for (const [i, { item, fieldName }] of base.entries()) {
    assert.equal(failures[i], null, failures[i] ?? "");
    results.push(`${item[0]} (${fieldName})`);
  }
  const broken = Object.entries(MUTATIONS).flatMap(([name, { cases }]) => cases.map((caseName) => ({ name, item: CASES.find(([n]) => n === caseName) })));
  const outcomes = await inBatches(broken.map(({ name, item }) => () => Promise.all(item[1].map((fieldName) => run(name, item, fieldName)))));
  for (const [i, { name, item }] of broken.entries()) {
    assert.ok(outcomes[i].every(Boolean), `mutation ${name}: ${item[0]} passed on a build with the rule broken (${outcomes[i].join(" | ")})`);
    results.push(`mutation ${name} fails ${item[0]}: ${outcomes[i].join(" | ")}`);
  }
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
console.log(results.map((r) => `ok ${r}`).join("\n"));
console.log(`android-delete: ${results.length} checks passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
