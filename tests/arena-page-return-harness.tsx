// The Arena list wired to the URL the same way the library wires it, with the real URL helpers, plus a stand-in problem
// page whose back link uses the same helpers as ProblemBackLink. Served by tests/arena-page-return.browser.mjs.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { UnifiedArenaCollection } from '../components/physics/unified-arena-collection';
import { libraryFilterHref, parseLibraryFilters } from '../lib/problem-library-route';
import { arenaReturnHref, markArenaReturn } from '../lib/arena-return';
import { problemBackHref, problemBackLabel } from '../lib/problem-back';

function useLocationSearch() {
  const [search, setSearch] = useState(window.location.search);
  useEffect(() => {
    const sync = () => setSearch(window.location.search);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const update = (changes: Parameters<typeof libraryFilterHref>[1], replace = false) => {
    const href = libraryFilterHref(window.location.href, changes);
    if (href === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', href);
    setSearch(window.location.search);
  };
  return [new URLSearchParams(search), update] as const;
}

function Library() {
  const [params, update] = useLocationSearch();
  const { search, topic, difficulty, page } = parseLibraryFilters(params);
  return <main className="min-h-screen bg-background p-5 text-foreground">
    <h1>Problem library</h1>
    <label>Search<input value={search} onChange={e => update({ q: e.target.value }, true)} /></label>
    <UnifiedArenaCollection query={search} topic={topic} difficulty={difficulty} page={page}
      onPageChange={(value, replace) => update({ page: String(value) }, replace)}
      onReset={() => update({ q: '', tag: 'all', difficulty: 'all' })} />
  </main>;
}

function Problem() {
  const [returnHref, setReturnHref] = useState<string>();
  useEffect(() => setReturnHref(arenaReturnHref()), []);
  const href = problemBackHref({ signedIn: false, returnHref });
  return <main className="min-h-screen bg-background p-5 text-foreground">
    <a href={href} onClick={returnHref && href === returnHref ? markArenaReturn : undefined}>{problemBackLabel}</a>
    <h1>{window.location.pathname.split('/').pop()}</h1>
  </main>;
}

createRoot(document.getElementById('root')!).render(window.location.pathname === '/problems' ? <Library /> : <Problem />);
