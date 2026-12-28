"use client";
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useProblemHistory } from '@/hooks/use-problem-history';
import { authClient } from '@/lib/auth-client';
import { completionChangedEvent } from '@/lib/personal-completions-client';
import { Button } from '@/components/ui/button';
import { unifiedArenaPageSchema, problemHref, type UnifiedArenaPage, type CollectionEntry } from '@/lib/unified-arena';
import { AchievementShowcase } from '@/components/community/achievement-badge';
import { DeletedAuthor } from '@/components/authored/deleted-author';
import {ProblemStatsBatch,useProblemFavourite,type ProblemFavourite} from '@/components/community/problem-stats';
import { ProblemCard, ProblemCardSkeletonList } from './problem-card';
import { parseRating } from '@/lib/rating-bands';
import { arenaCardImage } from '@/lib/arena/card-image';
import { arenaReturnScroll, isArenaProblemHref, rememberArenaReturn, takeArenaReturn } from '@/lib/arena-return';

// Card props for the favourite control. Empty without statistics, so the card renders as it did before.
export function likeProps(f:ProblemFavourite|null){
 if(!f)return {};
 const s=f.stat;
 return {likeCount:s?.favourites,demoFavourites:f.demoFavourites,liked:s?.favourite??false,onToggleLike:s?f.toggle:undefined,
  likeAccess:!f.signedIn?'signed-out' as const:!f.verified?'unverified' as const:'ready' as const,
  likeBusy:f.busy||f.loading,
  likeStatus:!s?(f.loading?'Loading statistics…':f.loadError?'Statistics unavailable.':"Statistics aren't available for this problem right now."):f.loading?'Refreshing statistics…':undefined,
  likeError:f.actionError||f.loadError||undefined};
}
// A community problem's rating is the author's difficulty, a whole number from 0 to 4000. The card gets it as the same `elo`
// an arena card gets, so the band, its tint and its tier name come from ratingBand in lib/rating-bands.ts. A free-text label is not a rating.
const cardRating=(p:CollectionEntry)=>p.kind==='arena'?p.elo:parseRating(p.estimatedDifficulty??'')??undefined;
export function UnifiedProblemCard({problem,attempted}:{problem:CollectionEntry;attempted?:boolean}) {
 const favourite=useProblemFavourite(problem.key),solves=favourite?.stat?.solves;
 return <ProblemCard id={problem.key} title={problem.title} source={problem.kind==='arena'?'Physcratic':'Community'}
  description={problem.summary} attempted={attempted} tags={problem.tags} elo={cardRating(problem)} href={problemHref(problem)} prefetch={problem.kind === 'authored' ? false : undefined} image={problem.kind==='arena'?arenaCardImage(problem.id):problem.image} {...likeProps(favourite)}
  attribution={problem.kind==='arena'?<>{solves!==undefined&&solves!==null&&<p className="text-sm">{`${solves.toLocaleString('en-US')} verified ${solves===1?'solve':'solves'}`}</p>}<p className="text-sm">Published by Physcratic</p></>:<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
   <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
    {problem.author?<>By&nbsp;<Link className="underline" href={`/u/${problem.author.handle}`}>{problem.author.displayName||'@'+problem.author.handle}</Link></>:problem.authorDeleted?<>By{' '}<DeletedAuthor /></>:'By Community author'}
   </p>
   {problem.author&&<AchievementShowcase ids={problem.author.selectedIds} medals={problem.author.medals}/>}
  </div>}
  completed={problem.completed}/>;
}
type CollectionProps = {
 query:string; topic:string; difficulty:string; source?:'all'|'authored'; onReset:()=>void;
 /** The page from the URL, counted from 1. Without it the list keeps its own page. */
 page?:number;
 /** Writes the page to the URL. `replace` is for a page past the end, which is corrected without a new history entry. */
 onPageChange?:(page:number,replace?:boolean)=>void;
};

export function UnifiedArenaCollection({ completionsEnabled = false, ...props }: CollectionProps & { completionsEnabled?: boolean }) {
 return completionsEnabled ? <SessionArenaCollection {...props} /> : <ArenaPages {...props} />;
}

function SessionArenaCollection(props: CollectionProps) {
 const { data, error, isPending, isRefetching, refetch } = authClient.useSession();
 const account = error ? undefined : data?.user?.id;
 return <ArenaPages key={account ?? "guest"} {...props} account={account} resolving={isPending || isRefetching}
   onAccountChanged={refetch} />;
}

