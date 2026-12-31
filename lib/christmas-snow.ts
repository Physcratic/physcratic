/**
 * Where the Christmas snow may fall and the lights may twinkle. It is an allow list of calm pages, so nothing moves while a person solves a problem or edits in Studio.
 * Home was /dashboard with no view, which now redirects. Any other dashboard view (problems, the guided reader, rankings) and every problem page stay still.
 */
const calmPaths = ["/", "/dashboard", "/changelog"];
const calmTrees = ["/learn", "/guides"];

export function snowAllowed(pathname: string | null | undefined, view: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/dashboard") return !view;
  if (calmPaths.includes(path)) return true;
  return calmTrees.some((tree) => path === tree || path.startsWith(`${tree}/`));
}
