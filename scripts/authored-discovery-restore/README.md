# Authored discovery fingerprint restore qualification

This disposable overlay verifies the historical restore manifest, copies its pinned inputs into a temporary directory and applies the compatibility patch there. The original package remains usable for its reviewed targets. The overlay retains the original network, database, synthetic subject, reviewer signature and custody guards.

Use PostgreSQL 18.7 and the repository's supported Node version. Run from the repository root.

```bash
runner=scripts/authored-discovery-restore/run.sh
bash "$runner" rehearse --post-0028 --install-0034-after
bash "$runner" rehearse --post-0034
bash "$runner" rehearse --post-0034 --lost-arm
bash "$runner" rehearse --post-0034 --lost-erase --post-checkpoint-file
bash "$runner" rehearse --post-0034 --post-erasure-checkpoint
```

For an independently reviewed synthetic case, use `bash "$runner" reconcile` with the original reconciler arguments. Version 3 retains all version 2 fields and signs `targetComposition: "0028+0034-authored-discovery-v1"` with `targetRevision: "0028"`. The composition is limited to the synthetic ledger with the verified 0018, 0026, 0027, 0028 and exact 0034 entries. The schema guard checks function and index definitions, role and relation ownership, index readiness and validity, and effective permissions. Historical approvals retain the original target restrictions. The signed composition is verified within the original fenced transaction before erasure.

The index holds SHA-256 equality keys and revision identifiers. Version 1 canonical bytes use UTF-8 JSON arrays and include the exact title, section titles, labels and answer modes, with block and span ordering and verbatim prose and math. Input and canonical bytes are bounded at 32 KiB each. Nonempty or missing attachments, unsupported versions and invalid canonical shapes return NULL. Fingerprinting is a lookup aid. A later reader must compare full canonical bytes and independently validate revision, publication pointer, moderation and SEO eligibility. UUID order is a tie-break. The derived key has the lifetime of its sealed revision.

Install in a reviewed transaction with the verified ledger entry. The ordinary index build backfills sealed revisions and serializes with writes. Measure the lock window before any hosted proposal. On retry verify the complete installed composition before treating the migration as applied. The down migration removes the index and its two functions. A future operator rollback must disable any separately reviewed reader integration first and review the ledger transition in the same transaction. Recloning or rebuilding an index never authorizes reopening a restored database.

No hosted rollout, runtime integration or new account deletion policy is part of this qualification. A composition with later account deletion, Forums or contest migrations requires its own review.
