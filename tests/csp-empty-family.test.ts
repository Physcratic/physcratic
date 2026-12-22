import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {assertQualified,checkResponse,classifyInventory,documentKnown} from '../scripts/csp/route-inventory.mjs';

// /guides/[slug] has fallback false and, while no edition is available, no generated params.
const inventory=(fallback:boolean|null,variants:string[]=[])=>{
  const routes:Record<string,{dataRoute:string;srcRoute?:string}>={'/learn':{dataRoute:'/learn.rsc'}};
  for(const v of variants)routes[v]={srcRoute:'/guides/[slug]',dataRoute:`${v}.rsc`};
  return classifyInventory({pages:['/learn','/guides/[slug]'],sourcePages:['/learn','/guides/[slug]'],prerender:{routes,dynamicRoutes:{'/guides/[slug]':{fallback}}},matchers:[],hashRoutes:['/learn',...variants]});
};

test('an empty fallback false family is covered, because it only ever serves the verified not-found page',()=>{
  const result=inventory(false);
  assert.equal(result.documents.find(d=>d.route==='/guides/[slug]')?.strategy,'empty-static-family');
  assertQualified(result);
});

test('the empty family rule does not cover a family that can render on demand',()=>{
  assert.throws(()=>assertQualified(inventory(null)),/Unclassified HTML/);
  assert.throws(()=>assertQualified(classifyInventory({pages:['/x/[id]'],sourcePages:['/x/[id]'],prerender:{routes:{},dynamicRoutes:{}},matchers:[],hashRoutes:[]})),/Unclassified HTML/);
});

test('once the family has generated pages they still need build hashes',()=>{
  const result=classifyInventory({pages:['/guides/[slug]'],sourcePages:['/guides/[slug]'],prerender:{routes:{'/guides/a':{srcRoute:'/guides/[slug]',dataRoute:'/guides/a.rsc'}},dynamicRoutes:{'/guides/[slug]':{fallback:false}}},matchers:[],hashRoutes:[]});
  assert.throws(()=>assertQualified(result),/Unclassified HTML/);
  assertQualified(inventory(false,['/guides/a']));
});

// The not-found document a fallback false family serves, and the artifact that records its hash.
const notFoundHtml='<!DOCTYPE html><html><body><h1>Page not found</h1></body></html>';
const artifact={routes:{'/_not-found':{htmlDigest:createHash('sha256').update(notFoundHtml).digest('base64')}}};
const html=(status:number,body?:string)=>({status,contentType:'text/html; charset=utf-8',...(body===undefined?{}:{body})});

test('a path in an empty family is not a known document, so its HTML must be the verified not-found page',()=>{
  const result=inventory(false);
  assert.equal(documentKnown(result,'/guides/x3e-missing-edition'),false);
  assert.equal(checkResponse(result,'/guides/x3e-missing-edition',html(404,notFoundHtml),artifact),'html-document');
  assert.throws(()=>checkResponse(result,'/guides/x3e-missing-edition',html(404,'<html><body>an edition</body></html>'),artifact),/Unclassified HTML response/);
  assert.throws(()=>checkResponse(result,'/guides/x3e-missing-edition',html(200,notFoundHtml),artifact),/Unclassified HTML response/);
  assert.throws(()=>checkResponse(result,'/guides/x3e-missing-edition',html(404),artifact),/Unclassified HTML response/);
  assert.equal(documentKnown(result,'/learn'),true,'other documents are unaffected');
});

test('once the family has real pages, its generated pages are known documents again',()=>{
  const result=inventory(false,['/guides/a']);
  assert.equal(result.documents.find(d=>d.route==='/guides/[slug]')?.strategy,'static-hashes');
  assert.equal(documentKnown(result,'/guides/a'),true);
  assert.equal(checkResponse(result,'/guides/a',html(200,'<html><body>Edition</body></html>'),artifact),'html-document');
  assert.equal(checkResponse(result,'/guides/a.rsc',{status:200,contentType:'text/x-component'},artifact),'rsc');
});