// The API pages by cursor. The cursor that starts each page is kept for this tab's lifetime, per account and filters, so
// going back to page 3 asks for page 3 only. A page with no known cursor, after a reload or from a shared link, is
// reached by walking the pages before it.
const cursorChains=new Map<string,(string|undefined)[]>();
class RestartWalk extends Error {}

function ArenaPages({query,topic,difficulty,source='all',onReset,page:urlPage,onPageChange,account,resolving=false,onAccountChanged}: CollectionProps & {
 account?: string; resolving?: boolean; onAccountChanged?: () => void;
}) {
 const {progress}=useProblemHistory();
 const filters=JSON.stringify([query,topic,difficulty,source]);
 const [ownPage,setOwnPage]=useState(1),[previous,setPrevious]=useState(filters);
 if(previous!==filters){setPrevious(filters);setOwnPage(1);}
 const page=Math.max(1,Math.floor(urlPage??ownPage));
 const goTo=(next:number,replace=false)=>{if(onPageChange)onPageChange(next,replace);else setOwnPage(next);};
 const goToRef=useRef(goTo);goToRef.current=goTo;
 const [refresh,setRefresh]=useState(0),[result,setResult]=useState<{key:string;page?:UnifiedArenaPage;error?:boolean}>();
 const chainKey=JSON.stringify([account??null,filters]);
 const key=JSON.stringify([chainKey,page,refresh]),current=!resolving&&result?.key===key?result:undefined;
 const resultKey=useRef<string>(undefined);resultKey.current=result?.key;
 const heading=useRef<HTMLHeadingElement>(null),focus=useRef(false),accountRechecked=useRef(false),restarted=useRef<string>(undefined);
 const reload=()=>{cursorChains.delete(chainKey);setRefresh(n=>n+1);};
 const chainKeyRef=useRef(chainKey);chainKeyRef.current=chainKey;
 useEffect(()=>{
  if (!account) return;
  const reset = () => { cursorChains.delete(chainKeyRef.current); setRefresh(n=>n+1); };
  const changed = (event: Event) => { if ((event as CustomEvent<string>).detail === account) reset(); };
  const restored = (event: PageTransitionEvent) => { if (event.persisted) reset(); };
  window.addEventListener(completionChangedEvent,changed);
  window.addEventListener("pageshow",restored);
  return ()=>{
   window.removeEventListener(completionChangedEvent,changed);
   window.removeEventListener("pageshow",restored);
  };
 },[account]);
 useEffect(()=>{
  if (resolving || resultKey.current===key) return;
  const c=new AbortController(),walk=JSON.stringify([chainKey,page]);
  const load=async(after:string|undefined)=>{
   const params=new URLSearchParams({q:query.trim(),tag:topic==='all'?'':topic,difficulty,source});
   if(after)params.set('after',after);
   const response=await fetch('/api/arena/collection?'+params,{
    cache:'no-store',headers:account?{'X-Community-Account':account}:undefined,
    signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),
   });
   if (!response.ok) {
    const code = response.status === 409 ? (await response.json()).code : undefined;
    if (c.signal.aborted) throw new RestartWalk();
    // A personal cursor can go stale when completions change. Walk again from the first page, once.
    if (account && after && (code === "COMPLETION_ORDER_CHANGED" || response.status === 400) && restarted.current!==walk) {
     restarted.current=walk;
     throw new RestartWalk();
    }
    if (code === "ACCOUNT_CHANGED" && !accountRechecked.current) {
     accountRechecked.current = true;
     onAccountChanged?.();
    }
    throw Error("Collection request failed.");
   }
   const loaded=unifiedArenaPageSchema.parse(await response.json());
   if (loaded.personalization && !account) throw Error("Unexpected personalized collection.");
   return loaded;
  };
  const timer=setTimeout(async()=>{
   try {
    let chain=cursorChains.get(chainKey)??[undefined];
    let index=Math.min(page,chain.length)-1,loaded=await load(chain[index]);
    while(index<page-1&&loaded.nextCursor){
     chain=[...chain.slice(0,index+1),loaded.nextCursor];cursorChains.set(chainKey,chain);
     index++;loaded=await load(chain[index]);
    }
    if(loaded.nextCursor){chain=[...chain.slice(0,index+1),loaded.nextCursor];cursorChains.set(chainKey,chain);}
    if(c.signal.aborted)return;
    const reached=index+1;
    restarted.current=undefined;
    setResult({key:JSON.stringify([chainKey,reached,refresh]),page:loaded});
    // Fewer pages than the URL asks for: show the last page and correct the URL.
    if(reached!==page)goToRef.current(reached,true);
    if(focus.current){heading.current?.focus();focus.current=false;}
   } catch(error) {
    if(c.signal.aborted)return;
    if(error instanceof RestartWalk){cursorChains.delete(chainKey);setRefresh(n=>n+1);return;}
    setResult({key,error:true});
   }
  },250);
  return()=>{clearTimeout(timer);c.abort();};
 },[key,chainKey,page,refresh,query,topic,difficulty,source,account,resolving,onAccountChanged]);
 // Going back to the list, by browser back or the problem page's back link, returns to where the person was.
 const loadedPage=current?.page;
 useEffect(()=>{
  if(!loadedPage)return;
  const saved=takeArenaReturn(window.location.pathname+window.location.search);
  if(!saved)return;
  // Card pictures and statistics can still change the height of the cards above while the list settles. The opened card
  // is held at its old place for a moment, until the person scrolls, presses a key or touches the page. Not cancelled on
  // cleanup: the saved position is taken once, so a second effect run must not drop it.
  const until=performance.now()+2500,events=['wheel','touchstart','keydown','pointerdown'] as const;
  let held=true;
  const release=()=>{held=false;events.forEach(e=>window.removeEventListener(e,release));};
  events.forEach(e=>window.addEventListener(e,release,{passive:true}));
  const hold=()=>{
   if(!held)return;
   const card=saved.card?[...document.querySelectorAll<HTMLElement>('[data-problem-card]')].find(el=>el.dataset.problemCard===saved.card):undefined;
   const y=arenaReturnScroll(saved,card?.getBoundingClientRect().top,window.scrollY);
   if(Math.abs(window.scrollY-y)>1)window.scrollTo(0,y);
   if(card&&performance.now()<until)requestAnimationFrame(hold);else release();
  };
  requestAnimationFrame(hold);
 },[loadedPage]);
 const remember=(event:React.MouseEvent)=>{
  const link=(event.target as Element).closest?.('a[href]');
  if(!link||!isArenaProblemHref(link.getAttribute('href')))return;
  const card=link.closest<HTMLElement>('[data-problem-card]');
  rememberArenaReturn(window.location.pathname+window.location.search,window.scrollY,card?.dataset.problemCard,card?.getBoundingClientRect().top);
 };
 const cards=current?.page?.problems.map(problem=>{
  const attemptedIds=problem.kind==='arena'?progress?.attemptedArenaIds:progress?.attemptedAuthoredIds;
  return <UnifiedProblemCard key={problem.key} problem={problem} attempted={attemptedIds?.includes(problem.id)}/>;
 });
 return <section id="arena-results" aria-labelledby="unified-arena-title" className="min-w-0 space-y-5" onClickCapture={remember} onAuxClickCapture={remember}>
  <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="unified-arena-title" tabIndex={-1} ref={heading} className="text-lg font-medium">{source==='authored'?'Published authored problems':'Physcratic Arena'}</h2><Button variant="outline" onClick={reload}>Refresh collection</Button></div>
  {!current&&<ProblemCardSkeletonList label="Loading collection…" count={3}/>}
  {current?.error&&<div role="alert"><p>The collection could not be loaded.</p><Button variant="outline" onClick={()=>setRefresh(n=>n+1)}>Retry collection</Button></div>}
  {current?.page&&<>
   {account && current.page.personalization !== "active" && <p role="status">Completion status is unavailable. Browsing by rating.</p>}
   {current.page.authoredUnavailable&&<div role="alert" className="flex flex-wrap items-center gap-3"><p>Community problems could not be loaded, so this list is incomplete.</p><Button variant="outline" className="min-h-11" onClick={()=>setRefresh(n=>n+1)}>Try again</Button></div>}
   {current.page.attributionUnavailable&&<p role="status">Public author details are temporarily unavailable.</p>}
   {!current.page.problems.length?<div className="space-y-3 rounded-xl border p-5"><p>No matching problems found.</p><Button variant="outline" onClick={onReset}>Clear filters</Button></div>:<div className="grid min-w-0 gap-6 [overflow-wrap:anywhere]">{current.page.statsEnabled?<ProblemStatsBatch keys={current.page.problems.map(p=>p.key)}>{cards}</ProblemStatsBatch>:cards}</div>}
  </>}
  <nav aria-label="Arena collection pages" className="flex flex-wrap gap-3"><Button variant="outline" disabled={page===1} onClick={()=>{focus.current=true;goTo(page-1);}}>Previous page</Button><Button variant="outline" disabled={!current?.page?.nextCursor} onClick={()=>{focus.current=true;goTo(page+1);}}>Next page</Button></nav>
 </section>;
}
