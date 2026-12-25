/**
 * When the What's new pop up may open by itself. It shows each release once per browser, only to someone who has been here before, and
 * only on the Lobby, Learn and the problem lists. Every storage call is in try/catch, because storage can be missing, full or blocked.
 */
export const seenReleaseKey = "physcratic.changelog.seen";
export const firstVisitKey = "physcratic.first-visit";
export const visitedKey = "physcratic.visited";

type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem">;

/** The last release this browser showed, null when it showed none, or undefined when storage cannot be read. */
export function readSeenRelease(storage: () => Reader): string | null | undefined {
  try {
    return storage().getItem(seenReleaseKey);
  } catch {
    return undefined;
  }
}

/** Says whether it was kept. If it was not, the pop up stays closed, or it would come back on every page. */
export function writeSeenRelease(id: string, storage: () => Writer): boolean {
  try {
    storage().setItem(seenReleaseKey, id);
    return true;
  } catch {
    return false;
  }
}

/** Every key the site keeps starts with "physcratic", apart from "theme", which next-themes writes when someone picks Light or Dark. */
export function hasPhyscraticKey(storage: () => Pick<Storage, "key" | "length">): boolean {
  try {
    const store = storage();
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key === "theme" || key?.startsWith("physcratic")) return true;
    }
  } catch {
    /* Nothing can be read, so nothing says this person was here before. */
  }
  return false;
}

/**
 * True while this tab is on someone's first visit. A first visit leaves a key behind, so the next one is a return even for someone who
 * never changed a setting. The tab keeps its own note, because that key, or the Welcome tour's, is already there on the second page.
 */
export function onFirstVisit(local: () => Pick<Storage, "key" | "length"> & Writer, session: () => Reader & Writer): boolean {
  try {
    const tab = session();
    if (tab.getItem(firstVisitKey)) return true;
    if (hasPhyscraticKey(local)) return false;
    // Save the tab marker first. Otherwise our own visited key makes page two look like a return.
    tab.setItem(firstVisitKey, "1");
    local().setItem(visitedKey, "1");
  } catch {
    /* If we cannot tell which visit this is, keep the announcement quiet for guests. */
  }
  return true;
}

export function shouldAnnounce(visit: { latest: string; seen: string | null | undefined; firstVisit: boolean; signedIn: boolean }): boolean {
  if (visit.seen === undefined || visit.seen === visit.latest) return false;
  return visit.signedIn || !visit.firstVisit;
}

/** The pages where it may open. A list, so a new page stays quiet until someone adds it here. */
export function announcesOn(pathname: string, params: Pick<URLSearchParams, "get">): boolean {
  // A guided problem opens inside the problem list, with its id in the address.
  if (params.get("exercise")) return false;
  if (pathname === "/dashboard") return !["contests", "rankings", "guide"].includes(params.get("view") ?? "");
  return ["/", "/learn", "/problems", "/problems/archive"].includes(pathname) || /^\/problems\/topics\/[^/]+$/.test(pathname);
}
