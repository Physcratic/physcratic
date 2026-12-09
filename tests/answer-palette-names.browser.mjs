// WCAG 2.5.3 for the Math Pad in a real browser: every button's accessible name contains the text it shows, so axe's
// label-content-name-mismatch passes on every tab, with Show more open, in light and dark. Subscripted symbols are
// typeset by KaTeX, so this is the check a unit test cannot make on its own. Synthetic harness, no network.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const tools = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS || '/tmp/physcratic-editor-test', 'package.json'));
const { chromium } = tools('playwright');
const { default: AxeBuilder } = tools('@axe-core/playwright');
const { build } = createRequire(require.resolve('tsx'))('esbuild');
const temp = await mkdtemp(join(tmpdir(), 'physcratic-palette-names-'));
const types = { '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
let browser, server, origin, checks = 0;
try {
  await build({ entryPoints: ['tests/answer-palette-names-harness.tsx'], outdir: temp, entryNames: 'bundle', assetNames: '[name]', bundle: true, format: 'esm', platform: 'browser', jsx: 'automatic', alias: { '@': process.cwd() }, loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file' }, define: { 'process.env.NODE_ENV': '"development"', 'process.env': '{}' }, logLevel: 'silent' });
  execFileSync(process.execPath, [require.resolve('tailwindcss/lib/cli.js'), '-i', 'app/globals.css', '-o', join(temp, 'style.css')], { stdio: 'pipe' });
  server = createServer(async (req, res) => {
    const path = new URL(req.url, origin).pathname;
    if (path === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Answer palette names test</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/bundle.css"></head><body class="bg-background text-foreground"><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>'); return; }
    try { const body = await readFile(join(temp, basename(path))); res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream'); res.end(body); } catch { res.statusCode = 404; res.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  for (const theme of ['light', 'dark']) for (const width of [375, 1440]) {
    const tag = `${theme} ${width}`;
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
    await context.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(origin + '/');
    if (theme === 'dark') await page.evaluate(() => document.documentElement.classList.add('dark'));
    const pad = page.locator('[data-math-pad]');
    await pad.locator('.katex').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const tabs = await pad.getByRole('tab').all();
    assert.ok(tabs.length >= 5, `${tag}: the pad has its tabs`); checks++;
    for (const tab of tabs) {
      await tab.click();
      const more = pad.getByRole('button', { name: 'Show more' });
      if (await more.count()) await more.click();
      const label = await tab.textContent();
      const axe = await new AxeBuilder({ page }).include('[data-math-pad]').analyze();
      const failures = axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      assert.deepEqual(failures, [], `${tag} ${label}: axe finds nothing`); checks++;
      // A lone glyph such as = or α is not text axe can compare, so the rule passes or does not apply. It never fails or is left undecided.
      const undecided = axe.incomplete.filter((rule) => rule.id === 'label-content-name-mismatch').flatMap((rule) => rule.nodes.map((n) => n.target.join(' ')));
      const glyphOnly = (target) => /aria-label="(\S)(?: |\S? )/u.test(target) || /aria-label="[^"\p{L}\p{N}]/u.test(target);
      assert.deepEqual(undecided.filter((target) => !glyphOnly(target)), [], `${tag} ${label}: only lone glyphs are left undecided`); checks++;
      // Every chip keeps its 44 by 44 target.
      const small = await pad.locator('[role="tabpanel"] button').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { name: el.getAttribute('aria-label') ?? el.textContent, w: r.width, h: r.height }; }).filter((r) => r.w < 44 || r.h < 44));
      assert.deepEqual(small, [], `${tag} ${label}: every button is at least 44 by 44`); checks++;
    }
    // On the Problem tab the subscripted chips have the new names, axe saw them pass, and they still insert the same LaTeX.
    await pad.getByRole('tab', { name: 'Problem' }).click();
    const names = await pad.locator('[role="tabpanel"] button[aria-label]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    for (const name of ['IE, I subscript E', 'ME, M subscript E', 'ro, r subscript o', 'ρi, rho subscript i', 'ωE1, omega subscript E1', 'kB, k subscript B', 'gE, g subscript E', 'RE, R subscript E', 'ωss, omega subscript ss', 'r₀ symbol', 'θ₀ symbol', 'v₁₀ symbol', 'x symbol']) {
      assert.ok(names.includes(name), `${tag}: a chip is named ${name}, got ${names.join(' | ')}`); checks++;
    }
    const axe = await new AxeBuilder({ page }).include('[data-math-pad]').withRules(['label-content-name-mismatch']).analyze();
    const passed = axe.passes.flatMap((rule) => rule.nodes.map((n) => n.target.join(' ')));
    assert.ok(passed.some((target) => target.includes('IE, I subscript E')), `${tag}: axe checked IE and it passed`); checks++;
    assert.ok(passed.some((target) => target.includes('ωE1, omega subscript E1')), `${tag}: axe checked ωE1 and it passed`); checks++;
    await page.getByRole('button', { name: 'IE, I subscript E', exact: true }).click();
    await page.getByRole('button', { name: 'ωE1, omega subscript E1', exact: true }).click();
    await page.getByRole('button', { name: 'r₀ symbol', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.__inserted), ['I_{E}', '\\omega_{E1}', 'r_{0}'], `${tag}: the chips insert what they did before`); checks++;
    assert.deepEqual(errors, [], `${tag}: no page errors`); checks++;
    await context.close();
  }
  console.log(`answer palette names: ${checks} checks passed`);
} finally {
  await browser?.close();
  server?.close();
  await rm(temp, { recursive: true, force: true });
}
