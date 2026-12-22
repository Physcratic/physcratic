# Phase E plan: isolated hosted rehearsal of organic discovery

Written 22 December 2026. Research and plan only. Nothing was created, deployed, configured or bought, and no Vercel or Neon account was queried.

**Candidate:** `feature/organic-discovery-release-review` at `635c3e880527121376670ec0d26c9da9f99de9eb`, tree `edb0c2fc67d7ae1bbf35e13c6e42a14d49bcac93`. It is one commit behind main (`7a1e0412`, the Guides hub). Rehearse this exact SHA. If main is merged in first, re-pin and re-run CI.

**Labels:** `[BRANCH]` read in the branch. `[NEON]` read on the current Neon docs page. `[VERCEL]` taken from Vercel docs search results, because vercel.com is blocked from this session and no Vercel page could be opened in full. `[UNSURE]` must be confirmed before anyone relies on it.

## 0. Findings that shape the plan

1. **With discovery on, there is no CDN caching to gain.** The sitemap index, community shards and all three llms routes send `private, no-store`. Vercel does not cache such responses. The test is to prove zero HITs and measure what each request costs. `[BRANCH] [VERCEL]`
2. **"About 14 queries" is a cap for full batches, not the normal figure or the absolute maximum.** A normal 256-identity shard takes 11. See section 4. `[BRANCH]`
3. **Anyone can trigger the 14-query case without a cursor.** Bare `/sitemap-community.xml` is an open range from the first identity. Above 320 total identities (drafts count) it runs up to 14 full batches and then returns 503. `[BRANCH]`
4. **A direct Hobby deployment of this repository is blocked twice.** Hobby cannot connect to a repository owned by a GitHub organization, and Hobby CLI uploads are capped at 100 MB. The tracked tree is 400 MB, of which `public/` is 352 MB. `[VERCEL] [BRANCH]`
5. **Hobby is for personal or non-commercial use.** Physcratic advertises paid coaching. Whether a private synthetic rehearsal is allowed needs Vercel's answer. `[VERCEL] [UNSURE]`
6. **Load testing without authorization is against Vercel's fair use rules.** Concurrency tests therefore run from a local server against the rehearsal database, not through Vercel. `[VERCEL]`
7. **The app may fail on Neon's pooled address.** Its pool sets `statement_timeout`, which the `pg` driver sends as a startup parameter. Neon documents that its pooler rejects startup parameters it cannot track, and `statement_timeout` is not among its examples. The branch docs describe a pooled Production binding, so it may work. Test it first. `[BRANCH] [NEON] [UNSURE]`

### Recommended setup

| Option | Zero spend | Verdict |
|---|---|---|
| **A. Separate Vercel Hobby account and separate Neon Free organization, no card on either** | Structural: limits pause or suspend service instead of billing | **Recommended**, if gates G1 to G4 pass |
| B. New project inside the existing Vercel team or Neon organization | Not guaranteed if either is on a paid plan. Usage shares its credit and payment method | Do not use as a silent fallback. Needs a new owner decision |

**Gates, checked before anything is created or deployed**

| Gate | Pass condition | If it fails |
|---|---|---|
| G1 | Vercel confirms in writing that this use, and a second Hobby account for the same person, are allowed | Stop |
| G2 | "All Deployments" protection can be selected on Hobby. Vercel's pricing table says yes, one Vercel guide says Pro and Enterprise only, and a user reports being blocked `[UNSURE]` | Stop |
| G3 | The owner accepts a deployment source (below) | Stop |
| G4 | No card is requested by either signup | Stop |

**Deployment source:** use a fork under a personal GitHub account, holding only the candidate SHA. The repository is already public, so this discloses nothing new. `vercel.json` disables automatic Git deployments, so each deployment stays manual. `[UNSURE]` Confirm a manual dashboard deployment of an exact SHA works with that setting on a new project. Trimming files with `.vercelignore` is a worse choice because the deployed tree would no longer match the candidate.

## 1. Isolation and proof

### What must be separate

