# Organic discovery Phase 1

## Review decision

Recommend **Phase 2A only after independent architect review and explicit GO**. Keep each authored problem at `/dashboard/authored/<uuid>`. Use a server-only, current-publication projection for discovery and keep the static archive, Arena, and editorial registry independent of Neon. Repository evidence supports an implementation with existing read privileges **if** an effective-read rehearsal confirms access to the moderation predicate. Production role and schema attestation remain open.

Phase 1 is a documentation candidate. It carries no implementation, release, flag, permission, or content publication authorization. Arrow owns Production operations. The [runbook](ORGANIC_DISCOVERY_RUNBOOK.md) defines release checks, failure behavior, and rollback.

## Reconciled baseline and serving deployment

Evidence collected 11 December 2026 UTC.

| Evidence | Revision or result |
| --- | --- |
| Architect's inspected main | Commit `6756e291288c2ab247c0b4938375322c1d086fc0`, tree `5b3c52d75b4fa8ccc341bd551a3c434e7580e618`. |
| Fetched `origin/main` and candidate parent | Commit `d98c326df83f23074e9b14e2f81b173975214a48`, tree `3a17bbc702d1150a10b0d29813a6c2d30a4d8ce2`. The one intervening commit, [#490](https://github.com/Physcratic/physcratic/pull/490), changes the native archive browser sweep, its selection test, and readiness notes. No requested runtime surface changed. |
| Production alias | Vercel alias lookup for `physcratic.com` mapped to READY Production deployment `dpl_G21DTVzzCoFBjyCA1ktWXLs8nFv9` in `financial-dashboard`. Provider Git source is main at `d475280662839ef5454fcad31020a9e4d0e07b9e`, ready at 14:19:14 UTC. [Deployment](https://vercel.com/neuterions-projects/financial-dashboard/G21DTVzzCoFBjyCA1ktWXLs8nFv9). |
| Production to main | Main adds [#491](https://github.com/Physcratic/physcratic/pull/491), answer keys for 16 APhO/EuPhO problems, and #490. These affect native grading and CI, with no change to registry membership. |
| Authoring Preview | The alias in `lib/authoring-staging.ts` mapped to READY deployment `dpl_DcSxjfpoc4znqASK9zqmJ4jh2b7J`, source `codex/physcratic-authoring-completion` at `1a7b998a0b376ee7d00bbcea7ec4dbd160921e3a`, provider target null. Anonymous retrieval followed the gate to Vercel login. The original gate's status and behind-gate application responses were unavailable. [Deployment](https://vercel.com/neuterions-projects/financial-dashboard/DcSxjfpoc4znqASK9zqmJ4jh2b7J). |

### Open pull requests

Inspected the changed-path inventories for all 12 open PRs at the delivery recheck. The three large diffs were retrieved with pagination. The recheck added #495 and included the latest #357 paths.

| PR | Concrete overlap |
| --- | --- |
| [#488](https://github.com/Physcratic/physcratic/pull/488) | Direct overlap in `lib/authored-library-api.ts`, authoring and media contracts. Card-only media belongs outside statement qualification. Reconcile if merged. |
| [#495](https://github.com/Physcratic/physcratic/pull/495) | Contest and ranking release work touches the shared guest Lobby shell, Studio workspace, package lockfile and disposable test launcher. It has no direct authored publication, static discovery registry or metadata path overlap. Re-run the guest Home and affected harness checks if it merges. |
| [#493](https://github.com/Physcratic/physcratic/pull/493) | Studio, search, and author/contest UI change the publish journey and fixtures. Server-side discovery must keep relying on the committed publication pointer. |
| [#344](https://github.com/Physcratic/physcratic/pull/344), [#284](https://github.com/Physcratic/physcratic/pull/284) | Erasure authorization, custody and restore fences share the withdrawal invariant. Re-run deletion/restore visibility fixtures on whichever version merges. #284 targets the Phase 5B review branch. Discovery needs no dependency on either PR. |
| [#185](https://github.com/Physcratic/physcratic/pull/185), [#181](https://github.com/Physcratic/physcratic/pull/181) | Archive navigation and no-JS tests, and native archive content plus SEO registry/count tests, respectively. Recompute counts and verify archive links after any merge. |
| [#258](https://github.com/Physcratic/physcratic/pull/258), [#260](https://github.com/Physcratic/physcratic/pull/260) | Direct path overlap on authored reader, library, Home, Learn, Coaching and public routes. Treat the drafts as separate UI proposals. |
| [#357](https://github.com/Physcratic/physcratic/pull/357) | Shared authoring staging origin/config and authentication environment tests. Recheck Preview isolation if merged. |
| [#194](https://github.com/Physcratic/physcratic/pull/194), [#203](https://github.com/Physcratic/physcratic/pull/203) | Profile readiness and UI workshop have no direct route, SQL, or SEO registry overlap. Profile opt-in is already an independent attribution boundary. |

Forums had no open PR in this snapshot. Discovery has no dependency on forum activity or moderation of discussion posts.

## Route inventory and counts

Derived by executing `allProblemPages()`, `topicsWithProblems()`, `publicRoutes`, `indexableRoutes`, and both AI document generators at the candidate parent. The production-mode Next build verified route rendering classes.

| Route | Rendering and cache | Indexing and discovery |
| --- | --- | --- |
| `/` | Dynamic guest/member SSR. Guest without auth cookie takes the DB-free path. Response private/no-store. | Home canonical and Organization/WebSite graph. Sitemap root. The long AI index has no explicit home link. |
| `/problems` | Build-time static page. Initial HTML includes the Arena/archive directory. The interactive unified Arena collection can fetch authored records. | Self-canonical and CollectionPage/ItemList. Static registry entries only. |
| `/problems/archive` | Build-time static year directory. | Self-canonical and CollectionPage/ItemList. Sitemap and both AI files. |
| `/problems/topics/<slug>` | Six build-time pages, `dynamicParams = false`. Initial HTML lists Arena/archive links. | Self-canonical and CollectionPage/ItemList. Sitemap and both AI files. |
| `/dashboard/problems/<id>` | 197 prebuilt pages, `dynamicParams = false`. Arena renders statements through ArenaDocument. Native archive uses initial data and other archive pages render extracted paragraphs and source links. | Self-canonical, BreadcrumbList/LearningResource. 195 indexable. Thin `ipho-2017-t2` and `ipho-2017-t3` render with `noindex, follow` and are excluded from sitemap/AI. Legacy practice URLs redirect and have no registry entries. |
| `/dashboard/authored/<uuid>` | Force-dynamic SSR, current revision via the same API factory as public GET. Valid missing or failed reads render the client shell with null initial revision. Malformed IDs return 404. | Generic metadata and `noindex, nofollow`, no canonical or authored problem graph. No sitemap or AI entries. |
| `/learn`, `/learn/<slug>` | Hub static, articles prebuilt, published slugs only and `dynamicParams = false`. | Eight indexable URLs including the hub. Draft slugs 404. Self-canonicals and editorial structured data. |
| `/coaching`, form pages | Coaching SSR reads `searchParams.goal`. Consultation and tutor intake pages are static. | Three indexable canonicals. The coaching landing graph includes Organization, Service, Course and BreadcrumbList. |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt` | Build-time static. Both AI routes explicitly force static. `siteUrl()` uses explicit site URL, Production Vercel hostname fallback, then localhost. The recognized authoring Preview's discovery documents point at the public origin while page metadata uses the configured Preview origin. | Production app robots allows crawling with exact private authoring/submission and sign-in/up exclusions. Nonproduction app robots disallows all. Sitemap and AI documents are generated from code with zero authored rows. |
| Account and API surfaces | Dashboard/account routes have their own behavior. API responses receive private/no-store and `X-Robots-Tag: noindex, nofollow` from Next config. | Dashboard noindex and auth/admin/editor/profile routes excluded from discovery. Terms is `noindex, follow` and appears only as an optional short AI link. |

- 53 Arena and 144 archive readers, including 63 IPhO, 51 APhO, and 30 EuPhO. No legacy Practice readers in the static registry. 142 archive and all 53 Arena readers are indexable.
- Topic counts from primary topic are Mechanics 44, Electromagnetism 37, Waves 23, Thermodynamics 33, Optics 25, and Modern physics 35. Some human-facing lists include thin archive entries.
- 218 registry entries. Sitemap contains 215 URLs, comprising 195 problem readers, six topics, three coaching routes, eight Learn routes, two library routes, and the home page. Short AI index has 24 Markdown links and is 2,892 bytes locally. It links four example problems and includes optional Terms outside the sitemap. Full AI index has 214 Markdown links and omits the root even though its comment claims full parity. Both differences also occur live.
- Live guest authored collection returned 15 results with `nextCursor: null` in the unfiltered 24-item response. That counts public collection rows at observation time. The current SEO registry contains zero authored entries, and the proposed quality bar has not been run against those 15 rows.

## Live public evidence

Fresh public retrieval via Firecrawl with `maxAge: 0` after Cloud shell CONNECT returned 403 before reaching the site. Status below is the provider's observed final HTTP status. HTML markers in this sample come from returned HTML, which the provider can process. Local plain HTTP tests supply initial-HTML evidence. No Search Console or actual indexation observations.

| Public path | Status | Page evidence | Sitemap / short AI / full AI |
| --- | --- | --- | --- |
| `/robots.txt` | 200 | Cloudflare prepends managed content signals `search=yes,ai-train=no,use=reference` and disallows various training bots. App groups still follow, so GPTBot and ClaudeBot appear twice. Googlebot, Bingbot and OAI-SearchBot app groups allow public readers. Confirm effective directives and owner intent before changing any crawler policy. | Advertises Production sitemap. |
| `/sitemap.xml`, `/llms.txt`, `/llms-full.txt` | 200 each | 215 locations, 24 short links, 214 full links. Full is sitemap minus the home URL. No authored locations or AI links. | Public-origin URLs. |
| `/problems` | 200 | Self-canonical, no robots meta, BreadcrumbList and CollectionPage. The retrieved HTML included a public authored problem card link. The static directory itself is Arena/archive only. | Yes / yes / yes |
| `/problems/topics/mechanics` | 200 | Self-canonical, no robots meta, BreadcrumbList and CollectionPage. | Yes / yes / yes |
| `/dashboard/problems/ipho-2025-t2` | 200 | Self-canonical, no robots meta, statement section, BreadcrumbList and LearningResource. | Yes / yes / yes |
| `/dashboard/problems/arena-mind-the-gap` | 200 | Self-canonical, no robots meta, BreadcrumbList and LearningResource. See local no-JS verification for the statement. | Yes / yes / yes |
| Public authored UUID linked from the library | 200 | Generic page metadata, `noindex, nofollow`, statement markup, no canonical, no authored JSON-LD. Retained only the route evidence. | No / no / no |
| `/dashboard/authored/invalid` | 404 | `noindex, nofollow`, no authored graph. | No / no / no |
| `/api/authored-problems/library` | 200 | 15 records and no next cursor. The response was used for aggregate evidence without retaining titles or author details in this report. | No / no / no |
| `/learn`, `/coaching` | 200 each | Self-canonical, no robots meta. Learn collection and coaching service/course graphs present. | Yes / yes / yes |

Sources [robots](https://physcratic.com/robots.txt), [sitemap](https://physcratic.com/sitemap.xml), [short AI index](https://physcratic.com/llms.txt), [full AI index](https://physcratic.com/llms-full.txt), [library](https://physcratic.com/problems), [collection](https://physcratic.com/api/authored-problems/library).

## Publication and indexability matrix

The repository's authoritative public visibility predicate joins `authored_problem p` and `authored_revision r` on both problem ownership of the revision and `r.id = p.published_revision_id`, with `p.state = 'published'`. The revision reader also validates the serialized current row. Build all discovery exclusions on top of that predicate.

| State | Current reader, library, or media behavior | Proposed discovery |
| --- | --- | --- |
| Draft only, invalid UUID, missing UUID | No current revision. Revision GET returns 404 for a valid unknown UUID. Malformed page path returns 404 and valid unknown page uses the generic shell. | No listing, authored metadata, graph, or statement. Keep any existing account/client fallback free of stale data. |
| Published current revision | GET and authored SSR use the current immutable revision. Public collection includes title, tags, difficulty, provenance, revision identity and optional card image. Both page and API remain noindex. | Same UUID is self-canonical and indexable only when the extra discovery rules pass. |
| Draft edits while published | Draft content and keys change independently. Current public revision stays pinned. | Continue using the current revision only. |
| Author unpublish | State becomes archived and pointer clears in the transaction. Existing HTML shell can still return 200 with no statement. | Remove on next successful read of committed state. No stale copy or graph. |
| Republish | New immutable revision, same problem UUID. Publish version check, media checks, keys/parts, revision and pointer update are atomic. | Re-evaluate normalized content and restrictions. Use the new publication time for lastmod. |
| Staff removes problem | Migration 0019 archives the problem and may leave the pointer. Active restriction blocks republication via the DB trigger, plus a gated API check. Restore reverses the restriction. A new publish is required to become publicly current again. | Withhold for archived state or an active problem restriction, even if a pointer remains. |
| Staff bans author | 0019 removes sessions and blocks new sessions. Existing published work can remain publicly readable and listed. Card image gate suppresses restricted-author images. | Withhold from discovery while user restriction is active. Preserve existing reader behavior and account boundaries. |
| Account deleted | 0018 removes drafts and private references, archives if continuing rights are absent, and reassigns retained rows to the deleted principal. 0026 requires explicit approval for the exact retained revision and closes stale approvals. | In Phase 2A exclude deleted-principal publications even when display is authorized. Owner can later decide whether exact-revision continuing display also qualifies for discovery. |
| Attribution change | Separate no-store API reads current-revision public, opted-in profile data, or returns the existing deleted-user label when enabled. No raw account record. | Omit contributor fields. Attribution toggles never widen discovery or require a cache purge. |
| Public or private solutions | Legacy private solutions require existing reveal/permission paths. Public solution display requires the site gate plus immutable revision consent and current revision checks. The authored page may SSR that separate entitled public solution, including a noscript view. | Project statements only. Leave solution, hint, answer, evidence and consent contracts in their existing surfaces. |
| Media | Anonymous statement proxy requires ready media, statement purpose, and revision link. Older linked statement media can be served while the problem is still published for active owners, depending on the requested revision. Deleted principal requires the current revision. Solution media uses separate authorization. | Omit media URLs, UUIDs, filenames and alt/caption from SEO payloads. Existing page renders current statement assets through its existing proxy. Never assume card image presence is a moderation signal. |
| Read failure or unqualified schema/privilege | Public API can return errors. Current authored SSR collapses failures and absent rows to null. The library has separate 503 and image degradation paths. | Model unavailable separately from confirmed absent and confirmed ineligible. Follow the runbook's 503/no-store and generic reader behavior. |

Source paths include `lib/problem-authoring-api.ts`, `lib/problem-authoring.ts`, `lib/authored-library-api.ts`, `lib/authored-attribution-api.ts`, `lib/authored-public-solution-api.ts`, `lib/author-media-api.ts`, and migrations 0018, 0019, 0020 and 0026. The initial detail and collection queries check publication but do not generally filter banned authors. `imageAllowed()` checks restrictions only for image candidates, tolerates the pre-0019 table absence, and folds other errors into suppressed images. None of these image semantics can be reused as the SEO verdict. The existing unified collection also has cookie-dependent personalized paths. Discovery should use the guest/current-publication boundary without completion or attribution joins.

## Baseline verification

All local runs used the reconciled main tree and synthetic auth values, with Node 22.24.0, pnpm 10.34.9, and a frozen install. No live database credentials were used.

| Check | Result |
| --- | --- |
| Focused SEO, discovery, Learn and publication tests | 205 passed, six database-dependent skips, zero failures. Includes metadata, sitemap, robots, Preview discovery origin, JSON-LD, server-render fixtures, and publication boundary unit checks. |
| Authoring, media, library, attribution, solution, moderation and deletion on disposable PostgreSQL 18.6 | 79 passed, one browser recovery scenario skipped, zero failures. Separate card image and Preview checks passed 25. Separate staff action checks passed three, including migration 0019 enforcement and restricted runtime permissions on fixtures. |
| Build and route classification | Both production-mode builds passed, with 250 static pages generated and Next's integrated lint/type validation. The DB-free build logged expected Better Auth schema warnings. No provider deployment ran. |
| Existing HTTP metadata and packaging checks | `scripts/check-seo.mjs` checked all 215 sitemap paths with zero problems, including status, canonical presence, descriptions, JSON-LD parsing and OG images. Traced-runtime checks decoded five PNGs. |
| Authored raw-HTTP SSR on disposable PostgreSQL | 14 checks passed. Verified publish, statement and part in initial HTML, noindex, no private keys/solution or owner identity, unpublish removal, unknown UUID invisibility and invalid UUID 404. Uses existing 0001 to 0003 fixture schema and does not attest deployed schema. |
| Existing exhaustive no-JS HTTP suite | **Baseline failure.** The first invocation used a public canonical and failed the harness's localhost canonical expectation. Rebuilt with the expected localhost canonical and reran. The suite then stopped on `ipho-2010-t2` because the expected string contains literal TeX delimiters. Direct raw HTML separately returned 200 with the furnace statement prose and MathML, canonical and LearningResource. The metadata description still contains literal TeX delimiters on that native reader. A formatter-aware assertion needs separate attention before this suite can be an acceptance gate. |
| Independent local raw-HTTP smoke | Archive and Arena samples served 200 with visible statements, self-canonicals and LearningResource, cached with `s-maxage=31536000`. Thin `ipho-2017-t2` returned 200 and `noindex, follow`. Malformed authored path returned 404, an unknown valid UUID without DB returned a private/no-store 200 generic shell with `noindex, nofollow`. The authored API collection with no local DB returned 503 with `private, no-store` and its noindex header. The sitemap and both AI docs still returned 200. |
| Offline safety guards | Runner self-test and transport/config guards passed with two transport skips. |

Retest the failed no-JS assertion at Phase 2A and require current initial-HTML coverage for all touched surfaces. No full site browser sweep, installed live deployment privilege audit, behind-gate Preview HTML check, or anonymous Drive playback check ran in Phase 1.

## Phase 2A decision and remaining gates

Proceed to an implementation proposal with the deterministic pilot policy and bounded read specified in the [runbook](ORGANIC_DISCOVERY_RUNBOOK.md). The pilot qualifies public discovery for one unchanged UUID reader, a community sitemap and AI companion, and links from the static library and topic pages. Static archive/Arena manifests remain build-only. Two independently reviewed country-guide drafts and recording integration are separate later decisions.

- **Architect** approves the discovery quality criteria, global exact-duplicate policy, pilot bound, outage/rollback model, and whether a separate community companion is the preferred discovery surface.
- **Arrow** approves the scope of any separate Phase 2A implementation, deployment, and activation. Before activation, confirm the serving role can already read the necessary columns on the relevant tables and verify the isolated Preview with synthetic publication data. Missing rights or prerequisite schema block authored indexing and require owner disposition.
- **Arrow** confirms editorial reviewer, country-guide first release, site-wide training-crawler stance, and recording placement/consent. Anonymous Drive playback requires its own browser qualification.
- Live gate monitoring after any later approval must distinguish app health, search crawler access, and actual indexing. No search-index measurement was part of Phase 1.
