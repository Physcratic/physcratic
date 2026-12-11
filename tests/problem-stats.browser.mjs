import axeSettle from "./axe-settle.cjs";
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {mkdtemp,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {syntheticFavouriteCount} from '../lib/community/synthetic-favourites.ts';
import {createProblemStatsApi} from '../lib/community/problem-stats-api.ts';
import {achievementFixtures,installAchievementFixtures} from './community-achievement-fixtures.ts';
const req=createRequire(import.meta.url),tools=createRequire(join(process.env.AUTHORING_BROWSER_TOOLS,'package.json'));
const {chromium}=tools('playwright'),{default:AxeBuilder}=tools('@axe-core/playwright'),{build}=createRequire(req.resolve('tsx'))('esbuild');
axeSettle.settleAxeBuilder(AxeBuilder);
const url=new URL(process.env.AUTHORING_TEST_DATABASE_URL);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/physcratic_authoring_test');
const schema='stats_ui_'+randomUUID().replaceAll('-',''),admin=new Pool({connectionString:url.href}),pool=new Pool({connectionString:url.href,options:`-c search_path=${schema},public`});const temp=await mkdtemp(join(tmpdir(),'stats-ui-'));let browser,server,origin;const errors=[];let reads=0,delay=0,fail=false,failReads=false,demoEnabled=true,reviewerFavouritesEnabled=false;
try{
 await admin.query(`CREATE SCHEMA ${schema}`);await installAchievementFixtures(pool);await pool.query('BEGIN;'+await readFile('migrations/0012_community_problem_stats.up.sql','utf8')+'COMMIT;');const f=achievementFixtures(pool);await f.user('owner');await f.user('student');await f.user('other');const p=await f.problem('owner',['numeric','numeric']);await f.submit(p,'student',0);await f.submit(p,'student',1);
 const keys=['authored:'+p.id,'arena:arena-mind-the-gap'];
 const api=createProblemStatsApi({pool,user:async r=>{const id=r.headers.get('x-test-user');return id?{id,emailVerified:true}:null;},origin:r=>r.headers.get('origin')===origin},()=>demoEnabled,()=>reviewerFavouritesEnabled);
 await build({entryPoints:['tests/problem-stats-harness.tsx'],outfile:join(temp,'bundle.js'),bundle:true,platform:'browser',jsx:'automatic',alias:{'@':process.cwd()},define:{'process.env.NODE_ENV':'"development"','process.env':'{}'},logLevel:'silent'});execFileSync('node_modules/.bin/tailwindcss',['-i','app/globals.css','-o',join(temp,'style.css')],{stdio:'pipe'});
 server=createServer(async(req,res)=>{try{const u=new URL(req.url,origin),id=req.headers.cookie?.match(/test_user=(owner|student|other)/)?.[1];if(u.pathname==='/api/auth/get-session'){const now=new Date().toISOString();res.setHeader('content-type','application/json');res.end(JSON.stringify(id?{user:{id,name:'PRIVATE_NAME',email:'PRIVATE_EMAIL@example.invalid',emailVerified:true,createdAt:now,updatedAt:now},session:{id:'synthetic',token:'synthetic',userId:id,createdAt:now,updatedAt:now,expiresAt:new Date(Date.now()+86400000).toISOString()}}:null));return;}
 if(u.pathname==='/api/community/problem-stats'){if(req.method==='GET')reads++;const chunks=[];for await(const c of req)chunks.push(c);const h=new Headers(Object.entries(req.headers).filter(([,v])=>typeof v==='string'));if(id)h.set('x-test-user',id);const r=(fail||(failReads&&req.method==='GET'))?Response.json({error:'PRIVATE_ERROR'},{status:503}):await api(new Request(u,{method:req.method,headers:h,body:req.method==='GET'?undefined:Buffer.concat(chunks)}));if(delay)await new Promise(resolve=>setTimeout(resolve,delay));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());return;}
 if(['/bundle.js','/style.css'].includes(u.pathname)){res.setHeader('content-type',u.pathname.endsWith('.js')?'application/javascript':'text/css');res.end(await readFile(join(temp,u.pathname.slice(1))));return;}
 res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="en"><head><title>Stats test</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>');}catch(e){errors.push(String(e));res.writeHead(500);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());const path='/?'+new URLSearchParams(keys.map(k=>['key',k]));
 await page.goto(origin+path);await page.getByText('1 verified solve',{exact:true}).first().waitFor();assert.equal(reads,1);assert.equal(await page.getByText('Verified solves unavailable',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Reload statistics'}).count(),0);assert.ok(await page.getByRole('link',{name:'Sign in to favourite'}).count());assert.ok(!(await page.locator('body').innerText()).includes('PRIVATE_NAME'));
 const arena=page.locator(`[data-problem-card="${keys[1]}"]`);
 const demoLabel=`Demo count: ${syntheticFavouriteCount(keys[1])} synthetic favourites`;
 const demoCount=arena.getByText(demoLabel,{exact:true});
 const detailDemoCount=page.getByRole('region',{name:'Detail statistics'}).getByText(demoLabel,{exact:true});
 await demoCount.waitFor();await detailDemoCount.waitFor();
 await context.addCookies([{name:'test_user',value:'student',url:origin}]);await page.reload();const authored=page.locator(`[data-problem-card="${keys[0]}"]`);
 await demoCount.waitFor();
 const arenaSave=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/community/problem-stats'&&r.request().method()==='PUT');
 await arena.getByRole('button',{name:'Favourite',exact:true}).click();
 await arena.getByText('1 favourite',{exact:true}).waitFor();assert.equal(await demoCount.count(),1);
 assert.equal((await arenaSave).status(),200);
 await page.reload();await demoCount.waitFor();await arena.getByRole('button',{name:'Favourited',exact:true}).waitFor();
 demoEnabled=false;await page.reload();await arena.getByRole('button',{name:'Favourited',exact:true}).waitFor();assert.equal(await demoCount.count(),0);assert.equal(await detailDemoCount.count(),0);
 demoEnabled=true;await page.reload();await demoCount.waitFor();
 failReads=true;
 await arena.getByRole('button',{name:'Favourited',exact:true}).click();
 await arena.getByRole('alert').waitFor();assert.equal(await demoCount.count(),0);
 failReads=false;await page.reload();await demoCount.waitFor();await arena.getByText('0 favourites',{exact:true}).waitFor();

 // The toggle shows the change at once, before the save finishes. Wait for the saved answer, so the reload checks that it persisted.
 const favouriteSaved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/community/problem-stats'&&r.request().method()==='PUT');
 await authored.getByRole('button',{name:'Favourite',exact:true}).click();await authored.getByRole('button',{name:'Favourited',exact:true}).waitFor();assert.equal(await authored.getByRole('button',{name:'Favourited',exact:true}).getAttribute('aria-pressed'),'true');assert.equal((await favouriteSaved).status(),200);await page.reload();await authored.getByRole('button',{name:'Favourited',exact:true}).waitFor();
 for(const width of [1440,375])for(const theme of ['light','dark']){await page.setViewportSize({width,height:1000});await page.evaluate(async theme=>{document.documentElement.classList.toggle('dark',theme==='dark');await new Promise(requestAnimationFrame);await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));},theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual((await new AxeBuilder({page}).analyze()).violations,[]);await page.screenshot({path:join(temp,`stats-${width}-${theme}.png`),fullPage:true});}
 // Refresh account in-place while an old account's delayed read is in flight.
 delay=1200;const delayedRead=page.waitForRequest(r=>r.method()==='GET'&&new URL(r.url()).pathname==='/api/community/problem-stats');await page.reload({waitUntil:'domcontentloaded'});await delayedRead;await context.addCookies([{name:'test_user',value:'other',url:origin}]);await page.getByRole('button',{name:'Refresh account'}).click();await authored.getByRole('button',{name:'Favourite',exact:true}).waitFor();await page.waitForTimeout(1400);await demoCount.waitFor();assert.equal(await authored.getByRole('button',{name:'Favourite',exact:true}).getAttribute('aria-pressed'),'false');delay=0;
 fail=true;await authored.getByRole('button',{name:'Favourite',exact:true}).click();await authored.getByRole('alert').waitFor();assert.ok(!(await page.locator('body').innerText()).includes('PRIVATE_ERROR'));fail=false;await page.reload();await authored.getByRole('button',{name:'Favourite',exact:true}).waitFor();
 await context.addCookies([{name:'test_user',value:'student',url:origin}]);await page.reload();await authored.getByRole('button',{name:'Favourited',exact:true}).focus();
 // Same here: the count drops at once, so the saved answer is what shows the unfavourite worked.
 const unfavouriteSaved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/community/problem-stats'&&r.request().method()==='PUT');
 await page.keyboard.press('Enter');await authored.getByText('0 favourites',{exact:true}).waitFor();assert.equal((await unfavouriteSaved).status(),200);
 await pool.query("UPDATE authored_problem SET state='draft' WHERE id=$1",[p.id]);await page.reload();await authored.getByText("Statistics aren't available for this problem right now.",{exact:true}).waitFor();assert.equal(await authored.getByRole('button',{name:'Favourite',exact:true}).count(),0);
 // Deployment-wide demonstration counts work for guests and signed-in users. The page shows no demo notice text.
 demoEnabled=false;reviewerFavouritesEnabled=true;await context.clearCookies();await page.reload();
 const seed=syntheticFavouriteCount(keys[1]);
 const notice=page.getByText('Demo preview. Favourite counts include simulated activity.',{exact:true});
 assert.equal(await notice.count(),0);
 await arena.getByText(`${seed} favourites`,{exact:true}).waitFor();
 assert.equal(await demoCount.count(),0);assert.equal(await detailDemoCount.count(),0);
 await page.getByRole('region',{name:'Detail statistics'}).getByText(`${seed} favourites`,{exact:true}).waitFor();
 await context.addCookies([{name:'test_user',value:'student',url:origin}]);await page.reload();assert.equal(await notice.count(),0);
 const reviewerSave=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/community/problem-stats'&&r.request().method()==='PUT');
 await arena.getByRole('button',{name:'Favourite',exact:true}).click();assert.equal((await reviewerSave).status(),200);
 await page.reload();assert.equal(await notice.count(),0);await arena.getByText(`${seed+1} favourites`,{exact:true}).waitFor();
 assert.equal((await pool.query('SELECT favourites::int AS n FROM community_problem_total WHERE problem_key=$1',[keys[1]])).rows[0].n,1);
 reviewerFavouritesEnabled=false;await page.reload();await arena.getByText('1 favourite',{exact:true}).waitFor();assert.equal(await notice.count(),0);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({result:'passed',views:2,artifacts:temp}));
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await pool.end();await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await admin.end();}