| Item | Rehearsal rule |
|---|---|
| Vercel account and project | New account, new project. Never link to `financial-dashboard` or `physcratic-integration` |
| Neon | New organization and new project. Never a branch of Production, because a Neon child branch starts with its parent's data |
| Vercel to Neon link | Manual environment variables. No Marketplace integration, which adds billing links and automatic variables |
| Region | Neon `aws-us-east-1` with Vercel `iad1`, matching each other and the Production host's region |
| Postgres | Major version 18. Neon controls the minor version, so record it. The branch's reference hashes are from 18.7 |
| Domains | Only the generated `vercel.app` hosts. Never add `physcratic.com` or a subdomain. No DNS change |
| Secrets | Fresh random `BETTER_AUTH_SECRET`. It also seals sitemap cursors, so reuse would make cursors valid in both places |
| Database roles | An owner role for migrations and a separate restricted login for the app, made with SQL. Neon Console roles join `neon_superuser`, so do not use one for the app `[NEON]` |
| Data | Synthetic fixtures only. No dump, branch, replica or export from any live database |
| Working copy | Fresh clone with no `.env*` or `.vercel`. The main checkout has `.env.local` |

### Allowed environment variables

`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_SITE_URL`, `AUTHORED_SEO_ENABLED`. Both URLs are the rehearsal host.

Leave everything else unset, including Resend, Google, reCAPTCHA, Blob, `ACCOUNT_DELETION_*`, `COMMUNITY_*`, `AUTHORING_STAGING_*`, `POSTGRES_*` and `PG*`. With no Blob store connected, media routes should fail. That is expected.

`NEXT_PUBLIC_SITE_URL` matters most. It feeds canonicals, robots and every sitemap URL. If it were `https://physcratic.com`, probes that follow sitemap links would hit Production.

### Proof that Production is untouched

| Claim | Evidence |
|---|---|
| Different database | Host comparison: the rehearsal host must not contain `ep-snowy-heart-b7c1220y` (Production) or `ep-green-waterfall-b7qaw260` (staging), both named in the branch |
| App uses the rehearsal database | A random marker in one synthetic title appears on the rehearsal site. Changing it in the rehearsal database changes the page |
| No Production credentials present | Export of variable **names** only, compared with the allowed list. Record a hash of the database host, never the connection string |
| No Production domain | Project domain list shows only `vercel.app` hosts |
| No URL points at Production | Every `<loc>`, canonical, `og:url`, robots sitemap line and llms community link uses the rehearsal host. Ordinary static links to `physcratic.com`, such as catalogue PDFs, may exist and must not be followed |
| Production did not change | Before and after: the owner records the serving deployment ID, and one public GET of `/sitemap.xml` and `/robots.txt` is hashed. Neither may contain a `dc1.` cursor |
| Tests cannot reach Production | The probe script has a one-host allowlist and refuses redirects to other hosts |

Vercel Hobby has no confirmed outbound network block `[UNSURE]`. The real control is that no live credential exists in the project.

### Containment

- Turn on Vercel Authentication for **All Deployments** before the first deployment. New projects default to Standard Protection, which leaves the production `vercel.app` address public. `[VERCEL]`
- The first deployment of a new project counts as production even without `--prod`. There is no safe trial deployment before protection is set. `[VERCEL]`
- `robots.txt` offers no cover. With `VERCEL_ENV=production` the app tells crawlers to index the site. `[BRANCH]`
- After each deployment, request every hostname signed out. Any 200, or any 404 from the app itself, means protection failed. Stop.
- Use the automation bypass **header** for probes. Do not use `Authorization`, which disables CDN caching and would spoil the results, or the query form, which leaks the secret into logs. `[VERCEL]`

## 2. Zero spend

| Service | Free allowance that matters | At the limit |
|---|---|---|
| Neon Free `[NEON]` | Per project: 100 CU-hours, 5 GB outbound transfer, 1 GB storage, 10 branches | Compute suspends for CU-hours or transfer. Writes fail for storage. No bill, no card needed |
| Vercel Hobby `[VERCEL]` | 4 Active CPU hours, 1 million invocations, 100 GB transfer per month | Service pauses, often until 30 days pass. Extra usage cannot be bought |

**The guarantee is a free plan with no card, not a spend cap.** Caps are late and partial:

- Neon spending limits exist only on paid plans, can lag by 1 to 2 hours, and storage keeps charging after suspension. `[NEON]`
- Vercel Spend Management is for paid teams, checks every few minutes, and pausing may be opt-in. Sources conflict on the default. `[VERCEL] [UNSURE]`

