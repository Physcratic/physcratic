// The uploaded solution PDF on the real Next production page. Its own disposable database and its own `next start`, so the
// public solutions migration is applied here without changing the shared fixture that later runs the pinned public solution
// suite. Only Blob bytes are injected in the browser. Checks that the PDF id and its public path appear only inside the
// server's initialSolution data and the no-JS worked solution, which is the same place and gate as the typed solution, that
// a private publication never mentions it, that the page loads no PDF URL before the Worked solution tab is opened, and that
// guessed URLs on the real routes never return it.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {mkdir, readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {createProblemAuthoringApi} from '../lib/problem-authoring-api.ts';
import {createAuthorMediaApi} from '../lib/author-media-api.ts';
import {authorMediaPath} from '../lib/author-media.ts';
import {publicSolutionPath} from '../lib/authored-public-solution-contracts.ts';
import {publicSolutionPolicy} from '../lib/authored-solution-policy.ts';
import {installAchievementFixtures} from './community-achievement-fixtures.ts';
import {memoryAuthorStorage,statementPdfFixture} from './author-media-fixtures.ts';

const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.on('error', reject); s.listen(0, '127.0.0.1', () => { const {port} = s.address(); s.close(() => resolve(port)); }); });
const count = (body, s) => body.split(s).length - 1;

