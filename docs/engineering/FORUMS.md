# Forums engineering handoff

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

- Objective. Complete reconciliation, then qualify the smallest persistent Forums slice in disposable PostgreSQL.
- Verified baseline. [PR #342](https://github.com/Physcratic/physcratic/pull/342) merged into `feature/forums` as `ce10c85b5fe5ac49ce9e0f97dafef64aef627fc1` with both parents. All 11 workflows passed at `c84c215d24d45ea0766e2079e987fab35112725b`, including [both split Authored student jobs](https://github.com/Physcratic/physcratic/actions/runs/47189493231). Main at `b0582b55991d08d09f7c27f5c97e02845fcf06ca` contains no Forums implementation. No linked Vercel project recorded a deployment after the merge. All canonical erasure manifests verified. Hosted erasure evidence remains at 0028. Source includes 0029.
- Decisions. Actor-scoped request keys per creation operation, separate post and reply votes, four reply levels, upvotes only, current-session mutations and neutral tombstones. The Phase 2 draft uses unnumbered fixture SQL. It reserves no migration ID.
- Invariants. The hosted app uses the Phase 1 fixtures. Guest and disabled requests keep the existing gate, and Production denies Forums. App Router has no persistent read or mutation route. The browser harness binds only to loopback, enables writes through an explicit dependency and uses a newly created disposable database. Runtime role privileges cover vetted projections and routines.
- Status. The draft implements the fixture schema, an injected HTTP handler, and guest and verified browser flows. The local PostgreSQL 18.6 suite ran with a non-superuser fixture owner, a separate restricted runtime LOGIN and Better Auth cookies. Browser journeys ran at 375px dark and 1440px light. The exact-head workflow records the separate built fixture checks and browser screenshots. Public activation requires separate approval.
- Outstanding risk. Canonical erasure deliberately fails closed if this schema is present and owns rows. Production account erasure, moderation and restore qualification require the new relation-specific graph described below.
- Next action. Review the separate Phase 3A draft before starting Phase 3B. Retention and any installable migration remain separate decisions.

## Phase 3A ledger

- Accepted Phase 2. The architect accepted `3fee0f2eb8bae38d96830b64853ae6e65d0e05b0` after all ten workflows passed. The owner approved squash integration into `feature/forums`. The resulting commit `966452edc256301c23d1d97e631b1ab7d7243a17` has the identical tree `e46524e3b2c017ede208d98c61c208434df5c949`. Both linked Vercel project histories showed zero deployments after the merge. [Phase 2 PR](https://github.com/Physcratic/physcratic/pull/345)
- Working baseline. The Phase 3A branch is based on that integrated commit. `main` at `883e70614e5edae7a00fadd1a0179805a378832c` contains no Forums code. The concurrent launch copy, shared layout and legal-footer changes have no dependency on the disposable moderation workspace. The draft retains the integrated branch baseline. PR #344 owns the 0030 proposal. The forum SQL remains unnumbered.
- Isolation. PostgreSQL and Better Auth use disposable synthetic data. Only the loopback browser harness binds the handler and moderation workspace. Hosted routes still use Phase 1 fixtures with the original gates, including Production denial.

### Authority and lifecycle in the Phase 3A draft

| Operation | Authority and version checks |
|---|---|
| Post, reply and edit | A verified, unrestricted owner and exact parsed text. The existing community evaluator checks title and body separately. A content digest binds the outcome to the exact committed revision. Blocked text is rejected. Held and hidden states persist through edits, and a matching review is required for visibility. |
| Report | A verified, unrestricted account reports another account's visible post or same-thread reply at its observed revision. An identical request replays the existing case. One active report per reporter, target and revision. Locked threads still accept reports. |
| Hide, hold, resolve reports and lock | Current moderators or admins, with no self-adjudication on their own content or reports. Exact content, review and relevant case or lock versions. |
| Restore, decide appeals and unlock | Current admins. Independent restoration and appeal resolution exclude the original reviewer and the affected account. Restoration checks current account restrictions, exact evidence and ancestors. A direct restoration cannot bypass an active appeal for that decision. Deleted content stays deleted. |
| Appeal and evidence | The affected owner can appeal the exact held or hidden revision and review. There is one appeal per decision. Staff-only queue reads recheck current authority. Cases and evidence remain private, with no reporter or reviewer IDs in public responses. |

The fixture SQL locks accounts before quota and thread rows. Cross-account staff transactions acquire actor and target author in stable ID order before role, quota, root, reply and case. The role row is locked for the transaction, so revocation and the decision serialize. Future erasure work must reconcile this order with ordinary and exceptional account erasure, including cases touching several users and threads. Owner deletion and case safety actions remain available when ordinary writes are off. Browser reply expansion mounts one child path per level and keeps at most three sibling pages per level. Wide dead subtrees can still cost work despite bounded pages and depth.

### Focused verification

The restricted LOGIN and synthetic Better Auth suite covers exact policy and missing-proof rejection, blocked posts and replies, hidden branches, stale decisions, reporter and reviewer independence, role revocation, lock races, owner deletion, rollback and rollover at quota boundaries, and private evidence and medal projections. The loopback browser runs staff moderation and the accepted phone and desktop journeys. The built-app workflow covers missing hosted moderation routes and Production denial.

On the 1,451-reply fixture, `EXPLAIN (ANALYZE, BUFFERS)` used the visible `reply_siblings` index for direct children with four shared hits. The actual descendant predicate recorded 33 shared hits at the root and three to five on the sampled branches. After scrubbing every remaining visible contribution, the negative root walk used 144 hits. These runs recorded zero physical reads in that warmed fixture. These observations apply to the tested data and query, and do not bound live work for a wide subtree of empty tombstones.

### Rate, identity and retention decisions

The proposed disposable account budgets per minute are 20 posts, 36 replies, 40 edits, 80 votes, five reports, three appeals and 40 staff actions. Each corresponding trusted IP bucket has four times the account budget. The existing trusted-IP helper ignores caller-supplied forwarding chains. The unknown IP bucket is shared in the loopback harness. Windows and counters update in the mutation transaction. Successful idempotent create retries return before charging. Rejected mutations roll back their charge, so a separate request-abuse control remains a release requirement. These numbers are synthetic defaults. Confirm fair shared-network limits and expiry of account and pseudonymized IP buckets before using real traffic.

Public attribution projects only an eligible handle, display name and up to two selected approved medals in selection order. The fixture uses the shared approved medal source and public profile predicate. Private and unavailable states have a neutral byline, and deleted attribution exposes no identity or medals. This grants no right to retain deleted-account content.

The fixture takes one bounded evidence snapshot per revision when a report, appeal or staff review needs it, rather than copying every edit. Case reasons, resolutions and staff events are private. The fixture database is destroyed after testing. Before real-user operation, the owner must approve the minimum necessary evidence, access logging and review, exact expiry and disposal, justified hold exceptions, and stale case disposition. No new production retention period is assumed.

### Phase 3B relation graph

| Relation | Dependencies and required disposition |
|---|---|
| `post`, `reply` | Owner profile and account eligibility, reporter and reviewer target links, policy metadata, actor request keys and digests, revision and review versions, tombstone and root locks. Scrub subject text and identifiers while preserving others' lawful descendants and same-thread topology. |
| `post_vote`, `reply_vote` | Voter plus exact target. Erase subject votes and adjust derived scores transactionally. Preserve surviving members' votes as allowed. |
| `quota` | Account or pseudonymized IP key, action and window. Erase account buckets and define short expiry and private handling for IP buckets. |
| `moderation_case` | Reporter or appellant, original reviewer, resolver, exact target and versions, dedupe key and digest, reasons and resolutions. Disposition requires exact-row adjudication for mixed-subject content and dependencies. |
| `moderation_evidence` | Exact target revision, private title and body, and related case references. Inventory and redact or retain only under a specific approved disposition and hold. |
| `moderation_event` | Staff actor, case and target links, content and decision versions, reason and lock changes. Reconcile audit continuity with approved erasure and retention. |
| Shared read and authority dependencies | Better Auth accounts and sessions, community staff roles, restrictions, profile eligibility, badge selections and approved medal views. Forum stores no copy of claim or profile identity fields. Revalidate against the shared erasure and restore receipts. |

For both ordinary and exceptional erasure, qualify the graph under exact inventory, scope fingerprints, evidence controls, live-owner guards, receipt reconciliation, independent custody and fenced restore. Canonical 0028 and 0029 and their manifests remain untouched. Phase 3B has no implementation in this batch.

## Phase 2 fixture contracts

Postgres uses a post table, a reply table and two vote tables with direct foreign keys. Each reply points to a same-thread parent exactly one depth lower. Ownership, creation request key, original payload digest and ancestry are immutable. The verified account row is locked before the root, then the reply and vote writes. The account lock is shared with upstream restriction changes and erasure. Each mutation needs a current read-committed snapshot. Actor, restriction, thread state, target visibility and owner version are checked in the transaction. Matching create retries recover the original UUID without restoring its text. A changed payload under the same actor's request key gets a conflict. Each desired vote state and score update commit together.

The fixture HTTP handler serves `GET /api/forums`, `GET /api/forums/:postId` and `GET /api/forums/:postId/replies`. Replies page by parent, up to four levels. Post and reply creation use `POST` on their collections. Owner `PATCH` and `DELETE` require an exact version. Target `PUT /vote` sets a boolean desired state. Session-only `GET /viewer` returns edit, delete and vote capabilities and any owner version. It is separate from the guest projection. All responses carry private, no-store cache headers. Inputs have bounded JSON bytes, text, query sizes and page sizes. An authenticated cursor is scoped to category and sort, or thread and parent. New and reply ordering use immutable time and ID keys. Top is a live score order and may miss or repeat rows if votes move them across an existing cursor. Refresh returns the current order.

A visible deleted root remains addressable when necessary to preserve another participant's replies. Deleted items suppress authored text, score, byline and public timestamps. Moderation visibility is separate from deletion, so deleting a hidden or held item cannot make it public. Public profile links use the existing publication and display-name predicates, validated with eligible and deactivated synthetic profiles. Private metadata, request digests and account IDs stay out of the HTTP projection.

### Requirement-to-test traceability

| Requirement | Evidence |
|---|---|
| Same actor retries, lost acknowledgements and version races | Concurrent post and reply creation on a restricted LOGIN, changed-payload conflicts, retries after edit, stale edit and delete rejection. |
| Same-thread ancestry, immutable owner, depth, vote state and totals | PostgreSQL foreign keys and trigger assertions, rooted depth checks, repeated concurrent desired votes and exact stored tally comparisons. |
| Authorization, restrictions, locking, visibility and old schemas | Real Better Auth cookies, guest and unverified rejection, origin and actor validation, held ancestors and hidden roots, concurrent restriction and thread-lock checks, raw runtime ACL refusals, fixture-only built routes and API 404. |
| Keyset and public projections | New and Top cursor checks, score movement, bounded pages, tampered and out-of-scope cursor rejection, eligible and deactivated profiles, no private fields and no cache sharing. |
| Tombstones and lifecycle boundary | Default text and byline scrubbing on owner deletion, preserved descendants, and foreign-key rejection of an unqualified account delete. |
| Persistent browser and accepted preview | Loopback guest and two verified accounts exercise posting, voting, editing, nested replies, deletion, profile navigation, MathML and axe at phone and desktop. The existing built Forums suite exercises visibility, responsive layouts and Production denial with no database binding. |

### Phase 2 closing review

- **Edit and account binding.** The private viewer projection returns owner-editable content with its version from one database snapshot. Opening an editor copies that pair. A viewer refresh can suspend an action but cannot replace its captured version. Delete confirmation also captures the version. The loopback page receives an opaque account-match value and sends it with viewer and write requests. The server derives the actor from the current Better Auth session and checks the match before parsing or writing. A tab opened under account A cannot submit its draft with account B's session. A request already authenticated as A may finish as A. Reload after an account change to start a fresh draft.
- **Failure and retry.** Malformed and noncanonical route shapes are rejected before dispatch. The loopback adapter rejects aliases that URL normalization would otherwise accept. It streams request bodies to the existing byte limit and five-second read deadline. The fixture LOGIN and API retain five-second SQL and six-second client query deadlines. The browser gives mutations 15 seconds. The deadlines serve different purposes, and a client timeout or dropped response can occur after a commit. Posts and replies retain their text and original request ID in the open draft and lock the fields after an unconfirmed create. Retry that exact draft explicitly. Edits and deletes use the original version, and votes set a desired state. Refresh to check an uncertain edit, delete or vote. Reloading an unresolved creation loses the in-memory retry key, so verify whether it was published before starting a new draft.
- **Reply loading and database work.** Initial rendering requests a root sibling page. Expanding a reply requests its child page. Other branches remain closed, and additional siblings load on request. The partial `reply_siblings(post_id,parent_id,created_at,id)` index covers visible sibling lookups and recursive child joins. The ancestor check uses same-thread IDs and at most four levels. The contribution walk can stop at a surviving visible reply, but a wide run of visible tombstones with no surviving text still needs a search of that subtree. Hidden and held subtrees stop at their boundary, and a returned tombstone reuses the result that qualified it for display. The page limit bounds the response rather than the rows examined. A 1,451-reply PostgreSQL fixture exercised empty and preserved deleted branches, hidden branches and successive pages. An analyzed child lookup used `reply_siblings`. That lookup is evidence for the index, rather than a bound on end-to-end work. Recheck recursive plans and buffer use at the expected live thread width before hosted persistence.
- **Attribution.** The fixture continues to publish only an eligible handle and display name. Tombstones suppress attribution. Private or deactivated profiles and unavailable bylines have a neutral public fallback without a handle. Phase 3 needs distinct internal states for private, deleted and unavailable so outages or missing profile data cannot produce a deletion label. Keep private and unavailable neutral in public. For eligible profiles, reuse `publicProfileEligible`, `approvedMedalSource`, the existing selected public medal projection in `community/achievements-api.ts` or its batched Arena equivalent, and `publicMedalSchema`. Preserve selection order and the existing two-medal bound. Revoked, unselected or unapproved medals and private claim fields must never enter a public projection. Forum content retention and any deleted-author label need separate approval.
- **Focused evidence.** PostgreSQL and Chromium coverage includes a stale edit held open during a second tab's save and capability refresh, a cookie switch that rejects an earlier draft, a lost create response recovered with the same request and resulting thread ID, a real SQL statement timeout with a safe retry, malformed paths and request-count assertions for reply expansion. The existing built fixture and Production-denial checks still run in the Forums workflow.

### Accepted Phase 3A moderation design

| Area | Contract |
|---|---|
| Report targets | Use a typed post target with its post ID, or a typed reply target with both post and reply IDs. Resolve against the same-thread relationship and record the exact observed content version. Reuse community intake where its scope, target validation and deduplication can enforce this type. |
| Authority and transitions | Authorize current, unrestricted staff server-side inside the transaction using existing role rules. Record actor, reason, target and expected versions. Keep `visible`, `held` and `hidden` distinct from author deletion. Holds and hides remain effective across edits and can be lifted only by an authorized decision. |
| Revisions and appeals | Bind every decision and evidence snapshot to the content revision and moderation version. Reject stale writes. Only an eligible affected account can appeal the exact decision. Restoration needs independent current staff, never the original deciding actor or the subject, and must revalidate the revision, decision and any other active holds. Deletion cannot be reversed through an appeal. |
| Thread locks and limits | Keep a versioned root lock, staff actor, reason and audit event. Serialize relevant writes on the root. In a locked thread reject ordinary replies, edits and votes, and preserve permitted owner deletion and staff actions. Use the existing database-backed account and trusted-IP limit patterns with bounded keys, retention and independent budgets for posts, replies, votes, reports and appeals. |
| Evidence | Store bounded, private, revision-bound evidence and audit references with explicit access, reason and retention rules. Reuse approved erasure and retention policy for mixed-subject records and justified holds. Decide the minimum captured fields, review and expiry rules, and exact-row disposal before enabling production capture. |
| Every read surface | Apply one visibility contract to feed, thread, sibling and ancestor traversal, viewer controls, counts, profile and medal projections, HTML, RSC and JSON. Hidden or held roots are unavailable, and hidden or held replies prune descendants. Verify cursors, caches and direct links cannot recover restricted content. |

### Phase 3B erasure graph for review

Include post and reply rows, parent/root dependencies, both vote tables and their score updates, actor-scoped request IDs and digests, and any forum-specific quota or IP buckets. Include typed reports, current decisions and holds, revision evidence, appeals, restoration and lock records, and moderation audit entries with both actor and target links. Resolve profile and medal attribution from the existing public projections, without keeping copied account identity on forum records. Mixed-author descendants survive where permitted after the subject's text, attribution and votes are scrubbed.

Before any installable migration or hosted binding, add exact keys and the full graph to ordinary and exceptional erasure inventory, evidence control and scope fingerprints. Qualify row guards, receipt reconciliation, independent custody and fenced restore with stale permits, uncertain outcomes, mixed authorship and holds. Carry forward accepted 0028 and 0029 evidence and preserve their canonical bytes. Keep 3A moderation and 3B erasure separate until these contracts are reviewed. PR #344 proposes migration 0030, and Forums has no migration reservation.

## Historical Phase 2 entry

These entry notes predate accepted Phase 2 and are historical. Use the current ledger and Phase 3A implementation notes for next actions. The proposed post, reply and vote relations need reviewed ownership, same-thread ancestry, idempotency, edit versions, transactional scores, runtime privileges and quotas. Settle guest indexing, root tombstone behavior, self-votes and thread locking with the owner.

1. The upstream reconciliation branch combines `feature/forums` at `503b2823f518f13d21764434db781a33c79b4776` with `main` at `ebac0283a8a56a5ff0f883d8ca1b1367e1b907ef` in a two-parent merge. The only conflict was in `BETA_READINESS.md`. Both dated entries were retained. The automatic handoff and roadmap merges preserve the Forums acceptance and the upstream release guidance. The shared worked-solution frame from #335 belongs to problem readers, which keep their own loaders and access rules. Integrate the reconciliation into `feature/forums` with an ordinary merge commit after separate owner approval.
2. Carry forward the accepted 0028 evidence for the existing graph. Main now contains the forward 0029 migration from #329, which preserves the ordinary recent-session and current-password path and adds a verified exceptional case requiring two current independent admin approvals for the same armed intent and trusted-owner execution. The reconciled source includes 0029 and the exact upstream authorization and recovery packages. The latest recorded hosted baseline remains 0028. Policy installation, 0029 installation, quarantine and protected acceptance stay with the erasure workstream. Qualify only the forum changes to inventory, exact-key evidence and redaction, live-owner write guards, scope fingerprints, independent custody and fenced restore through both paths. Preserve receipt reconciliation, stale and revoked permit rejection and role separation. Preserve the installer checks on the 0028 routine definitions. Apply any dependent changes after 0029, with a separately reviewed forward migration.
3. Keep the [exact-revision retention rule](PRODUCT_DECISIONS.md) from #332. The shared `[deleted]` byline applies to eligible retained publications and carries no handle, profile link, user identifier or medals. Specify forum erasure, retention and tombstone rules before persisting posts or replies. Keep deleted identity, private attribution and unavailable attribution distinct. A fixture placeholder grants no retention authority.
4. Review read-only forum equations against the spoken reading order introduced for Studio equation chips in #333. Retain bounded KaTeX, MathML, escaped fallback and keyboard access to long equations. If the spoken formatter is useful in Forums, test a single spoken representation with magnitudes, directions, grouped fractions and malformed input. Keep editor-specific instructions in Studio.
5. Keep merged SQL and installer manifests immutable. `0029` is the latest sequential migration on the verified main. The separate account-deletion [PR #344](https://github.com/Physcratic/physcratic/pull/344) proposes `0030`. Forums has no reservation. Recheck main and concurrent PRs before assigning a number, and qualify any new migration on disposable PostgreSQL under the supported upgrade sequence and runtime roles.
6. Verify affected Forums, theme, browser and library checks and exact-head CI on the reconciliation PR. Before public persistence, qualify forum-specific report, appeal and staff adapters, account restrictions, held and hidden visibility, moderated evidence retention and the forum erasure and recovery graph. Keep the fixture default-off and Production-denied gates through reconciliation. Production activation requires its own decision.