**Rules**

1. Never add a card, start a trial, buy credits or accept an upgrade prompt. Screenshot both billing pages before and after.
2. Set Neon compute to 0.25 CU minimum and 1 CU maximum. Even at a constant 1 CU, 100 CU-hours lasts 100 hours.
3. Stop at 50% of any allowance. For Neon transfer that means 2.5 GB.
4. Never enable the features below.

| Would incur charges or needs a paid plan | Note |
|---|---|
| Vercel Password Protection | $20 per project per month on Pro. Use Vercel Authentication instead |
| Observability Plus, Web Analytics Plus, Speed Insights Plus | Some CLI purchase commands start **immediately with no confirmation**. Ban every `vercel project buy` and `vercel buy` command |
| Firewall rate limiting | Metered on allowed requests |
| Log drains, Blob, Sandbox, AI Gateway, image transformations | Not needed. The app already sets images to unoptimized |
| Neon Launch or Scale, AI Gateway credits, extra branches, scheduled snapshots, disabling scale to zero | Not needed. AI Gateway credits require a card even on Free |

**Transfer is the limit most likely to bite.** Each shard query can return up to 1 MiB of rows. At 14 queries that is 14 MiB per request, so about 340 worst-case shard requests would use the whole 5 GB. `[UNSURE]` Assume Vercel to Neon traffic in the same region counts as public transfer.

## 3. Migration 0034 up and down

### Bytes

| File | SHA-256, checked today at the candidate and at introduction commit `61af459e` |
|---|---|
| `0034_authored_discovery_fingerprint.up.sql` | `b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195` |
| `0034_authored_discovery_fingerprint.down.sql` | `12c30e70ba55c88b021eb96eefbc075ed5aff77a2a6b07eb33bec8d806cfefbb` |

Neither file contains `BEGIN`, `COMMIT` or a timeout. A wrapper can therefore set `lock_timeout` in its own transaction and include the file with `\i`, leaving the bytes alone. Do not paste the SQL into the Neon SQL Editor or a migration tool.

### Rules

- Use the **direct** Neon address, not `-pooler`. Neon recommends direct connections for migrations.
- Use `SET LOCAL`, so timeouts end with the transaction.
- Starting caps come from Phase 5B: lock 2 s, statement 30 s, transaction 45 s, idle 10 s. They are drafts to measure against.
- `lock_timeout` limits **waiting** for a lock, not how long it is held. `statement_timeout` is what bounds the index build, which blocks writes to `authored_revision` throughout.

### Up wrapper (`up.psql`, kept outside `migrations/`)

```sql
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
SET LOCAL transaction_timeout = '45s';
SET LOCAL idle_in_transaction_session_timeout = '10s';
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL timezone = 'UTC';
-- Assert here: rehearsal marker present, expected owner, no 0034 row, no 0034 objects
SELECT pg_advisory_xact_lock(hashtextextended('physcratic:authoring:migrations:v1', 0));
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.authored_revision IN SHARE MODE;
\i migrations/0034_authored_discovery_fingerprint.up.sql
-- Assert here: two functions, one valid and ready index, expected definition hashes
INSERT INTO public.physcratic_production_migrations (id, sha256, source_commit, result)
VALUES ('0034_authored_discovery_fingerprint',
        'b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195',
        '61af459e7a0df2bdf798c2c6fd639f7128095f41', 'verified');
COMMIT;
```

### Down wrapper (`down.psql`)

Same opening block, then:

```sql
LOCK TABLE public.physcratic_production_migrations IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.authored_revision IN ACCESS EXCLUSIVE MODE;
-- Assert here: exactly one matching 0034 row and no later migration
\i migrations/0034_authored_discovery_fingerprint.down.sql
-- Assert here: index and both functions absent
DELETE FROM public.physcratic_production_migrations
WHERE id = '0034_authored_discovery_fingerprint'
  AND sha256 = 'b6f213d450736060b13fd3276b7eb86a58a784add35d2e41c111437375ca4195';
COMMIT;
```

Turn discovery off **before** down. The down path takes ACCESS EXCLUSIVE, so it blocks reads as well as writes. Never use CASCADE.

