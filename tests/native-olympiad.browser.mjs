// Real native reader, MathLive and stateless checker. Auth is a browser-only synthetic adapter.
import axeSettle from "./axe-settle.cjs";
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { olympiadDefinitions } from '../lib/olympiad/keys.ts';
import { handleArchiveGrade } from '../lib/archive-grading-request.ts';
import { importedProblemSchema } from '../lib/imported-corpus-schema.ts';
const require = createRequire(import.meta.url);
const tools = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS || '/tmp/physcratic-editor-test','package.json'));
const { chromium } = tools('playwright');
const { default: AxeBuilder } = tools('@axe-core/playwright');
axeSettle.settleAxeBuilder(AxeBuilder);
const { build } = createRequire(require.resolve('tsx'))('esbuild');
import { nativeOlympiadContent } from '../lib/olympiad/native-content.ts';
const index = JSON.parse(await readFile('lib/corpus/import-index.json','utf8'));
// Which keyed problems to open. NATIVE_BROWSER_SAMPLE=all opens every one. Otherwise a fixed sample that covers every
// answer kind and all three olympiads, the first key only problem, and every problem whose key or record changed
// against NATIVE_BROWSER_BASE. A key or definition change always changes its generated grading file, which CI
// rebuilds and diffs, so the changed files name the changed problems. If the diff cannot be read, every problem runs.
const fixedSample = ['eupho-2018-t1','eupho-2018-t2','eupho-2022-t3','ipho-2012-t2','ipho-2010-t2','apho-2012-t1','apho-2012-t3','apho-2014-t2'];
function changedIds() {
  const base = process.env.NATIVE_BROWSER_BASE;
  if (!base) return null;
  try {
    const files = execFileSync('git',['diff','--name-only',base,'HEAD','--','public/corpus/grading','public/corpus/problems','public/corpus/english-problems'],{encoding:'utf8'}).split('\n').filter(Boolean);
    // A shared key module changed. Its effect on each problem shows in the grading files, so only those are named.
    return new Set(files.map(f => /\/((?:ipho|apho|eupho)-\d{4}-t\d+)\.json$/.exec(f)?.[1]).filter(Boolean));
  } catch (e) { console.log('Could not diff against '+base+', running every keyed problem. '+e.message); return null; }
}
const changed = process.env.NATIVE_BROWSER_SAMPLE === 'all' ? null : changedIds();
const selected = changed === null && (process.env.NATIVE_BROWSER_SAMPLE === 'all' || process.env.NATIVE_BROWSER_BASE) ? olympiadDefinitions
  : olympiadDefinitions.filter(d => fixedSample.includes(d.problemId) || changed?.has(d.problemId) || d === olympiadDefinitions.find(k => !Object.hasOwn(nativeOlympiadContent,k.problemId)));
