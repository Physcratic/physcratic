# Competition and Elo hardening

5 December 2026. Local changes only. No commit, push, deployment or production operation.

## Implemented

- Individual rating checks now acquire the same transaction lock as the written-submission route. The route already rejects simultaneous saves. The service also protects independent callers, so two subparts cannot each miss the other's uncommitted check and leave a completed problem unrated.
- Checks and rating events use database acceptance time. A transaction opened earlier cannot later replace an already accepted first answer by having an older transaction timestamp.
- Contest room score, earned parts, submission count and private history come from one repeatable-read, read-only snapshot.
- A confirmed answer receipt survives a failed score refresh. Participants can refresh their score without submitting another answer. Transient read failures preserve the contest workspace. Access denial still removes cached private answers.
- The two new PostgreSQL regressions run through the normal database-test discovery and the disposable database helper.

## Verification

The isolated checkout is `C:\Users\cahyo\.codex\worktrees\competitions-elo\physcratic`, branch `codex/competitions-elo-20261205`, based on freshly fetched main `22a6bb3e`. Dependencies were reused through a local junction. No environment files or provider connection were copied into it.

The three regression cases fail for their intended assertions on the old behavior and pass after the fixes: missing concurrent completion, first-answer priority based on transaction start, and a contest count/score inconsistent with its history. Tests use a disposable PostgreSQL 18.7 container, unique synthetic schemas and synthetic accounts. The container was stopped and removed afterward. The recovered working database and its original backup were not used for these tests.

Focused competition, ranking and individual-rating tests: **33 pass, zero failures, zero skips**. Type generation, TypeScript, scoped zero-warning lint and an offline production build pass. The broad component run has **465 pass, two failures and one skip**. The remaining failures concern the unchanged Windows Tailwind subprocess test and the unchanged problem-card stylesheet assertion. They are outside the competition changes. This is not an exact-head hosted CI qualification or a Node 22 qualification. Local Node is 24.17.0.

Browser checks use the actual changed components with synthetic loopback responses. Desktop at 1440px and mobile at 390px cover confirmed save plus failed refresh, keyboard score refresh without another POST, a lost response replay using the original request key, account switching and HTTP 403 access denial. No private prior-account answer remains after account switching or denied access. No claim of a complete assistive-technology or all-theme audit is made.

The seven competition files were copied to the user's active checkout only after comparing every existing target against the fetched-main baseline. Existing Studio, lobby and other design changes were preserved. `competition-active-source-manifest.json` records hashes. The isolated checkout includes four newer main changes that have not been merged wholesale into the active design branch. No overlapping competition paths differed between those bases.

## Local preview and startup

The normal app uses `http://localhost:3000`. The real signed-in lobby, Contests and Rankings pages were checked there after restart. Existing launch placeholders remain intact. Port 3105 was a temporary failure-injection harness and has been stopped. The preview's generated cache was rebuilt after a stale compiled vendor chunk was found. Generated caches are not source or database backups.

Run the existing database launcher in one PowerShell session and the app launcher in another:

```powershell
& 'C:\Users\cahyo\OneDrive\Documents\Documents\ChatGPT\Physcratic\Start-PhyscraticDatabase.ps1'
& 'C:\Users\cahyo\OneDrive\Documents\Documents\ChatGPT\Physcratic\Start-Physcratic.ps1'
```

The launchers keep the database on `127.0.0.1:55432`, use the existing recovered working copy, keep email in memory and preserve the local community off-state needed by that older schema. They do not configure any hosted service. Next may maintain `.next-local` and add its generated type directory to the local TypeScript include.

The final warmup loaded **186 page URLs and 587 JavaScript/CSS assets**, with no server or asset errors. Status counts: {"200": 183, "307": 2, "404": 1}. The 404 is the synthetic profile route, and the redirects are expected authenticated entry routes. Actual synthetic login, rating, dashboard and contest-access reads pass. The unpublished-contest read returns 404 with private, no-store caching and no attempts or problems. See `competition-local-read-results.json` and `page-warmup-report.json`.

The local app launcher now has a startup mutex, detects an existing Physcratic listener and explicitly uses port 3000. Running it again in Windows PowerShell 5.1 was verified to leave the existing preview running. Its pre-change copy is saved as `Start-Physcratic-before-competition.ps1`. No historical ratings were recalculated or backfilled.

## Retained product rules and next decisions

Archive test contests remain unrated. Practice and Arena checking do not earn rating. Individual problem rating retains the 1200 starting point, K=32, weighted first checked answers, configured-version eligibility and one event per full problem. Public Contests and Rankings retain their Coming soon states. Staff contest management remains available. No schema, migration, answer-checking rule or new rating formula was introduced.

Before implementing rated competitions, the owner still needs to choose the result and rating contract: whether contest and individual ratings stay separate, which submissions count, tie and absence handling, and how results are finalised or corrected. Existing archive problems have public solutions, so this archive test cannot establish a fair rated competition. A new rating model has not been silently chosen.

## Evidence files

- `competition-baseline-regressions.log` and `competition-old-acceptance-time.log`: intended regression failures.
- `competition-fixed-focused.log`: final 33 passing checks.
- `competition-verification-results.json` and matching type, lint, component and build logs.
- `competition-active-source-manifest.json`: copied competition file hashes.
- `run-competition-db-checks.py` and `run-competition-verification.py`: local verification procedures.

No independent agent review was run. Code was inspected directly, then checked with the tests above. PostgreSQL's [transaction-level advisory lock documentation](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) informed the service lock, and real overlapping database connections verified it.
