# Physcratic — notes for Claude Code

## Working rules

Read `docs/engineering/PRODUCT_DECISIONS.md` before implementation and update it when the owner changes a product requirement. Current owner decisions supersede conflicting historical plans. Security invariants and Production approval boundaries still apply.
- Main requires a pull request. Push a branch and merge reviewed changes only after GitHub CI passes on the exact head. Never push directly to main.
- Use direct code review, focused local tests and standard GitHub Actions. Never invoke Daybreak, external review agents or paid review services.
- Production database mutations, deployments, purchases, plan changes and seat changes require explicit owner approval.
- Never run a build, dev server or tests in the main checkout. It has .env.local. Always use a clean worktree.
- Never touch the Vercel, Neon, auth, email or Blob settings, any real database, `lib/db/schema.ts`, `migrations/` or `.env` files without explicit approval for that task.
- Copy rules: no em dashes, en dashes or semicolons. Casual is fine. No aphorisms or slogans. CONTRIBUTING.md has the full list.
- No middle dot, bullet or similar glyph as a separator between words in user-visible text. Use spacing, a line break, separate styled spans or a comma.
- One typeface for interface text, IBM Plex Sans. Mono only inside code and kbd. No uppercase labels with wide letter spacing. Labels are sentence case.
- Every screen passes the sweep: `SWEEP=1 node tests/solve-contrast.browser.mjs`, signed in and guest.

Next.js 15.5 App Router, TypeScript, Tailwind, shadcn/ui (components/ui), Better Auth, Drizzle + Postgres, deployed on Vercel. Package manager: pnpm. Node 22.

Read CONTRIBUTING.md before starting.
- Automatic Git deployments are disabled in `vercel.json` and the Vercel project setting. A merge to main does not deploy. The owner redeploys by hand from main's latest commit. Require exact-head CI and explicit owner merge approval. Production deployment, promotion or rollback requires separate explicit owner approval. Flags, environment variables and provider settings also require explicit owner approval. If a deployment appears after a merge, stop and tell the owner because automatic deployment may have been turned back on. No provider setting change is authorized by this documentation.

## Commands
- Unit tests: `pnpm test` (node:test via tsx over lib/*.test.ts). One file: `pnpm exec tsx --conditions=react-server --test lib/<name>.test.ts`
- Typecheck and CI steps: `.github/workflows/ci.yml` is the source of truth.
- Run the browser suites a task names, plus the sweep.

Codex may be working in lib/security/**, next.config.ts and the community moderation and medal routes. Check git log before editing those.

## Token hygiene
- Never open, cat or grep inside public/corpus/**, public/ipho/** or lib/corpus/translations/** unless the task names a file there. They are large generated data.
- Read the files the task names first; widen only when needed. No subagents unless asked.

## Conventions
- UI: compose components/ui primitives and theme tokens (bg-background, text-muted-foreground, border). Dark is the default theme; check light too.
- Keep the existing a11y patterns: role="status"/"alert", aria-labels on icon buttons, the skip link, visible focus.
- Pure logic gets a node:test file next to it in lib/.
- Branches: claude/<topic>, then open a PR into main (see Working rules). Commits: conventional (feat:, fix:, ci:, docs:, chore:).
- Record each finished task as a dated section in docs/engineering/BETA_READINESS.md, never in WORK_STATUS.md.
