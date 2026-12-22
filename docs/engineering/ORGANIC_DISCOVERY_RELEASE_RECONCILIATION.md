# Organic Discovery release reconciliation

The local release review branch joins main `c0f396853f38e726b99c06cb0bfb88bdf01b6a2f` with accepted Phase 5B `6201d0d7085c09d955d4ea5363e3b0cb82a3d2a5`. PR [#488](https://github.com/Physcratic/physcratic/pull/488) is the only intervening main commit. The merge keeps both histories and requires no application conflict resolution. The successor adds exact-head CI, tests for the combined media and discovery contract, and a fix for two optional callback arguments in the existing sitemap tests that blocked standalone TypeScript checking.

Main adds no migration. Account deletion #344 still carries 0030, main already has 0031, and contest PRs #495 and #519 both carry 0032 and 0033. No reviewed open PR claims 0034. The accepted 0034 SQL and recovery inputs match their manifest. The separately approved Phase 5C inspection establishes which migrations and privileges are actually deployed. [Phase 5B qualification plan](ORGANIC_DISCOVERY_PHASE_5B.md)

## Media and publication

- The separate Studio card choice is sealed as a statement-image attachment on publish. The existing public revision JSON includes its media ID and approved alt text. The standard card library response exposes the derived thumbnail projection. The authored page excludes the card-only image from the visible statement. Authored metadata and structured data, community sitemap, AI continuation and topic discovery exclude its alt text, media ID and storage details. The v1 duplicate fingerprint keeps its existing statement-only scope.
- The thumbnail verifies the current published revision and ready sealed attachment, checks moderation, drops embedded metadata and serves WebP with `private, no-store`. The existing pre-moderation schema fallback still permits images when the restriction table is absent. A restriction read permission failure hides the thumbnail. With an author restriction, the reader can still return 200 with noindex while the thumbnail and discovery entry disappear. Withdrawal removes the reader, discovery entry and guest access to both image paths. Flight can return transport 200 after withdrawal with no restricted statement or card content.
- The generic public statement-media path serves the original bytes of a sealed attachment on a readable publication, including a card-only attachment. That path retains embedded file metadata and does not apply the thumbnail-only author restriction. Treat images selected for public cards as public originals. Review this exposure before release. An off-state rollback serving after any such publication must retain support for the #488 revision schema.

## Exact-head CI

The review-branch push event selects the candidate itself. Pull request jobs continue to check GitHub's pull request merge ref. Each CI job asserts its checkout against `GITHUB_SHA`, records the full commit and tree, and uses a read-only checkout token with credentials removed from Git configuration. The new exact-head job uses a production-mode Next.js build and disposable loopback PostgreSQL 18.7 with synthetic values for its enabled case.

The candidate and fetched main both specify `git.deploymentEnabled: false` in `vercel.json`. The reviewed GitHub Actions workflow does not invoke Vercel. Before branch publication, the owner must confirm the actual project still disables Git deployments and that no independent integration, workflow or deploy hook would deploy this ref. The owner must separately authorize publishing the review ref for CI. The package pins the exact hash and provides the commands.

## Release gates

Discovery remains default-off. All five guides remain unpublished. The recording remains blocked until the owner confirms suitability, any required participant permissions, anonymous embedded playback and editorial approval. The existing controls for Google sign-in, deletion, staff actions, discussions, contests and all other parked features remain in force.

Separately review the operator's deployed ledger, signed recovery composition and effective serving role. Approve and qualify 0034 installation, lock window and rollback against the actual predecessor. Qualify read failure, cache and withdrawal behavior, load and resource limits in the protected isolated hosted environment. Verify actual Google and Bing access separately. Activation, publication, merge and deployment retain their existing approvals. IndexNow remains outside this phase. [Phase 5B qualification plan](ORGANIC_DISCOVERY_PHASE_5B.md)
