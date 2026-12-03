# Disposable PostgreSQL erasure reconciliation

This tool replays a separately authorized erasure on one restored synthetic account. The supported target is a labelled, auto-removing PostgreSQL 18.7 Docker container on the local Unix socket with no network, published ports or external mounts. The account ID must start with `synthetic-`. The runner accepts no database URL.

## Run the rehearsal

From the repository root, with the repository dependencies installed and the `postgres:18.7-alpine` image already available locally:

```bash
bash scripts/account-deletion-restore/rehearse-local.sh
bash scripts/account-deletion-restore/rehearse-local.sh --post-0028 --lost-arm
bash scripts/account-deletion-restore/rehearse-local.sh --post-0028 --lost-erase
bash scripts/account-deletion-restore/rehearse-local.sh --post-0028 --lost-erase --post-checkpoint-file
bash scripts/account-deletion-restore/rehearse-local.sh --post-0028 --pre-0027-checkpoint --without-completions
bash scripts/account-deletion-restore/rehearse-local.sh --post-0028 --pre-0028-checkpoint
bash scripts/account-deletion-restore/rehearse-local.sh --post-0028 --post-erasure-checkpoint
```

The rehearsal installs the reviewed migrations on a synthetic source, dumps it, and restores the dump into a separate database. It uses the original eraser and a synthetic approval signed with a disposable reviewer key. The 0028 cases exercise loss of the primary encryption key, recovery from its separate copy, an armed checkpoint after loss of the arm response, a checkpoint before a committed erasure whose response is lost, a checkpoint before 0027 and without completions, an intermediate 0027 checkpoint that refuses replay until upgraded and fenced, and a checkpoint with a matching committed receipt. The post-checkpoint file case creates an unheld file absent from the restored database and requires an exact signed disposition. The 0028 cases also refuse a different hold generation at the same pathname. The lost-arm case verifies that the source still has the account and that only the adjudicated replay erases it on the restore.

Expected output:

```text
PASS approval, wrong target, concurrent session, drift, stale session and rollback refusal
PASS real dump/restore and normal-erasure parity, idempotency, other-account and ACL preservation, publication and held cleanup
```

The rehearsal removes its local dump, keys and container on exit. It uses ordinary session credentials only for the synthetic source control. The restore executor never receives a session token or password.

## Run with an independently reviewed synthetic case

Keep all application connections and object cleanup workers disconnected from the recovery target. The target must be a running container created using `--network none --rm --label io.physcratic.purpose=disposable-erasure-restore` and PostgreSQL started with `-c listen_addresses=''`. Restore the trusted synthetic dump into `physcratic_restore_test`. Its database and reviewed erasure routines must have the existing `restore_owner` role as owner. The local socket administrator is the trusted executor.

The independent reviewer records the deletion authorization, its external reference, the exact restored subject and the rights and cleanup disposition. Keep that record and the signing key outside the recovery target. The operator gets the reviewer public key fingerprint through a separate trusted channel. Use an authorized synthetic record for each subject. The rehearsal shows how to assemble the JSON fields:

- Use `version: 1` only for a legacy 0026 source and target. Use `version: 2` for any 0028 source, including a restore point from before 0028. `caseId` is a unique UUID. `deletionRecord` is an opaque reference to the independently recorded authorization. `approvedAt` and `expiresAt` are UTC ISO timestamps spanning at most 24 hours.
- `containerId` is the full 64-character Docker ID. `database` is `physcratic_restore_test`. `subjectId` and `subjectFingerprint` identify the exact restored account. The fingerprint is the lowercase SHA-256 of the PostgreSQL UTF-8 text representation of `jsonb_build_array(id, "createdAt")` with the session time zone set to UTC. Compare the restored identifiers to the independent record before signing.
- `publications` lists each problem and exact revision independently approved to remain public. Each entry has `problemId`, `revisionId` and the lowercase SHA-256 `digest` of the PostgreSQL UTF-8 text representation of `jsonb_build_array(rights_basis, review_reference)`. The restored decision must match. The normal eraser archives unlicensed and stale-revision publications and preserves immutable history. The tool never republishes an archived revision.
- `cleanup` lists the independently recorded pending cleanup obligations for this case. Each entry has `provider` (`author`, `profile` or `medal`), `pathname` and a boolean `held`. `held: true` requires the existing upload hold to survive. `held: false` makes no claim about an existing hold. The inventory may be empty only if there are no applicable obligations in the independent record.

