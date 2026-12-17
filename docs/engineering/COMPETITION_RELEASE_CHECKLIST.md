# Competition release checklist

12 December 2026. Working plan, not permission to release.

1. Unrated: independent server switches for contest discovery and participation. Exercise registration, cancellation, reconnect, deadline contention and confirmed result recovery on a disposable database. Keep organizer access separate. Rehearse on an isolated hosted deployment with synthetic accounts before opening public registration.
2. Rated: freeze approved fresh problem revisions and marks. Keep the current Elo model. Exercise authenticated finalization, overlapping runs, delayed completion and correction. Demonstrate scheduled invocation and operator failure notification on the hosting platform.
3. Rankings: require an explicit revocable publication preference, current handle and anonymous read limits. Prove withdrawal survives recalculation. Migrate and test the new contract before enabling hosted reads. Verify all off paths with no database bindings loaded.
4. Release: verify the exact candidate commit with Node 22 CI, typecheck, production build, disposable PG, phone and keyboard flows. Record capacity, acknowledged/accepted counts, late rejection, error rate and finalization lag. Disable publication if results are inconsistent. Preserve submissions during recovery. Never use the shared demo database for load fixtures.
5. Obtain separate approval for each shared installation, hosted rehearsal requiring provider changes, merge, and production rollout. Start with unrated contests. Enable rated contests and rankings only after their own evidence is complete.

## Runtime controls and initial rehearsal

The following server environment values accept exactly 1 for on. Production defaults to off. A local development preview can still use its existing flag. Explicit 0 overrides that local default.

| Control | Purpose | Safe initial setting |
| --- | --- | --- |
| PHYSCRATIC_PUBLIC_CONTESTS | Show the published contest list and allow room reads | 0 |
| PHYSCRATIC_CONTEST_PARTICIPATION | Allow publication, registration and answer submissions while discovery is on | 0 |
| PHYSCRATIC_PUBLIC_RANKINGS | Permit public ranking reads and show the leaderboard | 0 |
| PHYSCRATIC_RATED_CONTESTS | Enable the reviewed hosted rated flow subject to catalogue and scheduler prerequisites | 0 |

On an isolated candidate built with defaults, run `node scripts/check-competition-release.mjs http://127.0.0.1:3000 closed`. Repeat in discovery, rankings and both modes against separately configured candidate instances. This checks the real HTTP and rendered page contracts without creating accounts or submissions. During a write incident, pause participation while leaving discovery available so players can review saved answers. Do not disable scoring midway through a healthy round. Record the impacted interval and determine whether the affected round should be excluded.

A pause leaves drafts editable and blocks new immediate and scheduled publications. Retrying a previously confirmed publication returns the existing schedule. Published timers continue during a pause. Hosted rated publication additionally requires the scheduler switch and a configured scheduler credential. Confirm actual invocation and scoring permissions separately. Turning off rated contests hides excluded rounds that still use rated problems from discovery as well as room reads.

## Local evidence and remaining decisions

| Area | Evidence collected locally | Before public activation |
| --- | --- | --- |
| Unrated rounds | [Rehearsal](UNRATED_CONTEST_REHEARSAL.md) with 50 simultaneous submitters, 51 durable receipts, eight late requests refused and no Elo changes | Apply the approved cancellation migration in staging. Run the signed-in HTTP journey through the hosted app, including reconnect and reopening a saved receipt after closing. Qualify the expected audience size before announcing registration. |
| Public standings | Consent, renaming, withdrawal, concurrent reads and recalculation exercised on disposable PostgreSQL. Old public handles do not enroll anyone. | Apply 0032 and review runtime grants on the target. Verify that the trusted client address binding separates independent clients and that a participant who withdraws disappears on a fresh anonymous read. |
| Rated rounds | Authenticated scheduled finalization, overlapping calls, delayed scoring and repeat execution covered locally | Review the [scoring grants](../../scripts/runtime-role/contest-elo-grants.review.sql) and supply independently reviewed fresh problems. Follow the [scheduler runbook](CONTEST_FINALIZATION.md), observe a successful scheduled run and a failure alert, then check a user's rating and the public standings against expected results. |

Migrations 0032 (ranking publication) and 0033 (scheduled contest cancellation) are additive. Leave all switches off during installation. Use the target's normal migration owner and review least-privilege runtime grants separately. The ranking service needs to read, insert, update and delete preferences and reserve quota in the existing rate-limit table. The contest organizer service must be able to record a scheduled cancellation. Do not grant schema ownership to either runtime. Turning off a feature does not require reversing its migration or deleting participants' data.

Release decisions are independent. A successful unrated pilot does not authorize rated scoring or public handles. No public switch, migration, schedule, grant or deployment has been applied by this local work.

### Keyboard and responsive browser rehearsal

On 12 December 2026, `node tests/competition-publication.browser.mjs` passed in headless Edge at 390 × 893 and 1440 × 893. Both runs used the application components, styles and client request code with synthetic, intercepted HTTP responses. `node scripts/check-local-preview.mjs` passed before the rehearsal. The browser test wrote only to its own in-memory fixtures.

| Journey | Observed at both sizes |
| --- | --- |
| Ranking visibility | Tab reached the disclosure and handle field. Enter published a handle. Renaming replaced it in the results. Withdrawing removed it and reloading showed a private account. The test checked the consent version and account header on the requests. |
| Scheduled cancellation | Enter opened the named confirmation dialog with focus on **Keep scheduled**. Keeping the round sent no write. Tab reached **Confirm cancellation**. Enter sent one request with the expected contest version and confirmation. The cancelled state survived reload. |
| Layout | Both screens fit the viewport without horizontal scrolling. Neither journey raised a browser exception. |

The test accepts `AUTHORING_BROWSER_TOOLS` for a local installation of `playwright` and `CHROMIUM_PATH` for a Chromium executable. A phone-width Chromium viewport covers responsive layout. Physical-device touch interaction, screen-reader announcements and the authenticated journey through a deployed candidate still need separate verification.
