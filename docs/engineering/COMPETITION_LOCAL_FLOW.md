# Local competition flow

6 December 2026. Local implementation and synthetic testing only.

## Behaviour

The local Contests page groups existing unrated interactive archive contests into Live, Upcoming and Past. Compact cards expose Join contest, Continue contest or Review your result as appropriate. Groups stack on phones and form three columns on wide desktop screens. Phase changes use the existing schedule and server remains authoritative for submissions.

The existing account boundary, staff permissions, verified writes, immutable problem snapshots, registration service, timed submission limits and server grading remain in force. The room shows a participant's own saved history and points. Ended rounds show Your result and disable submissions. No public leaderboard or rating formula was added.

Organisers can move selected archive problems up or down using labelled keyboard controls. Saving retains the accepted contest ID and version, so a second save updates the same draft. Review and publish is available only for a saved version without unsaved edits. The existing confirmation describes the schedule, public archive solutions and immutable publication. Confirmed saves are retained when a list refresh fails.

## Local activation

The richer list requires both NODE_ENV=development and NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS=1. Production always keeps the existing Coming soon view, including when that flag is present. Public Rankings stay unchanged. The owner's local launcher sets the flag for its child process and restores the previous process environment on exit. No .env file was edited.

Use the owner's existing Start-PhyscraticDatabase.ps1 first, then Start-Physcratic.ps1 in a second PowerShell session. The app is on http://localhost:3000 and the recovered working database is on 127.0.0.1:55432. The app launcher prevents duplicate local compilers, uses memory email and preserves the local community off-state. Warm-Physcratic.cjs can preload known page URLs and their assets using pnpm exec tsx from the app checkout. Development caches may need warming again after a restart or source change.

## Synthetic fixtures

Three stable IDs were seeded: local-flow-live-20261206, local-flow-upcoming-20261206 and local-flow-past-20261206. Each uses incline and circuit, worth one point each. Names and descriptions clearly label local tests. The seed checks the exact loopback database host and port and the known verified synthetic identity before any write. It refuses to overwrite an existing fixture that does not match its expected owner and unrated identity. Published schedules are never moved forward just to keep a fixture live.

Only the existing synthetic recovery account received contest_admin on the recovered local working copy. Its previous state was recorded as false. No real user or hosted target was changed. One completed-fixture answer was seeded using the actual grader. A live answer was separately submitted through the actual UI and persisted exactly once. The UI-created organiser round is scheduled for 7 December 2026 at 12:00 UTC, lasts 60 minutes, and has circuit before incline. Its registration was joined and then cancelled through the UI. Fixtures naturally move between phases as time passes.

## Verification

- 131 focused tests pass, zero failures and skips. Coverage includes production-off gating, phase boundaries and stable ordering, immutable problem ordering, draft publication controls, participant action labels and existing request contracts.
- One seed-target guard test passes, rejecting remote targets, alternate hosts, wrong ports and wrong protocols.
- Next type generation, TypeScript, scoped zero-warning lint and an offline production build pass in an environment-free worktree. No build ran concurrently with the actual preview compiler.
- Actual localhost:3000 browser checks cover desktop and 390px mobile, keyboard reordering and focus, two saves of one draft, disabled publication with unsaved edits, publication confirmation, upcoming join/cancel, live join/submit/reload and completed-result review. The list, organiser and room have no horizontal overflow at the checked mobile width. Ended fields inherit native disabled state from their fieldset.
- Independent authenticated API readback confirms exactly one organiser record at version 3, published status and selected order, cancelled registration with upcoming content withheld, one saved live answer, the completed score and no earned rating or rating history. Private reads retain no-store caching.
- The previous day's unchanged rating-lock, acceptance-time and consistent-room-snapshot fixes remain. Their 33 focused disposable PostgreSQL 18.7 checks are dated 5 December evidence, not a new database suite run today.

This is not a full-suite, hosted CI, Node 22, all-theme, screen-reader or release qualification. Local Node is 24.17. No new rating model, migration, production operation, commit, push or deployment is included.


Additional copy scan: 25 pass and two failures caused by the existing Windows path separator mismatch in the known-semicolon baseline for components/community/verification-settings.tsx. The scanner, test and affected component match the isolated main base exactly. No competition copy findings. New test-file lint also passes. This unrelated scanner issue is recorded, not silently changed.


Final local preload: 186 page URLs and 588 JavaScript/CSS assets, with 0 server or asset errors. The synthetic profile route returns the expected 404 and authenticated entry redirects are expected. This warms known route families, not every possible dynamic content ID.

## Source provenance

The isolated worktree is on codex/competition-flow-20261206 at main 0ffbcd15f7e0433c2aaf219f4e823bedcacac8bc. Previous local competition hardening was carried forward. Main was checked again at 90503fe148ca74d9f2bb3ee92f6b1eba1eebfdfe before delivery. Its two intervening commits change unrelated Studio, problem-reader and browser-test paths, with no competition-path overlap. They were not merged wholesale into the owner's active design checkout.

The actual preview remains on codex/perceptual-ui-20261205 at a87dd4f3. Competition targets were compared before installation, and their original copies were saved. Existing Studio, lobby, reader and other design changes were preserved. The new plain request-failure helpers already exist in the isolated base and were backported to the older preview to support this flow. The workspace source manifest records hashes for the installed files. Its scoped patch targets the isolated base and includes new files, with a reverse dry-run check.

## Next batch

The selected local competition flow is complete. Rated contest requirements remain separate: public eligibility, result and tie rules, finalisation/correction, and whether contest ratings are separate from individual problem ratings. Public archive solutions prevent these fixtures from qualifying a fair rated competition. Do not infer permission to activate public contests, rankings, persistence or production settings from this local work.
