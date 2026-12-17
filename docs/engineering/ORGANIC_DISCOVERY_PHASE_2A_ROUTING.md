# Organic discovery Phase 2A routing decision

## Decision requested

Approve a response boundary for the authored UUID route before implementation resumes. The existing Next.js 15.5.28 App Router page cannot emit the required temporary-unavailability response through its supported page interfaces. Phase 2A stopped at the routing review gate.

The architect gave conditional GO for local implementation and tests, accepted the Phase 1 direction, and could not independently extract the Phase 1 ZIP. Exact Phase 1 evidence certification remains open. This qualification used synthetic data and an isolated production-mode fixture. It leaves the Phase 1 documents and application code intact.

## Reconciled base

| Reference | Commit | Tree |
| --- | --- | --- |
| Fetched `origin/main` | `d98c326df83f23074e9b14e2f81b173975214a48` | `3a17bbc702d1150a10b0d29813a6c2d30a4d8ce2` |
| Phase 1 branch and Phase 2A starting point | `ce1898ac17d0a359548e4749b534c94af0f1753d` | `9e26dc83590c2a9bdb0f54de582ff8b676ee41cf` |

Current main matches the accepted branch's parent. The two Phase 1 document additions remain preserved. The delivery manifest records the local amendment commit and tree. Among current open PRs, #499 touches the authored math block renderer and #488 changes card-image, library, and authoring contracts. #493 changes Studio and fixtures. Recheck those if they merge before implementation. Forums PRs #498 and #500 had no changed authored reader or routing paths. The checked-in Vercel configuration disables Git deployments. Phase 2A remains local under the explicit authorization.

## Current route and isolated HTTP evidence

The production-mode probe used the repository's pinned Next.js 15.5.28, Node 22.24.0, and the project's `htmlLimitedBots: /.*/` setting. The fixture loaded a synthetic snapshot before rendering the page and its metadata. The accepted reader route separately has no custom response owner. It catches failed or absent public revision reads, renders a generic shell for a syntactically valid UUID, and has static noindex metadata. Invalid UUIDs call `notFound()`.

| Probe | Browser and Googlebot document GET | RSC-request probe | Retry-After |
| --- | --- | --- | --- |
| Current App Router page with successful qualified snapshot | 200 | 200 Flight | Absent |
| Missing via App Router `notFound()` | 404 | 200 Flight | Absent |
| Required read throws from App Router render and metadata | 500 | 200 Flight | Absent |
| App Router renders temporary-unavailability UI | 200 | 200 Flight | Absent |
| Separate App Route Handler sets status and header | 503 | 503 plain text | 60 |
| Separate Pages Router SSR boundary sets 404 and no-store | 404 | 404 HTML | Absent |
| Separate Pages Router SSR boundary sets 503 and no-store | 503 | 503 HTML | 60 |

The App responses used private/no-store caching. The controls explicitly set `Cache-Control: private, no-store`. Error and missing probes contained no synthetic statement, title or canonical. The document tests used direct HTTP with representative browser and Googlebot user agents. Headless Chromium 154 confirmed the App Router 200, 404 and 500 behavior and the SSR control’s 503 with Retry-After on actual document navigations. The Flight column used an `RSC: 1` request. Full client navigation and signed-in behavior remain unqualified.

Next's production build rejected a `route.js` and `page.jsx` in the same dynamic segment as conflicting paths. The installed App renderer's access fallback recognizes 401, 403 and 404. Its generic unhandled render error path sets 500. A redirect would put 3xx on the canonical request. Static headers cannot restrict `Retry-After` to a temporary-read verdict.

The real baseline checkout was also checked using its existing local production build with a deliberately unreachable loopback DB. Both user agents received 404 for a malformed authored URL, 200 for a valid UUID reader shell, and 503 from the public revision JSON API. The API's 503 does not propagate to the rendered reader. These captures are included in the review package. No production records, sessions, or hosted database were used.

The isolated fixture logged one synthetic evaluation per successful request across metadata and HTML or Flight rendering. An ordinary exception also caused Next to render an error surface, with five evaluations across three unavailable requests. This validates a framework behavior only. No production projection was implemented, so there is no SQL round-trip evidence for it. Use a typed read verdict and exercise success, missing, thrown errors, process boundaries and retries in the eventual implementation.

## Smallest proposed amendment

Authorize a proof of concept with a Node response owner for this single authored UUID entrypoint:

