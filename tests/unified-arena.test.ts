import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {UnifiedProblemCard,likeProps} from '../components/physics/unified-arena-collection';
import {collectionEntrySchema} from '../lib/unified-arena';
test('shared cards preserve readers, publisher, public author badges and source rights',()=>{
 const internal=renderToStaticMarkup(React.createElement(UnifiedProblemCard,{problem:{key:'arena:arena-mind-the-gap',kind:'arena',id:'arena-mind-the-gap',title:'Mind the Gap',tags:[],summary:'Original',elo:1350,estimatedDifficulty:null,author:null}}));assert.ok(internal.includes('/dashboard/problems/arena-mind-the-gap'));assert.ok(internal.includes('Published by Physcratic'));
 const entry=collectionEntrySchema.parse({key:'authored:00000000-0000-4000-8000-000000000001',kind:'authored',id:'00000000-0000-4000-8000-000000000001',title:'<script>unsafe</script>',tags:['Mechanics'],summary:'Published',estimatedDifficulty:'Intermediate',author:{handle:'public_author',displayName:'Public author',selectedIds:['first-spark','problem-weaver']},provenance:{kind:'authorized',source:'Original source',rightsDeclaration:'With permission'}});
 const html=renderToStaticMarkup(React.createElement(UnifiedProblemCard,{problem:entry}));assert.ok(html.includes('/dashboard/authored/'+entry.id));assert.ok(html.includes('/u/public_author'));assert.ok(html.includes('First Spark'));assert.ok(html.includes('Problem Weaver'));assert.ok(!html.includes('Original source'));assert.ok(!html.includes('With permission'));assert.ok(!html.includes('Attribution and rights'));assert.ok(!html.includes('<script>unsafe'));
 assert.match(html, /<div class="flex [^"]*flex-wrap [^"]*"><p [^>]*>By\s<a [^>]*href="\/u\/public_author"[^>]*>Public author<\/a><\/p><div aria-label="Achievement showcase"/);
 const privateHtml=renderToStaticMarkup(React.createElement(UnifiedProblemCard,{problem:{...entry,author:null}}));assert.ok(privateHtml.includes('Community author'));assert.ok(!privateHtml.includes('/u/public_author'));
 const deleted = collectionEntrySchema.parse({ ...entry, author: null, authorDeleted: true });
 const deletedHtml = renderToStaticMarkup(React.createElement(UnifiedProblemCard, { problem: deleted }));
 assert.match(deletedHtml, /<button[^>]*>\[deleted\]<\/button>/);
 assert.doesNotMatch(deletedHtml, /\/u\/|Achievement showcase|public_author/);
 assert.equal(collectionEntrySchema.safeParse({ ...entry, authorDeleted: true }).success, false);
});

test("the completed card adds a status without adding another control", () => {
 const entry = collectionEntrySchema.parse({
  key:"arena:arena-mind-the-gap",kind:"arena",id:"arena-mind-the-gap",title:"Mind the Gap",tags:[],
  summary:"Original",elo:1350,estimatedDifficulty:null,author:null,completed:true,
 });
 const html = renderToStaticMarkup(React.createElement(UnifiedProblemCard, { problem: entry }));
 assert.match(html, /aria-hidden="true"[^>]*>[\s\S]*Marked complete/);
 assert.equal((html.match(/<a[\s>]/g) ?? []).length, 1);
 assert.doesNotMatch(renderToStaticMarkup(React.createElement(UnifiedProblemCard, { problem: { ...entry, completed: undefined } })), /Marked complete/);
});

test("attempted and personal completion render independently", () => {
 const entry = collectionEntrySchema.parse({
  key:"arena:arena-mind-the-gap",kind:"arena",id:"arena-mind-the-gap",title:"Mind the Gap",tags:[],
  summary:"Original",elo:1350,estimatedDifficulty:null,author:null,
 });
 for (const attempted of [undefined,false,true]) for (const completed of [undefined,true] as const) {
  const html = renderToStaticMarkup(React.createElement(UnifiedProblemCard,{problem:{...entry,completed},attempted}));
  assert.equal(html.includes(">Saved attempt<"),attempted===true);
  assert.equal(html.includes(">No saved attempt<"),attempted===false);
  assert.equal(html.includes("data-personal-completion"),completed===true);
 }
});

test("a card without statistics says so without guessing why", () => {
 const base = { stat: undefined, loading: false, busy: false, signedIn: true, verified: true, loadError: "", actionError: "", toggle() {} };
 assert.equal(likeProps(base).likeStatus, "Statistics aren't available for this problem right now.");
 assert.equal(likeProps({ ...base, loading: true }).likeStatus, "Loading statistics…");
 assert.equal(likeProps({ ...base, loadError: "Statistics unavailable." }).likeStatus, "Statistics unavailable.");
});