For version 2, recover the exact encrypted case file and its key through independent custody. The reviewer verifies the exact subject, original target and approval and disposition references. A lost acknowledgement or absent or expired receipt leaves the source outcome uncertain. Include these fields in the signed approval:

- `databaseOid` is the integer OID of the reviewed target database in the isolated container. `targetRevision` is `"0026"` or `"0028"`. Verify the restored checkpoint and its provenance independently before signing. The tool checks the container, database, OID, installed version and subject fingerprint.
- `recoveryPermitEpoch` is the return value of `public.account_deletion_fence_restored_permits()` on the isolated 0028 target, or null for a 0026 target. The signed 0028 value must differ from the source epoch. Verify the fence before allowing service access. Keep a 0026 target isolated until the reviewed migrations and fence can be installed. The adapter refuses an intermediate 0027 target until 0028 is installed and a fresh fence is recorded. Legacy 0027 source intents lack the new custody proof and require separate independent reconciliation.
- `sourceAuthorization` includes the original `caseId`, encrypted file `intentSha256`, `outcome`, `evidenceRef` and `decision`. For `receipt-confirmed`, reference the original confirmation and sign `reconcile-confirmed`. For `arming-unknown` or `execution-unknown`, cite the independent adjudication and sign `adjudicated-reapply` only if the exact-subject erasure is independently authorized. This decision permits reconciliation of the recovered copy. It does not change what is known about the original outcome. Conflicting or revoked authorization in the checkpoint requires review before replay.
- `tallyReferences` covers the verified source and restored submission IDs, including the encrypted record's unawarded submissions. Match submissions independently and carry their recorded dispositions forward. A missing Tally ID or an unreviewed restored pending job stops reconciliation.
- `sourceFiles` lists each exact `provider` and `pathname` from the recovered encrypted case once, with an explicit `disposition` and opaque `evidenceRef`. Use `restore-outbox` for a path with a matching pending or leased job on this case's receipt and a consistent `cleanup` entry. Use `retained-revision` for a reviewed immutable revision dependency still present on the restore. For an unheld path absent from the restored registries and pending outbox, use `external-pending` with a reference to the independently recoverable obligation, or `external-resolved` with a reference to independently verified terminal evidence. For `external-pending`, record the assigned operator, status and follow-up in the restricted case record. Keep that record and the signed approval outside the restored database. A pathname, checkpoint absence or early provider acknowledgement alone cannot establish terminal cleanup. The runner checks the exact set and the restored state. The reviewer attests the external evidence before signing.
- Each source upload reservation must match the exact generation in the restored database. A missing, changed or new hold at a source pathname stops reconciliation. Use separately reviewed recovery if the checkpoint lacks the exact held obligation. Keep traffic, service credentials and cleanup workers fenced until independent reconciliation approves reopening.

The reviewer signs the exact JSON bytes. The signature is a detached binary Ed25519 signature. Retain the same bytes for transparent retries.

```bash
openssl pkeyutl -sign -rawin -inkey reviewer.key -in approval.json -out approval.sig
```

The operator runs the following with the independently obtained `TRUSTED_KEY_SHA256` and the full `CONTAINER_ID`:

```bash
node scripts/account-deletion-restore/reconcile-local.mjs \
  "$CONTAINER_ID" approval.json approval.sig reviewer.pub "$TRUSTED_KEY_SHA256" case.enc recovered-case.key
```

For version 1 omit the final two arguments. Expect `RECONCILED` after commit. A post-erasure 0028 checkpoint with the matching source receipt and disposition returns `ALREADY_RECONCILED` without inserting another receipt. A replay of the **same active signed file** yields `ALREADY_RECONCILED` while the matching existing receipt and signed obligations remain. A refusal exits with status 1. After a lost acknowledgement, check the isolated target and retry the same signed bytes before expiry. An expired or missing receipt cannot stand in for evidence of erasure.