### Run (from the clean clone root, hash check on both sides)

```bash
sha256sum migrations/0034_*.sql && psql -X "$REHEARSAL_DIRECT_URL" -f "$WRAPPERS/up.psql"; sha256sum migrations/0034_*.sql; git status --porcelain migrations/
```

### Test sequence

| Step | Expected |
|---|---|
| 1. Up on the fixture | Commits. Record lock wait, build time, lock hold, index size |
| 2. Second up | Refused by the precondition assert, no change |
| 3. Down, then up again | Same definition hashes as step 1. Fixture row counts unchanged |
| 4. Up while another session holds an uncommitted insert into `authored_revision` | Fails after about 2 s with SQLSTATE `55P03`. Nothing installed |
| 5. Down while another session holds an open read of the table | Same failure, 0034 still intact |
| 6. Up with a very small `statement_timeout` | Build cancelled, full rollback |
| 7. Publish a synthetic problem after up | Succeeds, showing index upkeep works for the writer |

Run steps 1 to 6 locally on disposable PostgreSQL 18.7 first. `[UNSURE]` Confirm there that `SET LOCAL transaction_timeout` takes effect mid-transaction and that `lock_timeout` covers the advisory lock.

This does not qualify a Production install. The rehearsal ledger is synthetic, while Phase 5B requires a signed ledger and composition from the real database.

## 4. Caching and database load

### Expected cache behaviour

| Route | Discovery off | Discovery on |
|---|---|---|
| `/sitemap.xml` | Static list, `max-age=0, must-revalidate`, no SQL | Index, `private, no-store`, 1 query |
| `/sitemap-static.xml` | Prerendered, no SQL | Same |
| `/sitemap-community.xml` | 404 | `private, no-store`, several queries |
| `/llms.txt`, `/llms-full.txt` | `s-maxage=31536000`, so MISS then HIT | `private, no-store`, 1 query each |
| `/llms-community.txt` | 404 | `private, no-store`, 1 query |

For each route and state, send 5 identical GETs from one location. Keep status, `cache-control`, `age`, `x-vercel-cache`, `x-vercel-id`, `retry-after`, size, time and body hash.

- **Pass, off:** the two llms files reach HIT. This is the control proving that caching works and that the probe can see it. If they never HIT, protection or the bypass header may be interfering, and the "on" result proves nothing. Vercel's docs do not say how protection affects caching. `[UNSURE]`
- **Pass, on:** no HIT or STALE on any `no-store` route, and query counts rise with every request.
- The client will not see `s-maxage`, because Vercel consumes it. Judge by `x-vercel-cache`. `[VERCEL]`
- **Flip test:** warm the llms files while off, deploy on, then request them at once. The year-long off copy must not appear. Vercel keys the cache per deployment, so this should pass. Repeat for on to off.
- **Withdrawal test:** withdraw a synthetic problem and confirm it is gone from the reader, shard and llms files on the next request.
- The cache is regional. One location does not prove global behaviour.

### Queries per request

A batch reads up to 24 identities, and drafts count too.

| Case | Queries |
|---|---|
| Full 256-identity shard | 256 / 24, rounded up: **11** |
| Shard grown to the 320-identity cap | **14** |
| Large documents that hit the 1 MiB batch limit | Up to **32**, with no new batch after 8 seconds |
| Bare `/sitemap-community.xml` above 320 identities | Up to **14**, then 503 |
| Library page or topic page | Up to 3 |
| Authored reader page | 1, or 2 after a failure |
| Malformed cursor | 0, returns 400 |

A full crawl of 10,000 identities is about 40 shards and 430 queries, repeated in full by every crawler on every visit. A 503 also costs its queries again on each retry.

### Fixtures

Build them in a disposable local database using the logic in `tests/authored-discovery.live.mts`, then load them as a synthetic dump. That test asserts a `127.0.0.1` database on purpose, so do not weaken it. Its setup installs 0001 to 0007, 0009, 0010, 0012 to 0014, 0019 and 0020, plus fixture auth tables. The rehearsal also needs the ledger table, the marker and the narrow app grants.

