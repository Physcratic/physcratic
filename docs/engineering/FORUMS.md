# Forums Phase 1

The architect accepted the Phase 0 direction of dedicated forum routes in the existing shell, a separate future persistence model, and reuse of Physcratic identity, public attribution, content policy and staff authority. Phase 1 implements the fixture-backed preview only.

## Independent branch

`feature/forums` is the integration base for Forums work. It was created from verified `origin/main` at `599669918f162c46e899de8103ec5b28ea7d98ee`, including the six colour themes and Effects from #326 and the account deletion documentation and notice from #325. [Phase 1 PR #328](https://github.com/Physcratic/physcratic/pull/328) was squash-merged from `codex/forums-phase-1` into `feature/forums` on 4 December 2026 (Singapore time).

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

## Accepted Phase 1 handoff

The architect accepted PR #328 at `8fe4a52ddb75869f877dbe9f58e83a777642ee0c`. The owner authorized integration into `feature/forums` only. The squash commit `295d150e3409b40ac07e3d9e545c8de335f3dc56` has sole parent `599669918f162c46e899de8103ec5b28ea7d98ee` and the same Git tree as the accepted head, `6bb898ebbd48cb22f230ebfad836e222ea1e3b85`. On 4 December 2026, `main` at `ebac0283a8a56a5ff0f883d8ca1b1367e1b907ef` contained no Forums implementation.

All ten pull request workflows succeeded on the accepted head.

| Workflow | Run |
|---|---|
| CI | [47112329724](https://github.com/Physcratic/physcratic/actions/runs/47112329724) |
| Forums browser | [47112329663](https://github.com/Physcratic/physcratic/actions/runs/47112329663) |
| Public problem library browser | [47112329655](https://github.com/Physcratic/physcratic/actions/runs/47112329655) |
| Local CSP harness | [47112329528](https://github.com/Physcratic/physcratic/actions/runs/47112329528) |
| Community statistics browser | [47112329509](https://github.com/Physcratic/physcratic/actions/runs/47112329509) |
| Continuation and history | [47112329698](https://github.com/Physcratic/physcratic/actions/runs/47112329698) |
| Progress feedback clarity | [47112329452](https://github.com/Physcratic/physcratic/actions/runs/47112329452) |
| Favourite retrieval | [47112329679](https://github.com/Physcratic/physcratic/actions/runs/47112329679) |
| Favourite runtime LOGIN | [47112329577](https://github.com/Physcratic/physcratic/actions/runs/47112329577) |
| Written solution recovery | [47112329546](https://github.com/Physcratic/physcratic/actions/runs/47112329546) |

The retarget verification passed 102 focused checks and 24 theme combinations across six themes, light and dark, at 375 and 1440 pixels. The lowest measured composer control border contrast was 3.63:1. The browser workflow also covered four widths in both schemes. [Browser screenshots](https://github.com/Physcratic/physcratic/actions/runs/47112329663/artifacts/15723630403)

`vercel.json` disabled Git deployments on both verified trees. Read-only Vercel checks found zero deployments for the branch or merge SHA, and zero new deployments after the merge in the linked Production and Integration projects. Phase 1 qualification covers the fixture preview.

## Overnight execution ledger

- Objective. Complete upstream reconciliation in #342, then develop the Phase 2 foundation on a fresh branch from the verified integration result.
- Baseline. Reconciliation started from `feature/forums` at `503b2823f518f13d21764434db781a33c79b4776`. It includes `main` at `b0582b55991d08d09f7c27f5c97e02845fcf06ca`, including the #341 workflow split. The latest recorded hosted erasure baseline is 0028. Canonical source includes 0029.
- Invariants. Fixture-only hosted behavior, default-off and Production denial. Keep upstream ancestry, migration bytes, erasure packages and existing release fences intact. A persistent test implementation must be unavailable to hosted requests regardless of flags.
- Evidence. The earlier reconciliation build, focused and Forums browser checks passed. The #341 refresh changes only the Authored student browser workflow and engineering documentation. Fresh exact-head CI, including both split jobs, is the integration gate.
- Next action. Verify #342 on the refreshed head and merge only if all applicable checks pass. Fetch and verify the integrated tip before creating the Phase 2 branch.

## Phase 2 entry

Phase 1 acceptance closes fixture review. Phase 2 still needs authorization and agreement on the persistent row, visibility and pagination contracts. The proposed post, reply and vote relations need reviewed ownership, same-thread ancestry, idempotency, edit versions, transactional scores, runtime privileges and quotas. Settle guest indexing, root tombstone behavior, self-votes and thread locking with the owner.

1. The upstream reconciliation branch combines `feature/forums` at `503b2823f518f13d21764434db781a33c79b4776` with `main` at `ebac0283a8a56a5ff0f883d8ca1b1367e1b907ef` in a two-parent merge. The only conflict was in `BETA_READINESS.md`. Both dated entries were retained. The automatic handoff and roadmap merges preserve the Forums acceptance and the upstream release guidance. The shared worked-solution frame from #335 belongs to problem readers, which keep their own loaders and access rules. Integrate the reconciliation into `feature/forums` with an ordinary merge commit after separate owner approval.
2. Carry forward the accepted 0028 evidence for the existing graph. Main now contains the forward 0029 migration from #329, which preserves the ordinary recent-session and current-password path and adds a verified exceptional case requiring two current independent admin approvals for the same armed intent and trusted-owner execution. The reconciled source includes 0029 and the exact upstream authorization and recovery packages. The latest recorded hosted baseline remains 0028. Policy installation, 0029 installation, quarantine and protected acceptance stay with the erasure workstream. Qualify only the forum changes to inventory, exact-key evidence and redaction, live-owner write guards, scope fingerprints, independent custody and fenced restore through both paths. Preserve receipt reconciliation, stale and revoked permit rejection and role separation. Preserve the installer checks on the 0028 routine definitions. Apply any dependent changes after 0029, with a separately reviewed forward migration.
3. Keep the [exact-revision retention rule](PRODUCT_DECISIONS.md) from #332. The shared `[deleted]` byline applies to eligible retained publications and carries no handle, profile link, user identifier or medals. Specify forum erasure, retention and tombstone rules before persisting posts or replies. Keep deleted identity, private attribution and unavailable attribution distinct. A fixture placeholder grants no retention authority.
4. Review read-only forum equations against the spoken reading order introduced for Studio equation chips in #333. Retain bounded KaTeX, MathML, escaped fallback and keyboard access to long equations. If the spoken formatter is useful in Forums, test a single spoken representation with magnitudes, directions, grouped fractions and malformed input. Keep editor-specific instructions in Studio.
5. Reserve a migration number only after fetching and checking open PRs again. `0029` is the latest sequential migration at `ebac0283`. `0030` is the first candidate and remains unreserved. Keep merged SQL and installer manifests immutable. Qualify any new migration on disposable PostgreSQL under the supported upgrade sequence and runtime roles.
6. Verify affected Forums, theme, browser and library checks and exact-head CI on the reconciliation PR. Before public persistence, qualify forum-specific report, appeal and staff adapters, account restrictions, held and hidden visibility, moderated evidence retention and the forum erasure and recovery graph. Keep the fixture default-off and Production-denied gates through reconciliation. Production activation requires its own decision.
