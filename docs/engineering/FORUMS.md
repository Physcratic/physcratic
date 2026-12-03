# Forums Phase 1

The architect accepted the Phase 0 direction of dedicated forum routes in the existing shell, a separate future persistence model, and reuse of Physcratic identity, public attribution, content policy and staff authority. Phase 1 implements the fixture-backed preview only.

## Independent branch

`feature/forums` is the integration base for Forums work. It was created from verified `origin/main` at `599669918f162c46e899de8103ec5b28ea7d98ee`, including the six colour themes and Effects from #326 and the account deletion documentation and notice from #325. [Phase 1 PR #328](https://github.com/Physcratic/physcratic/pull/328) is a draft from `codex/forums-phase-1` into `feature/forums`.

Start and review forum changes against `feature/forums`. When newer main changes are needed, verify the upstream revision, reconcile the feature branch and rerun the affected checks on the exact PR head against that base. Preserve unrelated changes and keep forum implementation out of `main` until a separate owner-approved integration. Branch creation and retargeting do not authorize deployment, feature activation or Phase 2.

## Scope and ownership

- `app/forums/`, `components/forums/` and `lib/forums*.ts` are the forum slice. Feed state is encoded in the URL. Threads use stable fixture IDs. The composer is in-memory and has no submission action.
- `components/kokonutui/{layout,sidebar,top-nav}.tsx` are shared shell files. The server passes the sidebar an optional availability or active state and the top bar an optional breadcrumb label. The dashboard view union and query parser stay independent. Reconcile these three files if UI preview #260 or its superseded #258 lands.
- The forum flag is checked on every feed and thread request before fixture import. Ordinary shared-shell routes keep their existing caching behavior, so use matching gate inputs at build and serve time for navigation on prerendered pages. A Production build or request denies Forums even with `FORUMS_ENABLED=true`. Bare `next start` also denies it. A local fixture preview uses `VERCEL_ENV=preview` and `FORUMS_ENABLED=true` for build and start. These flags confer no hosted release authority. The existing problem-discussion lock stays in its original module.
- The feed bounds excerpts to 220 characters and shows at most 12 posts. Threads display at most four levels, four visible siblings per group and 16 total reply nodes. Deleted replies can retain visible children. Hidden and held roots give the same not-found result as missing threads. Hidden and held replies prune their subtrees. Attribution contains only a fixture display name and selected public medal fields, or a neutral label.
- The body uses plain text with explicit `$$…$$` delimiters. The shared renderer accepts a small math command vocabulary and uses KaTeX with trust disabled. Per body it caps text at 4,000 characters, attempts six expressions up to 240 characters each, limits aggregate math source to 900 characters and output to 40,000 characters, and caps KaTeX expansion and size. Unsupported or incomplete expressions render as text. The sample names and medals are synthetic.

## Verification

| ID | Evidence |
|---|---|
| F-01 | Unit loader spy and built Preview with flag absent. Direct URLs return 404 and dashboard navigation omits Forums. |
| F-02 | Unit deployment matrix and built app restarted with Production and the flag on. Both forum URLs return 404. |
| F-03 | Built dashboard guide to Forums flow. Dashboard parser and View stay intact. |
| F-04 | Built app at 375, 390, 768 and 1440 pixels in light and dark. Includes mobile sheet, active state, keyboard disclosure, direct routes, reload and a 3:1 minimum border contrast for composer fields. |
| F-05 | Unit fixture order and category checks. Browser changes sort to Top and filters to Physics through real URLs. |
| F-06 | Unit allowlisted projection, built 404 checks for held, hidden, deleted and missing roots, and public HTML checks for exclusion of restricted fixture markers. |
| F-07 | Unit checks for allowed and unsupported commands, malformed expressions and each budget. Built composer checks escaped text, readable math fallback and a long expression. |
| F-08 | Unit reply projection limits. Built browser checks four levels, deleted parent placeholder with surviving reply, and no horizontal page overflow. |
| F-09 | Built browser checks preview-only copy, no submit path, no mutation requests and cleared draft on reload. |
| F-10 | Built feed and thread carry noindex and the sitemap omits Forums. |

The focused suite is `lib/forums.test.ts`. `tests/forums.browser.mjs` starts the built app on loopback with synthetic settings and no DB. The Forums browser workflow retains screenshots of the feed, thread and composer at 375 and 1440 pixels in both themes. Its browser and accessibility checks use the existing Chromium and axe tooling.

Local review used Node 22 and pnpm 10.34.9 on main `23f5e0c22560923f875914049810b34c5a4a090e`. Frozen install, offline isolation, Next type generation, TypeScript, zero-warning lint, the production-mode build, Open Graph and built CSP inventory passed. The broad suites passed 1,217 server and 437 component assertions with no failures. The server suite reported 42 skips and one TODO, and the component suite reported one skip. The fixture browser review exercised all eight width and theme combinations and produced 12 inspected screenshots. The final math rendering limit also bounds the number of fallback blocks for repeated delimiters. Its focused regression passed and the Forums browser workflow checks it on the exact PR head.

The local build used synthetic auth configuration without a database. The shared account control can show its existing retry state in those captures. This does not affect forum fixture access.

## Phase 2 entry

Recheck main and concurrent shell, community and erasure work. Obtain review of this slice and agree on the persistent row, visibility and pagination contracts first. The proposed post, reply and vote relations still need reviewed ownership, same-thread ancestry, idempotency, edit versions, transactional scores, runtime privileges and quotas. Settle guest indexing, root tombstone behavior, self-votes and thread locking with the owner.

Before public persistence, qualify forum-specific target adapters for reports, appeals and staff actions, account restrictions, held and hidden visibility, and moderated evidence retention. Extend the erasure inventory, exact-key evidence and redaction, live-owner guards, scope fingerprints, custody and fenced restore verification for the forum graph. Reuse the accepted 0028 evidence for the existing graph. The Production forum gate remains a separate launch decision.