| Set | Purpose |
|---|---|
| S: 20 identities | Close to today's volume (the runbook cites 15 public rows) |
| M: 256, then 257 | Shard boundary |
| L: 320, then 321 | Success at the cap, then 503 on the bare URL |
| XL: about 2,000, some near 32 KiB, plus one group of 65 duplicates | Batch truncation and duplicate limits. Check size against 1 GB first |

### Measuring

1. Install `pg_stat_statements` in the rehearsal database. Snapshot calls, total time, rows and buffer hits/reads for the **app role** before and after each request.
2. Read the results straight away. Neon loses these statistics when compute suspends after 5 idle minutes, and Free cannot turn that off. `[NEON]`
3. Run `EXPLAIN (ANALYZE, BUFFERS)` on one batch per fixture set and confirm `authored_revision_statement_v1_idx` is used.
4. Time cold starts separately: let compute suspend, then request a shard. The app allows 5 seconds to connect.
5. Record Neon transfer and CU-hours after each set.

### Load without breaking Vercel's rules

- **Through Vercel:** one request at a time, at most 200 shard requests in total.
- **Concurrency of 1, 5 and 8:** run a local production build on loopback, pointed at the rehearsal database, with the same variables CI uses. Each process holds at most 5 connections, so 8 parallel shards will queue. Record p50, p95, p99, errors and pool wait. Local network delay inflates timings, so compare runs with each other and do not treat them as Vercel latency.
- **Extrapolate:** queries per crawl × crawlers × visits per day, against the measured time per query.

**Decision this must inform:** whether Production needs a rate limit, a short shared cache for the shards, or a cheap refusal of the bare URL. Caching would weaken the immediate-withdrawal rule, so that is an owner and architect choice.

## 5. Turning discovery on only in the rehearsal

The gate needs both exact values, `VERCEL_ENV` = `production` and `AUTHORED_SEO_ENABLED` = `true`. `[BRANCH]`

- `VERCEL_ENV` is set by Vercel. Do not set or override it. Deploy to the rehearsal project's own production environment so the value is real. Preview and custom environments report `preview`, so they cannot open the gate. `[VERCEL]`
- Set `AUTHORED_SEO_ENABLED` in the rehearsal project only, scoped to Production. Never use a team-shared variable.
- A variable change applies only to a **new** deployment.

| Deployment | Flag | Purpose |
|---|---|---|
| D0 | unset | Prove protection, app start-up, zero discovery SQL and the off cache control. Runs before 0034 |
| (database) | | Install 0034 and run the section 3 tests |
| D1 | `true` | The enabled tests |
| D2 | unset | Prove rollback |

**Old deployments stay live.** D1's own URL keeps discovery on after D2 ships. Delete D1 before running the down migration.

A Preview check is optional and may fail for an unrelated reason: the app refuses to start its database on a Preview with no Git branch name. `[BRANCH]`

## 6. Evidence to capture

Store in private custody. Redact connection strings, the bypass secret, cookies and account emails.

1. **Identity:** SHA, tree, deployment IDs, Neon project, branch and endpoint IDs, Postgres version, region. Use `/api/health` for the served commit. It says `local` if Vercel supplies no commit SHA, in which case use the deployment record.
2. **Gates:** Vercel's written answer, protection setting, signed-out denial for every hostname.
3. **Isolation:** every row of the proof table in section 1.
4. **Spend:** both billing pages showing the free plan, no card and $0, before and after. Usage after each fixture set.
5. **Migration:** hashes before and after, timings, lock waits, `55P03` results, catalogue definition hashes, ledger before and after.
6. **Cache:** raw headers per route, state and repeat, plus flip and withdrawal results.
7. **Load:** query counts against the predicted table, plans, percentiles, transfer per shard.
8. **Failure behaviour:** revoke one moderation read and stop the database in the rehearsal only. Expect 503 with `Retry-After: 60` on community feeds, 200 on the official sitemap and llms files, and no problem content in errors.
9. **Teardown:** deletion records, and the Production before and after comparison.

Vercel Hobby keeps runtime logs for 1 hour and Neon Free keeps metrics for 1 day, so export during the session. `[VERCEL] [NEON]`

**Not covered:** real Googlebot or Bingbot access, the Cloudflare 403 seen by Bing, Production lock times, and the Production ledger and recovery composition.

## 7. Stop list: owner approval needed

Each line is a separate approval. Approving one does not approve the next.

