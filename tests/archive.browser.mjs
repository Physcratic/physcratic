import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { allProblemPages } from '../lib/seo/problem-pages.ts';
import { catalogProblems } from '../lib/corpus-catalog.ts';
import { getEstimatedProblemElo } from '../lib/problem-archive.ts';
import { olympiadHost } from '../lib/olympiad-hosts.ts';
import { siteUrl } from '../lib/site.ts';
const require = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, 'package.json'));
const {chromium} = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;
const origin = process.env.BROWSER_TEST_ORIGIN;
assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
const output = process.env.ARCHIVE_SCREENSHOTS ?? '/workspace/artifacts/physcratic-p4a';
await mkdir(output,{recursive:true});
const pages = allProblemPages().filter(p=>p.kind==='archive');
const expected = ['IPhO','APhO','EuPhO'].flatMap(c=>pages.filter(p=>p.competition===c).sort((a,b)=>b.year-a.year||a.number-b.number));
let checks=0;const ok=(condition,message)=>{assert.ok(condition,message);checks++;};
const newest=code=>Math.max(...pages.filter(p=>p.competition===code).map(p=>p.year));
// The Christmas lights hang 24px below the bar. The space is the same in every theme, so it is checked in whichever one shows.
const checkHeader=async(page,current)=>{
 ok(await page.evaluate(()=>document.querySelector('[data-archive-header]').getBoundingClientRect().top-document.querySelector('header').getBoundingClientRect().bottom>=32),'content starts clear of the lights');
 const nav=page.getByRole('navigation',{name:'Olympiads',exact:true});
 assert.deepEqual(await nav.locator('[aria-current]').evaluateAll(es=>es.map(e=>e.getAttribute('aria-label'))),[current]);checks++;
 ok(await page.locator('[data-archive-header] a').evaluateAll(es=>es.every(e=>e.getBoundingClientRect().height>=43.5)),'44px targets');
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
};
const checkJump=async(page,id)=>{
 await page.waitForFunction(id=>{const top=document.getElementById(`${id}-heading`).getBoundingClientRect().top;return top>=72&&top<=innerHeight/2;},id,{timeout:5000});checks++;
};
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try {
 for(const theme of ['light','dark'])for(const width of [375,768,1440]){
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme:theme,reducedMotion:'reduce'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.addInitScript(t=>localStorage.setItem('theme',t),theme);
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Every year starts closed, so the cards are in the page but not shown until their year is opened.
  await page.goto(origin+'/problems/archive');await page.locator('[data-problem-card]').first().waitFor({state:'attached'});
  ok(await page.locator('details[data-archive-year]:not([open])').count()===await page.locator('details[data-archive-year]').count(),'every year starts closed');
  ok(await page.evaluate(()=>document.documentElement.scrollHeight)<(width<768?6000:5000),'a short list of years, not every card');
  ok(await page.locator('details[data-archive-year] > summary').evaluateAll(es=>es.every(e=>e.getBoundingClientRect().height>=43.5)),'year rows are 44px targets');
  ok(await page.locator('[data-problem-card]').count()===expected.length,`${expected.length} visible archive entries`);
  assert.deepEqual(await page.locator('[data-problem-card]').evaluateAll(es=>es.map(e=>e.dataset.problemCard)),expected.map(p=>p.id));checks++;
  ok(await page.locator('main').count()===1 && await page.locator('h1').count()===1,'single main and h1');
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
  ok(await page.locator('link[rel=canonical]').getAttribute('href')===`${siteUrl()}/problems/archive`,'canonical unchanged');
  await page.keyboard.press('Tab');ok(await page.evaluate(()=>document.activeElement.textContent.includes('Skip to content')),'keyboard skip first');
  await page.keyboard.press('Enter');ok(await page.evaluate(()=>document.activeElement.id==='main-content'),'skip focuses main');
  await checkHeader(page,'All olympiads');
  await page.getByRole('navigation',{name:'APhO years',exact:true}).getByRole('link',{name:String(newest('APhO')),exact:true}).click();
  await checkJump(page,`apho-${newest('APhO')}`);
  ok(await page.evaluate(id=>document.getElementById(id).open,`apho-${newest('APhO')}`),'a year chip opens its year');
  ok(await page.locator(`#apho-${newest('APhO')} [data-problem-card]`).first().isVisible(),'the opened year shows its cards');
  // The olympiad and year pages: the same header and cards.
  await page.goto(origin+'/problems/archive/ipho');
  const ipho=expected.filter(p=>p.competition==='IPhO');
  assert.deepEqual(await page.locator('[data-problem-card]').evaluateAll(es=>es.map(e=>e.dataset.problemCard)),ipho.map(p=>p.id));checks++;
  await checkHeader(page,'IPhO: International Physics Olympiad');
  // The newest year starts open and every other year is closed, with its cards still in the page.
  assert.deepEqual(await page.locator('details[data-archive-year][open]').evaluateAll(es=>es.map(e=>e.id)),[`ipho-${newest('IPhO')}`]);checks++;
  ok(await page.locator(`#ipho-${newest('IPhO')} [data-problem-card]`).first().isVisible(),'the newest year shows its cards');
  await page.getByRole('navigation',{name:'IPhO years',exact:true}).getByRole('link',{name:'2024',exact:true}).click();
  await checkJump(page,'ipho-2024');
  ok(await page.evaluate(()=>document.getElementById('ipho-2024').open),'the hub year chip opens its year');
  for(const year of [2025,Math.min(...ipho.map(p=>p.year))]){
   await page.goto(origin+`/problems/archive/ipho/${year}`);
   assert.deepEqual(await page.locator('[data-problem-card]').evaluateAll(es=>es.map(e=>e.dataset.problemCard)),ipho.filter(p=>p.year===year).map(p=>p.id));checks++;
   await checkHeader(page,'IPhO: International Physics Olympiad');
   const chip=page.getByRole('navigation',{name:'IPhO years',exact:true}).locator('[aria-current=page]');
   ok(await chip.textContent()===String(year),`${year} chip marked`);
   await page.waitForFunction(()=>{const c=document.querySelector('nav[aria-label="IPhO years"] [aria-current=page]').getBoundingClientRect();return c.left>=0&&c.right<=innerWidth;},undefined,{timeout:5000});checks++;
   ok(await page.evaluate(()=>scrollY===0),'marking the year does not scroll the page');
  }
  await page.goto(origin+'/problems/archive');
  const result=await new AxeBuilder({page}).analyze();ok(!result.violations.some(v=>['serious','critical'].includes(v.impact)),JSON.stringify(result.violations));
  await page.screenshot({path:`${output}/after-${width}-${theme}.png`});
  ok(errors.length===0,errors.join(';'));
  await context.close();
 }
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:375,height:1000}});
 const page=await context.newPage();await page.goto(origin+'/problems/archive');
 const html=await page.content();await writeFile(`${output}/archive-server.html`,html);
 for(const p of expected){
  const card=page.locator(`[data-problem-card="${p.id}"]`);const c=catalogProblems.find(c=>c.id===p.id);
  ok(await card.getByRole('link',{name:/^Open problem/,includeHidden:true}).getAttribute('href')===p.path,`${p.id} crawlable reader`);
  ok((await card.textContent()).includes(p.title),`${p.id} retained title`);
  ok(await card.getAttribute('data-competition')===p.competition,`${p.id} source`);
  const host=olympiadHost(c.competition,c.year);if(host)ok(await card.getByRole('img',{name:`Hosted by ${host.country}${host.online?' (online)':''}`,exact:true,includeHidden:true}).count()===1,`${p.id} verified host`);
  const rating=getEstimatedProblemElo(p.id);if(rating!==undefined)ok((await card.textContent()).includes(rating.toLocaleString('en-US')),`${p.id} existing rating`);
  const response=await fetch(origin+p.path);const body=await response.text();
  ok(response.status===200 && body.includes(`href="${siteUrl()}${p.path}"`),`${p.id} live reader and canonical`);
 }
 for(const c of ['IPhO','APhO','EuPhO'])for(const y of new Set(pages.filter(p=>p.competition===c).map(p=>p.year)))ok(await page.locator(`[id="${c.toLowerCase()}-${y}"]`).count()===1,`${c} ${y} preserved fragment`);
 const graph=JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent());ok(JSON.stringify(graph).includes('ItemList'),'structured list');
 await page.goto(origin+'/problems/archive/ipho');ok(await page.locator('details[data-archive-year][open]').count()===1,'one open year without JavaScript');ok(await page.locator('details[data-archive-year]:not([open]) a[href^="/dashboard/problems/"]').count()===pages.filter(p=>p.competition==='IPhO'&&p.year!==newest('IPhO')).length,'closed years keep their links');
 ok(await page.locator('a[href^="/dashboard/problems/ipho-"]').count()>=pages.filter(p=>p.competition==='IPhO').length,'every IPhO problem link is in the olympiad page HTML');
 await page.goto(origin+'/problems/archive');
 await page.locator('#ipho-2025 > summary').click();ok(await page.evaluate(()=>document.getElementById('ipho-2025').open),'a year opens without JavaScript');
 await page.locator('a[href="/dashboard/problems/ipho-2025-t2"]').click();ok(page.url().endsWith('/dashboard/problems/ipho-2025-t2'),'no-JS reader navigation');
 // Topic routes now share the Dashboard shell, with their own registry-derived directory.
 await page.goto(origin+'/problems/topics/mechanics');ok(await page.locator('aside').count()===1,'topic Dashboard shell');
 await context.close();console.log(`archive.browser: ${checks} checks passed; ${expected.length} reader URLs verified; ${output}`);
}finally{await browser.close();}
