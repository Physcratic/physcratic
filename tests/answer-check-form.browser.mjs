// The interaction rules of AnswerCheckForm in a real browser: Check sends the typed answers without leaving the page,
// Enter while composing text does not submit, Try again moves focus to the first part that is not correct, the solved
// note appears on the change only, and the special kind offers the infinity key. Synthetic harness, no network.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const tools = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS || '/tmp/physcratic-editor-test','package.json'));
const { chromium } = tools('playwright');
const { build } = createRequire(require.resolve('tsx'))('esbuild');
const temp = await mkdtemp(join(tmpdir(),'physcratic-check-form-'));
let browser, server, origin, checks = 0;
const errors = [];
try {
  const output = await build({entryPoints:['tests/answer-check-form-harness.tsx'],outdir:temp,entryNames:'bundle',chunkNames:'lazy-[name]-[hash]',bundle:true,splitting:true,metafile:true,format:'esm',platform:'browser',jsx:'automatic',alias:{'@':process.cwd()},define:{'process.env.NODE_ENV':'"development"','process.env':'{}'},logLevel:'silent'});
  const assets = new Set(Object.keys(output.metafile.outputs).map(p => '/'+basename(p)));
  execFileSync(process.execPath,[require.resolve('tailwindcss/lib/cli.js'),'-i','app/globals.css','-o',join(temp,'style.css')],{stdio:'pipe'});
  server = createServer(async(req,res) => {
    const url = new URL(req.url,origin);
    if (assets.has(url.pathname) || url.pathname === '/style.css') { res.setHeader('Content-Type',url.pathname.endsWith('.css')?'text/css':'application/javascript'); res.end(await readFile(join(temp,basename(url.pathname)))); return; }
    if (url.pathname !== '/') { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Answer check form test</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port;
  browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const page = await browser.newPage({viewport:{width:375,height:900}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/');
  const a = page.getByLabel('Part a', {exact:false}).first(), b = page.locator('input[id$="-b"]');
  await a.waitFor();
  const probe = () => page.evaluate(() => window.__probe);

  // Enter while an input method is composing text is cancelled, so the browser never submits the form. A scripted
  // keydown cannot start implicit submission, so the check is that the form cancels it, by keyCode 229 and by isComposing.
  await a.fill('1');
  const composingByFlag = await a.evaluate(el => { const e = new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}); el.dispatchEvent(e); return e.defaultPrevented; });
  assert.equal(composingByFlag, true, 'Enter with isComposing is cancelled'); checks++;
  const plain = await a.evaluate(el => { const e = new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); el.dispatchEvent(e); return e.defaultPrevented; });
  assert.equal(plain, false, 'a plain Enter is left alone'); checks++;
  const composing = await a.evaluate(el => { const e = new KeyboardEvent('keydown',{key:'Enter',keyCode:229,bubbles:true,cancelable:true}); el.dispatchEvent(e); return e.defaultPrevented; });
  assert.equal(composing, true, 'the composing Enter is cancelled'); checks++;

  // Check sends exactly the typed answers and the page does not navigate.
  await b.fill('2');
  await page.evaluate(() => { window.__probe.next = [{partId:'a',status:'correct',message:'A is right.'},{partId:'b',status:'incorrect',message:'B is off.'},{partId:'c',status:'unanswered',message:'Empty.'}]; });
  const before = page.url();
  await page.getByRole('button',{name:'Check answer',exact:true}).click();
  await page.getByText('B is off.').waitFor();
  assert.deepEqual((await probe()).checks, [{a:'1',b:'2'}]); checks++;
  assert.equal(page.url(), before, 'Check stays on the page'); checks++;
  await b.press('Enter');
  await page.waitForTimeout(100);
  assert.equal((await probe()).checks.length, 2, 'a plain Enter in a box checks'); checks++;

  // Try again moves focus to the first gradable part that is not correct, here b.
  await page.getByRole('button',{name:'Try again'}).click();
  assert.equal(await b.evaluate(el => document.activeElement === el), true, 'Try again focuses part b'); checks++;
  assert.equal(await page.getByText('All checkable answers correct',{exact:true}).count(), 0); checks++;

  // Try again follows the results, not the position: with a wrong and b right it goes to a, and it keeps what was typed.
  await page.evaluate(() => { window.__probe.next = [{partId:'a',status:'incorrect',message:'A is off.'},{partId:'b',status:'correct',message:'B is right.'},{partId:'c',status:'inconclusive',message:'Unsure.'}]; });
  await a.fill('9'); await b.fill('2');
  await page.getByRole('button',{name:'Check answer',exact:true}).click();
  await page.getByText('A is off.').waitFor();
  await b.focus();
  await page.getByRole('button',{name:'Try again'}).click();
  assert.equal(await a.evaluate(el => document.activeElement === el), true, 'Try again focuses part a when a is the first part not correct'); checks++;
  assert.equal(await a.inputValue(), '9', 'Try again keeps the typed answer'); checks++;
  assert.equal(await b.inputValue(), '2', 'Try again keeps the other typed answer'); checks++;

  // The Check button carries the tour target, and it stays on the button while busy.
  const checkButton = page.getByRole('button',{name:'Check answer',exact:true});
  assert.equal(await page.locator('[data-tour="check-button"]').count(), 1, 'one tour target for the Check button'); checks++;
  assert.equal(await checkButton.getAttribute('data-tour'), 'check-button', 'the tour target is the Check button itself'); checks++;

  // The special kind offers infinity in its palette. Numeric parts have no palette.
  const field = page.locator('[data-field$="-c"]');
  await field.locator('math-field').first().waitFor({timeout:20000});
  await field.locator('math-field').first().click();
  await page.waitForTimeout(300);
  // The key sits in one of the pad's tabs. Look through each.
  const hasInfinity = async () => { const tabs = page.getByRole('tab'); for (let i = 0; i < await tabs.count(); i++) { await tabs.nth(i).click(); if (await page.getByRole('button',{name:/infinity/}).count()) return true; } return (await page.getByRole('button',{name:/infinity/}).count()) > 0; };
  assert.equal(await hasInfinity(), true, 'the special part has an infinity key'); checks++;

  // While a check is running every box is disabled, the maths field included, and Check says it is working.
  await page.evaluate(() => window.__probe.setBusy(true));
  const busyButton = page.getByRole('button',{name:'Checking…'});
  await busyButton.waitFor();
  assert.equal(await busyButton.isDisabled(), true, 'Check is disabled while busy'); checks++;
  assert.equal(await a.isDisabled(), true, 'the numeric box is disabled while busy'); checks++;
  assert.equal(await field.locator('math-field').first().evaluate(el => el.disabled === true), true, 'the maths field is disabled while busy'); checks++;
  await page.evaluate(() => window.__probe.setBusy(false));
  await page.getByRole('button',{name:'Check answer',exact:true}).waitFor();
  assert.equal(await field.locator('math-field').first().evaluate(el => el.disabled === true), false, 'the maths field is enabled again'); checks++;
  assert.equal(await a.isDisabled(), false); checks++;

  // The solved note appears when every gradable part turns correct.
  await field.locator('math-field').first().click(); await page.keyboard.type('3'); await page.waitForTimeout(200);
  assert.equal(await page.getByText('All checkable answers correct',{exact:true}).count(), 0, 'no solved note before every part is correct'); checks++;
  await page.evaluate(() => { window.__probe.next = [{partId:'a',status:'correct',message:''},{partId:'b',status:'correct',message:''},{partId:'c',status:'correct',message:''}]; });
  await page.getByRole('button',{name:'Check answer',exact:true}).click();
  await page.locator('p[role="status"]', {hasText:'All checkable answers correct'}).waitFor();
  checks++;

  // A long unit beside a number box wraps instead of pushing a 375px page sideways, and the box stays usable.
  const narrow = await browser.newPage({viewport:{width:375,height:900}});
  narrow.on('pageerror',e=>errors.push(e.message));
  await narrow.goto(origin+'/?units=long');
  await narrow.locator('input[id$="-b"]').waitFor();
  const wide = await narrow.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).map(el => el.tagName + '.' + String(el.className).slice(0, 60) + ' ' + Math.round(el.getBoundingClientRect().right)));
  assert.equal(await narrow.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll with long units: ' + wide.join(' | ')); checks++;
  for (const id of ['a','b']) {
    const box = await narrow.locator(`input[id$="-${id}"]`).boundingBox();
    assert.ok(box.width >= 160, `the ${id} box keeps a usable width, got ${Math.round(box.width)}px`); checks++;
    const unit = narrow.locator(`input[id$="-${id}"] + span`);
    assert.equal(await unit.evaluate(el => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth + 1), true, `the ${id} unit stays inside the page`); checks++;
  }
  await narrow.close();
  assert.deepEqual(errors,[]);
  console.log('PASS '+checks+' AnswerCheckForm interaction checks. Synthetic harness.');
} finally { await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true}); }