1. Preserve the current App Router reader entrypoint when the server flag is OFF. Use one strictly scoped routing rule for the authored UUID path and, if needed, its internal render path. The rule performs routing only. It imports no database bindings, performs no pre-read, and makes no content or user-agent decision.
2. When enabled, route the request to an SSR handler that owns response status and headers. A focused Pages Router SSR boundary using `getServerSideProps` and `res` earned a positive control in the pinned production build. Keep the externally visible UUID URL. If an internal path is needed, prove that direct access fails, any inbound internal marker is stripped, and neither canonical metadata nor client navigation emits that internal path. Prove that the exact matcher and the necessary framework routing headers work in the production runtime. Never accept client-supplied snapshot state or pass statement bytes through headers.
3. Keep solver, attribution, public solution permissions, submissions and reader components. Bind the existing theme, layout, and provider behavior narrowly in the enabled boundary. Verify real App-to-Pages navigation or deliberate document navigation for guest and signed-in readers, plus back/forward, prefetch, RSC and hydration. The positive control proves response ownership only. Compatibility with the full existing reader and hosted runtime is still an open requirement.
4. At that boundary, perform a single parameterized, bounded, server-only publication query for a valid UUID under the same least-privilege role. Return a typed current or ineligible verdict, absent, or unavailable. Hold the verdict before committing status, metadata, or a body. Create metadata and render the statement from the same returned revision. Keep current permitted solution work separate. Keep output private/no-store and omit stale data from all error paths.
5. Front-load the actual response qualification with synthetic fixtures. Confirm status, headers, initial HTML, navigation, and authenticated interactions. If the narrow route cannot preserve those properties in the local production build and later approved runtime, return to the architect before attempting any broader routing change.

This is a proposal for a separate decision. Neither a new routing rule nor a repository-wide middleware was added. The current App Router design can continue to own the reader if the architect explicitly revises the HTTP requirement, such as accepting temporary-unavailability status only on the API. That alternative changes the public contract and remains unapproved.

## Required projection and policy after approval

Retain the one-statement Phase 1 design for the UUID page. The exact proposed pilot SQL and field contract are in the Phase 1 review clarification. The core read joins current `authored_problem` and `authored_revision` using both `r.problem_id = p.id` and `r.id = p.published_revision_id`, requires `p.state = 'published'`, and evaluates problem and owner restrictions in the same snapshot. The current revision identity, publication timestamp, title, safe topic tags and statement-derived prose and mathematics are sufficient for metadata. Body serialization uses the existing public revision parser. Keep private keys, draft/revision history, attribution permissions, owner IDs, and raw moderation information outside discovery output. Optional public-solution loading keeps its own authorization.

| Condition | Required behavior of the enabled reader |
| --- | --- |
| Current publication, visible and eligible | 200, self-canonical, indexable, accurate graph and current statement. |
| Current publication, visible but below policy or duplicate | 200, noindex, existing interactive reader with current statement. |
| Active user restriction with current publication still readable under existing rules | 200, noindex. Preserve the existing public boundary. |
| Account deletion with independently authorized continued public display | Preserve current reader visibility. Exclude from pilot SEO unless the architect explicitly approves this case. |
| Missing/draft/withdrawn/visibility-prohibited | Generic 404, no title, statement, canonical, or graph. Invalid UUID does not query the database. |
| Ambiguous required state, missing relation/permission, timeout | Generic 503 with `Retry-After`, no title, statement, canonical, or graph. |
| Server gate OFF | Existing page and noindex behavior. No discovery SQL or changed discovery files. |

Apply deterministic quality against usable statement and prompt content, including legitimate short mathematical problems, supported rendering, provenance, and duplicate handling. Do not use an arbitrary prose threshold as the sole test. Popularity, favourite counts, difficulty ratings and synthetic engagement have no effect. A successful current-publication read can confirm 404. An unavailable or unauthorized required read cannot establish absence.

The reviewed baseline role has authored table SELECT. The proposed query also needs existing SELECT on `community_restriction(kind, restricted, problem_id, user_id)`. No decision function execution or grants are requested. Required moderation SELECT and serving-role attestation remain open. Qualify permission denied, missing schema, timeouts and race cases with a restricted disposable LOGIN after architectural approval. A normal success path should use one SQL statement on a warm connection and no duplicate read between metadata and page rendering. Count real database statements in tests. Enforce the server-side deadline under the intended pool and explicitly measure any transaction-local setup round trips.

## Remaining checks and rollback

Gate OFF and the unmodified baseline were verified only at the reader's current HTTP boundary. Phase 1 independently established semantic equivalence for the failing native archive sentence. The body renders `T_\mathrm{Smoke}` as a MathML subscript and `B` as an identifier, with matching TeX annotations. A future no-JavaScript assertion should match ordered prose and mathematical tokens within the native statement subtree and reject tokens found only in metadata or serialized payloads. The test was not edited or rerun after the routing stop. The Phase 2A focused PostgreSQL, exhaustive no-JavaScript, and signed-in browser suites remain pending.

No rollback applies to application or infrastructure state for this documentation candidate. A later approved implementation must be reversible by disabling the server gate and removing or bypassing the scoped handoff to restore the existing App Router reader for the same UUIDs. Verify zero discovery queries and noindex in the disabled path. Hosted activation, grants, merge and deployment remain separately unauthorized.