assert.ok(fixedSample.every(id => olympiadDefinitions.some(d => d.problemId === id)), 'every sampled problem is keyed');
console.log('Opening '+selected.length+' of '+olympiadDefinitions.length+' keyed problems'+(changed ? ', changed: '+([...changed].join(' ')||'none') : '')+'.');
const records = new Map(await Promise.all(selected.map(async d => [d.problemId,importedProblemSchema.parse(JSON.parse(await readFile('public'+index.problems.find(p=>p.id===d.problemId).path,'utf8')))])));
const temp = await mkdtemp(join(tmpdir(),'physcratic-native-'));
let browser,server,origin,checks=0,statelessPosts=0,persistentPosts=0;
const errors=[];
try {
  const built=await build({entryPoints:['tests/native-olympiad-harness.tsx'],outdir:temp,entryNames:'bundle',chunkNames:'lazy-[name]-[hash]',bundle:true,splitting:true,metafile:true,format:'esm',platform:'browser',jsx:'automatic',alias:{'@':process.cwd(),'@/lib/auth-client':resolve('tests/practice-session-fixture.ts')},define:{'process.env.NODE_ENV':'"development"','process.env':'{}'},logLevel:'silent'});
  const assets=new Set(Object.keys(built.metafile.outputs).map(p=>'/'+basename(p)));
  execFileSync(process.execPath,[require.resolve('tailwindcss/lib/cli.js'),'-i','app/globals.css','-o',join(temp,'style.css')],{stdio:'pipe'});
  server=createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,origin);
      res.setHeader('Cache-Control','no-store');
      if(assets.has(url.pathname)||url.pathname==='/style.css'){
        res.setHeader('Content-Type',url.pathname.endsWith('.css')?'text/css':'application/javascript');
        res.end(await readFile(join(temp,basename(url.pathname))));return;
      }
      if(url.pathname.startsWith('/corpus/')&&!url.pathname.includes('..')){
        res.setHeader('Content-Type',url.pathname.endsWith('.png')?'image/png':url.pathname.endsWith('.pdf')?'application/pdf':'application/json');
        res.end(await readFile('public'+url.pathname));return;
      }
      if(url.pathname==='/api/archive-grade'){
        statelessPosts++;const chunks=[];for await(const c of req)chunks.push(c);
        const headers=new Headers();for(const[k,v]of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
        const response=await handleArchiveGrade(new Request(url,{method:'POST',headers,body:Buffer.concat(chunks)}),[origin]);
        res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
      }
      if(url.pathname.startsWith('/api/')){
        if(req.method==='POST')persistentPosts++;
        res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Synthetic provider unavailable"}');return;
      }
      const record=records.get(url.searchParams.get('id'));if(!record){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Native olympiad test</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script>window.__nativeRecord='+JSON.stringify(record).replaceAll('<','\\u003c')+'</script><script type="module" src="/bundle.js"></script></body></html>');
    }catch(e){res.writeHead(500);res.end(String(e));}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  await mkdir('work',{recursive:true});
  for(const definition of selected)for(const width of [375,1440])for(const theme of ['light','dark']){
    const context=await browser.newContext({viewport:{width,height:1000}});
    await context.addInitScript(theme=>document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.toggle('dark',theme==='dark')),theme);
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/?id='+definition.problemId);
    await page.getByRole('button',{name:'Check answer',exact:true}).waitFor();
    if(process.env.NATIVE_BROWSER_SESSION !== 'guest') {
      await page.evaluate(()=>window.__setPracticeSession('Synthetic',true));
      await page.getByRole('button',{name:'Check answer',exact:true}).waitFor();
    }
    assert.equal(await page.locator('iframe,embed,object').count(),0);checks++;
    assert.equal(await page.getByRole('heading',{level:1}).count(),1);checks++;
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);checks++;
    for(const part of definition.parts){
      if(part.kind==='self-review')await page.getByLabel('Your reasoning for '+part.sourcePart,{exact:true}).fill('My reasoning stays separate from automatic checking.');
      else if(part.kind==='numeric')await page.locator('input[inputmode="decimal"]').nth(definition.parts.filter(p=>p.kind==='numeric').indexOf(part)).fill(String(part.target));
      else{
        const field=page.locator('math-field').filter({visible:true}).nth(definition.parts.filter(p=>p.kind==='expression').indexOf(part));
        await field.waitFor();await field.evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},part.canonical);
      }
    }
    await page.getByRole('tab',{name:/Worked solution/}).click();
    assert.equal(await page.locator('math-field').count(),definition.parts.filter(p=>p.kind==='expression').length);checks++;
    await page.getByRole('tab',{name:/Problem statement/}).click();
    for(const part of definition.parts.filter(p=>p.kind==='self-review')) {
      assert.equal(await page.getByLabel('Your reasoning for '+part.sourcePart,{exact:true}).inputValue(),'My reasoning stays separate from automatic checking.');checks++;
    }
    await page.getByRole('button',{name:'Check answer',exact:true}).focus();
    await page.keyboard.press('Enter');
    await page.getByText('Checked without saving. This result does not update account progress.',{exact:true}).waitFor();checks++;
    const feedback=await page.locator('[id$="-result"]').allTextContents();
    assert.ok(feedback.length>=definition.parts.filter(p=>p.kind!=='self-review').length);checks++;
    assert.ok(feedback.every(t=>t.startsWith('Correct.')),feedback.join('\n'));checks++;
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{}))));// the Solved note fades in, and axe must not read it half blended
    const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
    assert.deepEqual(axe.violations.filter(v=>['serious','critical'].includes(v.impact)),[]);checks++;
    await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'work/native-'+definition.problemId+'-'+width+'-'+theme+'.png'});
    await context.close();
  }
  assert.equal(persistentPosts,0,'signed-in native checks must not reach a persistence/provider endpoint');checks++;
  assert.equal(statelessPosts,selected.length*4);assert.deepEqual(errors,[]);
  console.log('PASS '+checks+' '+(process.env.NATIVE_BROWSER_SESSION === 'guest' ? 'guest' : 'verified')+' native reader, stateless grading, keyboard/axe and account-isolation checks in '+selected.length*4+' width/theme/problem combinations, '+selected.length+' of '+olympiadDefinitions.length+' keyed problems.');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true});}
