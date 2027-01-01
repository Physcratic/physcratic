# Smoke tests and deploy alerts

## What runs and when

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/smoke.yml` | Vercel's `repository_dispatch` events `vercel.deployment.success` and `vercel.deployment.ready`, or a manual run | Runs `scripts/smoke.mjs` against the deployment URL and posts a commit status named "Smoke tests" on the deployed commit, so it shows on the PR. |
| `.github/workflows/deploy-watch.yml` | Vercel's `vercel.deployment.promoted` dispatch | For the Production project, verifies that `https://physcratic.com/api/health` reports the promoted commit and that the commit is on `main`. It closes legacy `deploy-blocked` issues for that commit and its ancestors. |

Both workflows run from the default branch, so edits to them only take effect once merged. Neither is a required check.

### Which deployments

Vercel does not create GitHub deployments for this repository, so there are no `deployment_status` events. Vercel's GitHub integration sends `repository_dispatch` events instead (schema: `github.com/vercel/repository-dispatch`, `packages/repository-dispatch/src/data`). `smoke.yml` listens for two of them: `vercel.deployment.success` (built and promoted to production) and `vercel.deployment.ready` (built, not promoted, which is how previews arrive). A production deployment can send both, so each type only counts for its own environment: `ready` when `client_payload.environment` is `preview`, `success` when it is `production`. One deployment starts one run. It reads these `client_payload` fields:

| Field | Used for |
| --- | --- |
| `client_payload.project.name` | Only `financial-dashboard` runs. `physcratic-integration` is ignored. |
| `client_payload.environment` | `production` runs the production checks. Anything else is a preview. |
| `client_payload.git.ref` | A ref that starts with `codex/` is skipped (below). |
| `client_payload.git.sha` | The commit that gets the "Smoke tests" status. A `repository_dispatch` run itself checks out the latest commit on `main`. |
| `client_payload.url` | The base URL to test. `https://` is added when it is missing. |

The payload's host must be a `*.vercel.app` host or `physcratic.com`, because anyone with write access can send a `repository_dispatch` and the bypass secret goes to the host. Anything else fails the "Work out what to test" step.

**Previews of `codex/` branches are skipped** (`client_payload.git.ref` starts with `codex/`). Those previews use the staging database, and the authoring team requires CI to stay isolated from it, so the smoke tests must not send requests to them. The run logs "Skipped: codex branch preview" and posts no "Smoke tests" status for that commit. A manual run ("Run it by hand on a preview") is still allowed, because someone chose that URL.

### Preview deployments and the bypass secret

Deployments on `*.vercel.app` URLs sit behind Vercel Deployment Protection, previews and the production deployment's own URL alike (the project protects everything except custom domains). The repository secret `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel, Project Settings, Deployment Protection, Protection Bypass for Automation) is sent as the `x-vercel-protection-bypass` header. A run against a `vercel.app` URL without it fails with a message saying so. A manual run against `physcratic.com` needs no secret.

### How to confirm it works on the next deploy

1. Open an owner-authorized manual deployment in the existing Vercel project. Check its source commit, target and state in the Vercel deployment card.
2. Once a deployment for an eligible ref is ready or promoted, look for the `repository_dispatch` run in GitHub Actions under **Smoke tests**. The run publishes the check summary and a status for the deployed commit. A `codex/` Preview skips the dispatched checks.
3. If Vercel reports a successful deployment but no run appears, check the Git integration and event delivery. If necessary, run the smoke workflow by hand against the approved live URL.
4. If a manual deployment fails, inspect the failed deployment in Vercel and obtain approval before any retry. After an ordinary merge, main can be ahead of the serving deployment by design.

Vercel's promotion dispatch identifies the Production project by ID and supplies the promoted commit SHA. Cleanup checks that commit against main and the version on the canonical public health route. It leaves issues open for a ready build, a successful commit status, a Preview event, an unrelated project, or a delayed event whose commit is no longer live. If the canonical health route cannot be verified, check the live alias and rerun cleanup after it serves the expected commit. [Vercel dispatch types](https://github.com/vercel/repository-dispatch/tree/bad8e8a0bbca4c5f5fa22483d080cb71ee5aad11/packages/repository-dispatch#events)

## Checks

Each prints one `PASS`, `FAIL` or `SKIP` line. Any `FAIL` makes the script exit 1.

- `/` answers 200 and has a `<title>` inside `<head>`
- `/dashboard` redirects to `/` with 307, or answers 200 on a deployment from before that change
- `/dashboard/problems/incline` answers 200 and its `<head>` has a title, a canonical link and `og:image`
- `/coaching` answers 200
- `/learn` answers 200 and its `<head>` has a title and a canonical link. Any JSON-LD on it must parse
- The first guide that `/learn` links to answers 200, its `<head>` has a title and a canonical link, and it has at least one JSON-LD block, and every block parses
- `/coaching/consultation` and `/coaching/become-a-tutor` answer 200, and each links to `https://tally.so/`
- `/sign-in` answers 200 in production. It is a SKIP on a preview, where the sign-in page can need setup the preview lacks
- `/this-page-does-not-exist` answers 404 and contains "Page not found"
- `/sitemap.xml` answers 200 with an xml content type, no raw `&` outside an entity, at least 20 `<loc>` entries, all starting with `https://physcratic.com`
- `/robots.txt`: preview contains `Disallow: /`. Production contains `Sitemap: https://physcratic.com/sitemap.xml` and no bare `Disallow: /` line
- `/llms.txt` answers 200 and is under 5 KB
- `/manifest.webmanifest` is JSON with a `name`
- `/opengraph-image` answers 200 as `image/png`
- `/api/health` answers 200 with `ok: true`. A 404 is a SKIP ("arrives in Batch 7")

Redirects are not followed (except the one allowed for `/`), so a redirect shows up as a failure. Requests send the User-Agent `PhyscraticSmoke/1.0 (+https://physcratic.com)`. `next.config.ts` sets `htmlLimitedBots` to match every User-Agent, so metadata is always rendered into `<head>`. Override the User-Agent with `SMOKE_USER_AGENT`.

## Run it locally

```bash
SMOKE_ENV=production node scripts/smoke.mjs https://physcratic.com
```

For a preview, set `SMOKE_ENV=preview` and `VERCEL_AUTOMATION_BYPASS_SECRET`.

## Run it by hand on a preview

GitHub, Actions, "Smoke tests", Run workflow. Choose the branch `main`, paste the preview URL into `base_url`, leave `env` as `preview`, and press Run workflow. Manual runs write the results to the step summary and post no commit status.

## Add a check

In `scripts/smoke.mjs`, add an object to the `checks` array:

```js
{
  name: '/path',
  async run() {
    const res = await get('/path')
    expectStatus(res, 200)
    if (!res.text.includes('something')) fail('missing something')
    return '200 with something' // the PASS detail
  },
},
```

Throw with `fail(...)` to fail, or `throw new Skip('reason')` to skip. Update the list above.