## Transaction and limits

The runner verifies the installed 0018 and 0026 ledger entries and, for a 0028 target, both exact 0027 and 0028 ledger entries and the hardened authorization routines. It pins the eraser, companion routines and relevant trigger definitions. It compares the account deletion foreign-key graph and its enabled internal triggers with the canonical fixture, including transitive cascades and anonymization. 0019 and 0025 are compared separately when their tables exist. A missing or disabled path stops the transaction before the runner executes erasure.

The transaction locks the subject and uses a temporary security-invoker eraser after validating independent approval. On 0028 it first pins the live eraser and verifies that normalizing the live-only gate yields the exact reviewed 0026 eraser definition. No live request is armed, and no user credential is instantiated. It removes the temporary routine before commit. Account, session and credential checks after erasure run inside the transaction. The approved policy and existing mixed-evidence adjudications still apply. The original routine, privileges and migration ledger remain intact.

A signed pending outbox job missing after replay, a conflicting source file disposition, a changed publication-rights decision, or a stale evidence approval stops the transaction. A successful database replay leaves independently recorded external obligations in their reviewed state. Keep an unreconciled recovery target isolated. This tooling qualifies synthetic PostgreSQL reconciliation only. Provider cleanup, backup retention, and authorization for any live recovery remain outside its scope.

## Version 3 synthetic approval on an exact 0030 target

Use `--post-0030 --lost-erase --post-checkpoint-file` for an automatic ciphertext and an uncertain source commit. Use `--post-0030 --legacy-record --lost-arm` for a prior manual v2 record restored on 0030. Use `--post-0030 --post-erasure-checkpoint` to verify receipt-first settlement after a lost response. All use the original local Docker target, socket-only network guard and signature checks. The old v1/v2 approval formats and their permitted 0026/0028 targets remain valid.

A v3 approval pins 0030 and adds `targetEvidenceSha256` and `tallySearchRef`. Derive the target fingerprint as the isolated restore owner in UTC with `account_deletion_standing_digest(subject)`. Independently review the current target snapshot, including approved case evidence, public revision rights, local cleanup inventory and the external Tally search. Record every applicable exact submission ID. A source account contact without the verification flag is a search hint. Independently verify a match before disposing of a submission.

The signed `sourceAuthorization` adds `format` and `historyRef`. For `manual-v2`, use the existing ciphertext and recovered 32-byte key. For `automatic-v2`, it also pins the stable `source` and private `versionRef`. Use the exact acknowledged ciphertext and one independently recovered PEM private key. For an uncertain attempt, independently verify the provider version, all superseded or uncertain generations and the source evidence, then sign an explicit `adjudicated-reapply` decision. A missing receipt cannot establish that no erasure occurred. `historyRef` points to that private ledger of applicable generations and their independent dispositions. The signed `priorRecords` array lists every applicable earlier automatic envelope, with exact hash, case, provider version and one signed decision per earlier path. Place each recovered ciphertext next to the primary record as `<digest>.enc`. Use the primary PEM key for older artifacts where possible. For an earlier key generation, place the recovered `<digest>.pem` in that private directory. The reconciler requires a `sourceFiles` disposition for the union of carried paths. A held prior generation may be signed as `superseded-generation` only with independently verified terminal evidence and a matching current path of a different generation. The reviewer must prove completeness by enumerating the external custody history before signing, including receipts and any earlier manual records.

Every path in the selected source envelope must have exactly one disposition. The reconciliation checks restored jobs and exact hold generations. A post-checkpoint held path with no target copy may be marked `external-held` only with a separately retained exact generation and verified external tracking reference. That state carries an unresolved obligation, never terminal clearance. Track post-checkpoint unheld paths as separately reviewed `external-pending` or `external-resolved`. Never label a held generation as resolved or use an external disposition to skip a restored object. The runner preserves the signed evidence and prints a database reconciliation result only. It neither completes external cleanup nor authorizes reopening.
