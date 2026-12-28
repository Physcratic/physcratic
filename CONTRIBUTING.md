# Contributing to Physcratic

Physcratic is a physics problem site for olympiad students, and the code is open under the [GNU AGPL v3](LICENSE) (AGPL-3.0-only). Outside contributors are welcome. Small, focused pull requests get reviewed fastest.

Your contribution is licensed under the same terms as the rest of the code. The problems, solutions and other educational content follow the notices in [NOTICE.md](NOTICE.md), so do not paste in material you do not have the right to share.

This guide is for people and for AI tools alike. Claude Code also reads [CLAUDE.md](CLAUDE.md), which lists the same commands and conventions in short form.

## Before you start

1. Look for an open issue first. If there is none and the change is more than a small fix, open a feature request and wait for a reply, so you do not build something we cannot take.
2. Read [docs/engineering/PRODUCT_DECISIONS.md](docs/engineering/PRODUCT_DECISIONS.md). It lists the owner's current product requirements, and it wins over older plans in `docs/`.
3. Read [What not to touch](#what-not-to-touch) below. A few files are locked on purpose.

## Run the site locally

You need Node 22 and pnpm 10 (`corepack enable` gives you the right pnpm).

```bash
git clone https://github.com/<your-username>/physcratic.git
cd physcratic
pnpm install --frozen-lockfile
```

Create `.env.local` in the repo root. It is git-ignored, and every `.env*` file must stay out of commits. These two values are enough to start:

```bash
BETTER_AUTH_SECRET=any-long-random-string-of-32-or-more-characters
BETTER_AUTH_URL=http://localhost:3000
```

Then start the dev server and open <http://localhost:3000>.

```bash
pnpm dev
```

Without a database the home page loads. Sign in, sign up and anything saved to an account need PostgreSQL, and they fail with a connection error until you give them one. If your change touches accounts, saved attempts or Problem Studio, run a throwaway PostgreSQL (version 18) on your own machine, apply the files in `migrations/` in order plus `migrations/20261031_auth_rate_limit.sql`, and set `DATABASE_URL` to it in `.env.local`. Never point the app or the tests at a real database, and never use real credentials.

The database tests start their own disposable PostgreSQL, in Docker or from local PostgreSQL binaries:

```bash
pnpm test:db
```

## Run the tests

Run what matches your change, and let CI run the rest. The steps CI runs are in [.github/workflows/ci.yml](.github/workflows/ci.yml), which is the source of truth.

```bash
pnpm exec next typegen && pnpm exec tsc --noEmit
```

```bash
pnpm lint --max-warnings=0
```

```bash
pnpm test
```

`pnpm test` runs the unit tests in `lib/*.test.ts` and the component tests in `tests/*.test.ts`. To run one file:

```bash
pnpm exec tsx --conditions=react-server --test lib/<name>.test.ts
```

Pure logic gets a `node:test` file next to it in `lib/`.

For config, font or dependency changes, also run a production build. It needs network access for the fonts, and these values are only placeholders:

```bash
BETTER_AUTH_SECRET=ci-build-only-physcratic-synthetic-secret-0000000000000000 BETTER_AUTH_URL=http://localhost:3000 pnpm build
```

### Browser tests and the contrast sweep

The browser suites are the `tests/*.browser.mjs` files. They drive Chromium with Playwright against a local build, and the workflows in `.github/workflows/` show how CI installs Playwright and starts the server for each suite. Run the suites your change touches.

Every screen you change also has to pass the contrast and size sweep in both themes, signed in and as a guest. With a build running on port 3100 and Playwright installed:

```bash
BROWSER_TEST_ORIGIN=http://127.0.0.1:3100 SWEEP=1 node tests/solve-contrast.browser.mjs
```

The comment at the top of that file explains the signed in pass, which needs a throwaway database and a synthetic test user. If you cannot run the sweep, say so in the pull request and a maintainer will run it.

## Pull requests

1. Fork the repository and branch from the latest `main`. Run `git fetch origin` first. A branch more than a day behind `main` counts as old, so start a new one.
2. One change per pull request. Name the branch `claude/<topic>` for work done with Claude Code, or anything short and clear otherwise. Write commit messages in the conventional style, such as `feat:`, `fix:`, `docs:`, `ci:` or `chore:`.
3. Open the pull request as a draft. Fill in the [template](.github/pull_request_template.md) and attach screenshots for any UI change, at 375px wide and on desktop.
4. Merge `main` into your branch if it moves while you work, so CI runs on code that matches what will land.
5. CI must pass on the exact head commit. Push your fixes, wait for the new run and do not mark the pull request ready until it is green.
6. Mark the pull request ready for review when CI is green. A maintainer reviews it and merges it. Contributors do not merge their own pull requests, and nobody pushes to `main` directly.
7. For a change people can see, add a dated section at the top of [docs/engineering/BETA_READINESS.md](docs/engineering/BETA_READINESS.md). Newest entry first, and say what you checked and what you did not. Never put task notes in `WORK_STATUS.md`.

Reviews are direct and by hand, with the standard GitHub Actions for checks. Please do not add paid review services or review bots to the repository.

Merging to `main` does not deploy. Automatic Git deployments are switched off in `vercel.json` and in the Vercel project, and a maintainer deploys by hand. If a deployment ever appears after a merge, tell a maintainer, because automatic deployments may have been turned back on.

## What not to touch

Some files are locked, and some need a maintainer's approval first. If your change seems to need one, stop and open an issue instead.

**The pinned files in the four enforced manifests.** Four `PACKAGE_SHA256SUMS` files list a SHA-256 hash for every file in a reviewed release package, and CI fails if any file no longer matches:

| Manifest | CI checks it from |
| --- | --- |
| `scripts/activation/PACKAGE_SHA256SUMS` | the repo root |
| `scripts/runtime-role/PACKAGE_SHA256SUMS` | the repo root |
| `scripts/authoring-release/PACKAGE_SHA256SUMS` | inside `scripts/authoring-release` |
| `scripts/authoring-release-production/PACKAGE_SHA256SUMS` | inside `scripts/authoring-release-production` |

Besides the scripts, SQL and docs in those folders, the activation manifest also pins some app files, among them `components/community/account-settings.tsx`, `lib/community/profile-api.ts` and `.github/workflows/ci.yml`. Open the manifest to see the whole list, and check yours from the right folder:

```bash
sha256sum -c scripts/activation/PACKAGE_SHA256SUMS
```

Do not regenerate a hash to make a check pass. A change to a pinned file is a maintainer's decision, and the hash is updated in the same reviewed pull request. Other `PACKAGE_SHA256SUMS` files exist under `scripts/`, but no workflow checks them. Ask before editing anything they list too.

**Database structure.** `migrations/` and `lib/db/schema.ts`. A migration needs a maintainer's go-ahead and the next free number, so ask first. A change to `package.json` or `pnpm-lock.yaml` needs one line in the pull request saying what changed and why.

**Security code.** `lib/security/` (the content security policy and its report handling). Changes there are reviewed separately, so open an issue first.

**Anything outside the code.** Contributors never need Vercel, Neon, the auth, email or Blob settings, real databases, credentials or production data. Do not add environment variables or feature flags without a maintainer asking for one.

## Quality gates

- CI is green on the exact head.
- Your UI change is checked at phone widths, in a local build, in dark and light.
- The sweep above passes for every screen you changed.
- No new copy or design rule is broken. The tests in `lib/copy-rules.test.ts` catch most of them.

## Design rules

- Build UI from the `components/ui` primitives and the theme tokens (`bg-background`, `text-muted-foreground`, `border`). Do not hard-code colours.
- Dark is the default mode, and light has to work too. Appearance offers six colour themes, each in light and dark. Check yours in more than one.
- Keep the existing accessibility patterns: `role="status"` and `role="alert"` for live messages, `aria-label` on icon buttons, the skip link and a visible focus ring.
- Reuse existing patterns, and keep actions and copy simple. Add a control, setting or step only when it serves a clear need. [PRODUCT_DECISIONS.md](docs/engineering/PRODUCT_DECISIONS.md) says more.
- Text is IBM Plex Sans. The only mono is inside `code` and `kbd`.

### Size and contrast

Every page follows these rules, and `SWEEP=1 node tests/solve-contrast.browser.mjs` checks them at 375, 390, 768 and 1440 in light and dark:

- Text is 4.5:1 or better. Borders of inputs, buttons and other controls are 3:1 or better.
- Standalone links, buttons, inputs and disclosure summaries are at least 44px tall. Icon-only buttons are at least 44px wide too.
- One h1 per page, headings in order, and nothing scrolls sideways.

Exemption, coaching pages only (owner decision, 5 November 2026): a link inside a sentence is exempt from the 44px rule, and a decorative border on a card or container is exempt from the 3:1 rule. Standalone coaching links and controls, such as "See all" and the header and footer links, are not exempt, and a border that is the only cue for a control still needs 3:1. The sweep applies the exemption only to the coaching routes.

## Copy rules

For user-visible text:

- No em dashes, en dashes or semicolons. Use a full stop or a comma.
- Spelling: medallist, practise (the verb), honourable mention.
- No middle dot, bullet or similar glyph as a separator between words in user-visible text. Use spacing, a line break, separate styled spans or a comma.
- One typeface for interface text, IBM Plex Sans. Mono only inside code and kbd. No uppercase labels with wide letter spacing. Labels are sentence case.
- Say what the page does, in plain words. Headings are short, and an intro is one functional line at most. No slogans, no aphorisms and no two-part poetic lines.
- Banned words and phrases: elegant, worth (as in "worth solving"), journey, unlock, craft, seamless, effortless, next-level, delve, elevate, game-changer, dive into, look no further.
- `lib/copy-rules.test.ts` scans every string literal and piece of JSX text in `app/` and `components/` for all of the above, so a new one fails CI. It also fails on a `font-mono` class outside `code` and `kbd`, and on `uppercase` combined with a `tracking-[...]`, `tracking-wide`, `tracking-wider` or `tracking-widest` class. The Learn guides and `lib/coaching/content.ts` are reviewed separately.

## Problem titles

Applies to Arena problems and to the title field in Problem Studio:

- 2 to 5 words, in title case, IPhO style. Name the physics or the object.
- A pun is fine when it is still about the physics.
- No story words such as riddle, conspiracy, treaty or "that answered back". Do not hint at the answer.
- The Studio title field shows the same rule as its placeholder.

| Good | Why |
| --- | --- |
| Mind the Gap | Names the gap between the lens and the plate, and the pun is the physics |
| A GRIN and a Wiggle | Graded-index (GRIN) optics, and the rays wiggle |
| Bubbles in Contact | Names the object |
| The Moving Capacitor | Names the object and what it does |

| Not this | Why |
| --- | --- |
| The Bending Beam Riddle | Story word |
| The String That Answered Back | Story phrase |
| Deflection of a loaded beam | Too long, and reads as a sentence |

Before and after:

| Before | After |
| --- | --- |
| "Create something worth solving" / "Your next physics problem." / "Build the statement in small blocks. Keep the reasoning elegant and the answer keys private." | Title "Problem Studio" and one line: "Write a problem, add a solution, then publish." |
| "Less memorizing. More understanding." (dashboard subtitle) | "Today's problem, your rating and recommended practice." |

## Ratings and difficulty

- The four visible rating bands live in `lib/rating-bands.ts`: Beginner (0 to 800), Intermediate (801 to 1,800), Advanced (1,801 to 2,600) and Mastery (2,601+). What each feels like: Beginner is "Fundamental physics or first selection stage", Intermediate is "National finals level", Advanced is "IPhO level" and Mastery is "Hard IPhO, APhO and EuPhO problems". The underlying scale remains 0 to 4000, including Mastery above 3200. Retained band IDs are unchanged. The retired `fundamentals` filter preserves 0 to 199 and the older numeric filter IDs preserve their original ranges, without appearing as new choices.
- Picking a band in Problem Studio retains its existing preset (500, 1200, 2100 or 2800). Players still start at 1200. The library, badges, Studio and rating-help popover use the shared band definitions.
- A problem's rating shows the number and the band name as two separate parts with a small gap and no glyph between them, such as "2,250" and "Advanced". Its accessible name reads "Rating 2,250, Advanced". An author's estimate shows the same two parts, "~1,200" and "Intermediate (estimate)", and stays a plain number in the existing difficulty field. It never changes a rating, result or contest.
- Answers: a student writes `ln` for the natural log and `\log_{10}`, `log10` or `log_10` for base 10. A bare `log` is refused with one message, "Write ln for the natural log, or log₁₀ for base 10." This applies to student answers and to a new key written in Problem Studio. A key that was saved earlier keeps reading `log` as `ln`.


## Security problems

Report a security problem privately, not in a public issue. The preferred route is GitHub private vulnerability reporting, from the Security tab of the repository, once a maintainer has enabled it. Until then, or if the Security tab does not offer it, email [physcratic@gmail.com](mailto:physcratic@gmail.com). Say what you found and how to reproduce it.