| # | Step |
|---|---|
| 1 | Contact Vercel about Hobby eligibility, as this describes the project to them |
| 2 | Create the Vercel account, the Neon organization, or any access token |
| 3 | Create the personal fork |
| 4 | Create the Vercel project and set All Deployments protection |
| 5 | Create the bypass secret |
| 6 | Create the Neon project, roles and grants |
| 7 | Load the synthetic data |
| 8 | Set any environment variable |
| 9 | Deploy D0 |
| 10 | Run 0034 up, and separately each down |
| 11 | Deploy D1 with discovery on |
| 12 | Run the concurrency tests, with agreed caps |
| 13 | Run the fault tests (revoked read, stopped database) |
| 14 | Deploy D2 and delete D1 |
| 15 | Delete the projects, fork, secrets and accounts |
| 16 | Anything involving a card, trial, plan change or option B |
| 17 | Anything touching Production, staging, `physcratic.com`, DNS, or main |

**Stop at once and report if:** any host answers signed out, any live hostname or credential appears, a card is requested, usage reaches 50% of an allowance, a hash differs, a migration outcome is unclear, or a `no-store` route returns HIT.

**Shutdown order:** flag off (D2), delete D1, 0034 down, export evidence, revoke the bypass secret, delete the Vercel project, delete the Neon project. Neon can recover deleted projects for a time, so deletion is not immediate erasure. The data is synthetic, so this is acceptable.

## 8. Open questions

1. Does Vercel accept this use on Hobby, and a second Hobby account? (G1)
2. Can All Deployments be set on Hobby before the first deployment? (G2)
3. Does the app connect through Neon's pooler? If not, use the direct address for the rehearsal and record that it differs from Production. Do not patch the candidate.
4. Do protection or the bypass header change `x-vercel-cache` results?
5. Which plans do the existing Vercel team and Neon organization use? This matters only for option B and was not checked.
6. Can a 400 MB repository build within Hobby's build limits?

## Sources

**Branch:** `ORGANIC_DISCOVERY_RUNBOOK.md`, `ORGANIC_DISCOVERY_PHASE_2B.md`, `ORGANIC_DISCOVERY_PHASE_5B.md`, `ORGANIC_DISCOVERY_RELEASE_RECONCILIATION.md`, `PRODUCTION_RUNTIME_ROLE.md`, the 0034 files, the discovery routes and libraries, `lib/db/index.ts`, `tests/authored-discovery.live.mts`, `ci.yml`.

**Neon, pages read:** [plans](https://neon.com/docs/introduction/plans), [spending limits](https://neon.com/docs/introduction/spending-limits), [connection pooling](https://neon.com/docs/connect/connection-pooling), [connection errors](https://neon.com/docs/connect/connection-errors), [compatibility](https://neon.com/docs/reference/compatibility), [pg_stat_statements](https://neon.com/docs/extensions/pg_stat_statements), [Vercel overview](https://neon.com/docs/guides/vercel-overview), [manual Vercel connection](https://neon.com/docs/guides/vercel-manual).

**Vercel, search results only, pages not opened:** [Hobby plan](https://vercel.com/docs/plans/hobby), [limits](https://vercel.com/docs/limits), [terms](https://vercel.com/legal/terms), [fair use](https://vercel.com/docs/limits/fair-use-guidelines), [Spend Management](https://vercel.com/docs/spend-management), [Deployment Protection](https://vercel.com/docs/deployment-protection), [protection pricing](https://vercel.com/docs/deployment-protection/usage-and-pricing), [the conflicting guide](https://examples.vercel.com/kb/guide/how-do-i-add-password-protection-to-my-vercel-deployment), [the user report](https://community.vercel.com/t/hobby-team-owner-blocked-from-changing-vercel-authentication-to-all-deployments/49714), [automation bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation), [CDN cache](https://vercel.com/docs/caching/cdn-cache), [system variables](https://vercel.com/docs/environment-variables/system-environment-variables), [CLI deploy](https://vercel.com/docs/cli/deploy), [external pipelines](https://vercel.com/docs/git/external-pipelines), [CLI project](https://vercel.com/docs/cli/project), [penetration testing](https://vercel.com/kb/guide/penetration-testing-on-vercel).
