import assert from 'node:assert/strict';
import test from 'node:test';
import {assertQualified,classifyInventory} from '../scripts/csp/route-inventory.mjs';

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