export async function runSolutionPdfProduction({pool}) {
  const base = new URL(process.env.DATABASE_URL);
  assert.ok(['127.0.0.1','localhost'].includes(base.hostname), 'disposable local database only');
  const name = `physcratic_solution_pdf_${randomUUID().replaceAll('-','').slice(0,12)}`;
  await pool.query(`CREATE DATABASE ${name}`);
  const target = new URL(base.href); target.pathname = '/' + name;
  const db = new pg.Pool({connectionString: target.href, max: 4});
  let server, serverLog = '';
  const previous = process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED;
  try {
    await installAchievementFixtures(db);
    await db.query('BEGIN;' + await readFile('migrations/0020_authored_public_solutions.up.sql','utf8') + 'COMMIT');
    const owner = randomUUID(); await db.query('INSERT INTO "user"(id) VALUES($1)', [owner]);
    const deps = {pool: db, user: async () => ({id: owner, emailVerified: true}), origin: () => true, storage: memoryAuthorStorage().storage};
    const author = createProblemAuthoringApi(deps), media = createAuthorMediaApi(deps), pdf = statementPdfFixture();
    const text = s => ({id: randomUUID(), kind: 'text', spans: [{kind: 'text', text: s}]});
    const request = (body, method = 'POST') => new Request('http://127.0.0.1/api', {method, headers: {origin: 'http://127.0.0.1', 'content-type': 'application/json'}, body: JSON.stringify(body)});
    async function make(title, pub) {
      const part = randomUUID();
      const content = {title, topicTags: [], methodTags: [], estimatedDifficulty: '1200', context: [text('Synthetic statement for the solution PDF check')], sections: [{id: randomUUID(), title: '', blocks: [], parts: [{id: part, label: 'a', answerMode: 'manual', blocks: [text('Explain.')]}]}], attachments: [], provenance: {kind: 'original', source: '', rightsDeclaration: 'Synthetic owned material.'}};
      // Only the PDF, no typed working: the PDF alone is the worked solution.
      const privateParts = [{partId: part, key: {kind: 'manual'}, hints: [text('SOLUTION_PDF_HINT_SENTINEL')], solution: []}];
      let r = await author('create', request({content, privateParts})); assert.equal(r.status, 201); const draft = await r.json();
      const form = new FormData(); form.set('purpose', 'solution-pdf'); form.set('file', new File([pdf], 'official.pdf', {type: 'application/pdf'}));
      r = await media('upload', new Request('http://127.0.0.1/api', {method: 'POST', headers: {origin: 'http://127.0.0.1'}, body: form}), draft.problemId); assert.equal(r.status, 201); const file = (await r.json()).id;
      content.attachments.push({id: file, purpose: 'solution-pdf'});
      r = await author('update', request({version: 1, content, privateParts}, 'PUT'), draft.problemId); assert.equal(r.status, 200);
      if (pub) process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = 'true'; else delete process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED;
      try { r = await author('publish', request(pub ? {version: 2, solutionPolicy: publicSolutionPolicy} : {version: 2}), draft.problemId); }
      finally { if (previous === undefined) delete process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED; else process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED = previous; }
      assert.equal(r.status, 200, await r.clone().text());
      return {id: draft.problemId, file, revision: (await r.json()).revision.id};
    }
    const open = await make('Solution PDF public check', true), closed = await make('Solution PDF private check', false);

    const port = await freePort(), origin = `http://127.0.0.1:${port}`;
    server = spawn('corepack', ['pnpm', 'exec', 'next', 'start', '-p', String(port), '-H', '127.0.0.1'], {
      env: {...process.env, DATABASE_URL: target.href, BETTER_AUTH_SECRET: 'ci-solution-pdf-only-physcratic-synthetic-secret-00000000000', BETTER_AUTH_URL: origin, NODE_ENV: 'production', AUTHORED_PUBLIC_SOLUTIONS_ENABLED: 'true'},
      stdio: ['ignore', 'pipe', 'pipe'], detached: true,
    });
    server.stdout.on('data', c => { serverLog += c; }); server.stderr.on('data', c => { serverLog += c; });
    for (let i = 0; ; i++) { try { if ((await fetch(origin + '/')).status < 500) break; } catch { /* starting */ } assert.ok(i < 120, 'next start: ' + serverLog.slice(-2000)); await new Promise(r => setTimeout(r, 500)); }

    // Public: the PDF id and path only inside initialSolution and the no-JS worked solution.
    const url = `${origin}/dashboard/authored/${open.id}`, response = await fetch(url), html = await response.text();
    assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /no-store/);
    const path = publicSolutionPath(open.id, open.revision, open.file);
    const flight = [...html.matchAll(/<script>self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)<\/script>/g)].map(m => JSON.parse(m[1])).join('');
    const start = flight.indexOf('"initialSolution":{') + '"initialSolution":'.length;
    assert.ok(start >= '"initialSolution":'.length, 'initialSolution payload'); assert.equal(flight.indexOf('"initialSolution":{', start), -1, 'one initialSolution payload');
    let end = start, depth = 0, quoted = false;
    for (; end < flight.length; end++) { const c = flight[end]; if (quoted) { if (c === '\\') end++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { end++; break; } }
    const payload = JSON.parse(flight.slice(start, end));
    assert.deepEqual(payload.media.map(m => [m.id, m.purpose, m.url]), [[open.file, 'solution-pdf', path]], 'the PDF is listed in initialSolution by its gated path');
    const outside = flight.slice(0, start) + flight.slice(end);
    for (const s of [open.file, '/public-solution/media/', 'official.pdf', 'author-media/']) assert.equal(count(outside, s), 0, `${s} in the flight data outside initialSolution`);
    const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
    const noscript = [...markup.matchAll(/<noscript>[\s\S]*?<\/noscript>/g)].map(m => m[0]).join('');
    assert.ok(noscript.includes(open.file), 'the no-JS worked solution lists the PDF, as it shows the typed solution');
    for (const s of [open.file, '/public-solution/media/', 'official.pdf']) assert.equal(count(markup.replace(/<noscript>[\s\S]*?<\/noscript>/g, ''), s), 0, `${s} in server markup outside the no-JS worked solution`);
    for (const s of ['pathname', 'sha256', 'author-media/', authorMediaPath(open.id, open.file)]) for (const [where, body] of [['html', html], ['flight', flight]]) assert.ok(!body.includes(s), `${s} in ${where}`);

    // Private publication: nothing about its solution PDF anywhere on the page.
    const privateHtml = await (await fetch(`${origin}/dashboard/authored/${closed.id}`)).text();
    for (const s of [closed.file, '/public-solution/', 'initialSolution":{', 'Official solution']) assert.equal(count(privateHtml, s), 0, `${s} on a private publication`);

    // Guessed URLs on the real routes never return a file.
    const status = async p => (await fetch(origin + p)).status;
    assert.equal(await status(publicSolutionPath(open.id, open.revision, closed.file)), 404, "another problem's PDF on this route");
    assert.equal(await status(publicSolutionPath(open.id, open.revision, randomUUID())), 404, 'a random file id');
    assert.equal(await status(publicSolutionPath(closed.id, closed.revision, closed.file)), 404, 'the private publication');
    assert.equal(await status(publicSolutionPath(open.id, randomUUID(), open.file)), 409, 'not the published current revision');
    // This server has no auth tables, so the author's media route fails closed before its own 404. The 404 for a guest and
    // for another user is in lib/authored-solution-pdf.test.ts and the shared PDF Studio production check. Here: never the file.
    for (const [p, f] of [[open.id, open.file], [closed.id, closed.file]]) for (const rev of [undefined, open.revision]) {
      const r = await fetch(origin + authorMediaPath(p, f, rev));
      assert.ok(r.status >= 400 && !String(r.headers.get('content-type')).includes('pdf'), `the author's private media route (${r.status})`);
    }

    // In the browser: no PDF request or link before the Worked solution tab, then the link and the viewer.
    const tools = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, 'package.json')), {chromium} = tools('playwright'), {default: AxeBuilder} = tools('@axe-core/playwright');
    const browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {})});
    try {
      for (const width of [375, 1440]) for (const theme of ['light', 'dark']) {
        const tag = `${width} ${theme}`;
        const context = await browser.newContext({viewport: {width, height: 900}, reducedMotion: 'reduce'}), page = await context.newPage(), errors = [], requested = [];
        page.on('pageerror', e => errors.push(e.message)); page.on('request', r => requested.push(r.url()));
        await context.addInitScript(t => localStorage.setItem('theme', t), theme);
        await page.route('**/public-solution/media/**', route => route.fulfill({status: 200, contentType: 'application/pdf', body: pdf}));
        await page.goto(url);
        const tab = page.getByRole('tab', {name: 'Worked solution', exact: true}); await tab.waitFor();
        await page.waitForLoadState('networkidle');
        assert.equal(await page.evaluate(id => { const c = document.body.cloneNode(true); c.querySelectorAll('script,noscript').forEach(n => n.remove()); return c.innerHTML.includes(id); }, open.file), false, `${tag}: no PDF id in the page before the tab`);
        assert.equal(requested.some(u => u.includes(open.file)), false, `${tag}: no PDF request before the tab`);
        assert.equal(await page.getByRole('link', {name: 'Open the official solution (PDF)'}).count(), 0, `${tag}: no PDF link before the tab`);
        await tab.click();
        const link = page.getByRole('link', {name: 'Open the official solution (PDF)', exact: true}); await link.waitFor();
        assert.equal(await link.getAttribute('href'), path, `${tag}: the link goes through the gated route`);
        const box = await link.boundingBox(); assert.ok(box.height >= 44, `${tag}: the link is at least 44px`);
        await page.locator('[data-pdf-rendered="true"]').first().waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${tag}: no sideways scroll`);
        const axe = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        assert.deepEqual(axe.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => v.id), [], `${tag}: axe`);
        assert.deepEqual(errors, [], `${tag}: page errors`);
        if (process.env.PUBLIC_SOLUTION_PRODUCTION_SCREENSHOTS) { await mkdir(process.env.PUBLIC_SOLUTION_PRODUCTION_SCREENSHOTS, {recursive: true}); await page.screenshot({path: join(process.env.PUBLIC_SOLUTION_PRODUCTION_SCREENSHOTS, `solution-pdf-${width}-${theme}.png`), fullPage: true}); }
        await context.close();
      }
    } finally { await browser.close(); }
    console.log('PASS production solution PDF: only in initialSolution and the no-JS solution, absent on a private publication, no request or link before the tab, guessed URLs refused, link and viewer at 375 and 1440, light and dark, with axe.');
  } finally {
    if (server) { try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill('SIGTERM'); } await new Promise(r => { if (server.exitCode !== null) r(); else server.on('close', r); setTimeout(r, 5000); }); }
    await db.end();
    await pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  }
}
