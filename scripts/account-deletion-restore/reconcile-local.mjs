import { createHash, createPrivateKey, createPublicKey, verify } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { readCaseRecord } from '../account-deletion-authorization/case-record.mjs';
import { recoverAutomaticCase } from '../account-deletion-authorization/automatic-custody.mjs';

const database = 'physcratic_restore_test';
const hex = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const reference = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;
const providers = {
  author: /^(author-media|solution-evidence)\/[A-Za-z0-9/_.-]+$/,
  profile: /^community-profile-media\/[a-f0-9-]{36}\.webp$/,
  medal: /^community-medal-proof\/[a-f0-9-]{36}\.pdf$/,
};
const errors = [
  'Restore database is not isolated',
  'Installed erasure revision is not reviewed',
  'Account erasure foreign keys differ from the reviewed fixture',
  'Erasure authorization is outside its approved window',
  'Authorized restored account does not match',
  'Existing reconciliation receipt conflicts with restored account',
  'Restored authorization differs from independent approval',
  'Restored mixed evidence differs from independent approval',
  'Restored permit fence is missing or differs from approval',
  'Continuing publication rights differ from independent approval',
  'Expected cleanup obligation or upload hold is absent',
  'Restored upload hold differs from the source generation',
  'Source file disposition differs from restored state',
  'Operator-approved deletion policy is missing',
  'Mixed evidence requires adjudication',
  'Evidence changed during review',
  'Evidence review changed',
  'Erasure did not commit the expected database state',
  'canceling statement due to lock timeout',
  'canceling statement due to statement timeout',
];

function requireCondition(ok, message) {
  if (!ok) throw new Error(message);
}

function readBounded(path, limit) {
  const info = statSync(path);
  requireCondition(info.isFile() && info.size <= limit, 'Invalid approval file');
  const bytes = readFileSync(path);
  requireCondition(bytes.length <= limit, 'Invalid approval file');
  return bytes;
}

function shape(object, keys) {
  return object && typeof object === 'object' && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

function matches(pattern, value) {
  return typeof value === 'string' && pattern.exec(value)?.[0] === value;
}

function registeredPath(file) {
  return typeof file?.provider === 'string' && Object.hasOwn(providers, file.provider)
    && matches(providers[file.provider], file.pathname) && file.pathname.length <= 512 && !file.pathname.includes('..');
}

function pathKey({ provider, pathname }) {
  return `${provider}:${pathname}`;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sourcePaths(intent) {
  const paths = intent.scope?.paths;
  requireCondition(Array.isArray(paths) && paths.length <= 1000 && paths.every(p => registeredPath(p)
    && typeof p.held === 'boolean' && typeof p.revision_dependency === 'boolean'
    && (p.held ? matches(hex, p.hold_sha256) : p.hold_sha256 === null))
    && new Set(paths.map(pathKey)).size === paths.length, 'Invalid source pathname inventory');
  return paths;
}

function readAutomaticIntent(intentPath, keyPath, digest) {
  const keyBytes = readBounded(keyPath, 16_384);
  try {
    return recoverAutomaticCase(readBounded(intentPath, 1024 * 1024), digest, createPrivateKey(keyBytes));
  } catch {
    throw new Error('Automatic custody record or recovered key could not be verified');
  } finally {
    keyBytes.fill(0);
  }
}

function reconcilePriorRecords(a, intent, intentPath, caseKeyPath, paths) {
  requireCondition(Array.isArray(a.priorRecords) && a.priorRecords.length <= 16
    && a.priorRecords.every(record => shape(record, ['caseId','intentSha256','versionRef','paths'])
      && matches(uuid, record.caseId) && matches(hex, record.intentSha256)
      && record.intentSha256 !== a.sourceAuthorization.intentSha256 && matches(reference, record.versionRef))
    && new Set(a.priorRecords.map(r => r.intentSha256)).size === a.priorRecords.length,
  'Invalid independently reviewed prior custody inventory');
  const selected = new Map(paths.map(p => [pathKey(p), p]));
  const carried = new Map(selected);
  for (const record of a.priorRecords) {
    const previous = join(dirname(intentPath), record.intentSha256);
    const priorKey = existsSync(previous + '.pem') ? previous + '.pem' : caseKeyPath;
    const old = readAutomaticIntent(previous + '.enc', priorKey, record.intentSha256);
    requireCondition(old.kind === 'physcratic-automatic-erasure-v2' && old.source === a.sourceAuthorization.source
      && old.caseId === record.caseId && old.subject === a.subjectId && old.scope?.subjectFingerprint === a.subjectFingerprint
      && matches(uuid, old.scope.automaticGeneration) && matches(hex, old.scopeSha256)
      && matches(uuid, old.scope.permitEpoch) && old.scope.permitEpoch !== a.recoveryPermitEpoch
      && Array.isArray(old.scope.tallyReferences) && old.scope.tallyReferences.every(id => a.tallyReferences.includes(id))
      && Number.isFinite(Date.parse(old.recordedUtc)) && Date.parse(old.recordedUtc) <= Date.parse(intent.recordedUtc),
    'Prior custody record and signed approval differ');
    const prior = sourcePaths(old);
    requireCondition(Array.isArray(record.paths) && record.paths.length === prior.length
      && record.paths.every(p => shape(p, ['provider','pathname','decision','evidenceRef'])
        && registeredPath(p) && matches(reference,p.evidenceRef) && ['carry-forward','superseded-generation'].includes(p.decision))
      && new Set(record.paths.map(pathKey)).size === prior.length,
    'Signed dispositions must cover every prior pathname exactly once');
    const decisions = new Map(record.paths.map(p => [pathKey(p), p]));
    for (const priorPath of prior) {
      const key = pathKey(priorPath);
      const decision = decisions.get(key);
      requireCondition(decision, 'Signed dispositions must cover every prior pathname exactly once');
      const current = selected.get(key);
      if (decision.decision === 'superseded-generation') {
        requireCondition(current && current.hold_sha256 !== priorPath.hold_sha256 && priorPath.held,
          'Prior upload generation requires separate review');
      } else {
        const existing = carried.get(key);
        requireCondition(!existing || existing.hold_sha256 === priorPath.hold_sha256,
          'Prior upload generation requires separate review');
        if (!existing) carried.set(key, priorPath);
      }
    }
  }
  return [...carried.values()];
}

function localDocker(args, input) {
  const env = { PATH: process.env.PATH };
  return spawnSync('docker', ['--host=unix:///var/run/docker.sock', ...args], {
    env, input, timeout: 45_000, maxBuffer: 128 * 1024, encoding: 'utf8',
  });
}

function main() {
  const [containerId, approvalPath, signaturePath, publicKeyPath, trustedKeyDigest, intentPath, caseKeyPath] = process.argv.slice(2);
  requireCondition([7, 9].includes(process.argv.length) && matches(hex, containerId) && matches(hex, trustedKeyDigest),
    'Usage: node reconcile-local.mjs CONTAINER_ID APPROVAL.json APPROVAL.sig REVIEWER.pub TRUSTED_KEY_SHA256 [ENCRYPTED_INTENT RECOVERED_CASE_KEY]');
  const publicKey = readBounded(publicKeyPath, 4096);
  requireCondition(sha256(publicKey) === trustedKeyDigest, 'Reviewer public key fingerprint mismatch');
  const key = createPublicKey(publicKey);
  const bytes = readBounded(approvalPath, 128 * 1024);
  const signature = readBounded(signaturePath, 64);
  requireCondition(key.asymmetricKeyType === 'ed25519' && signature.length === 64
    && verify(null, bytes, key, signature), 'Independent approval signature is invalid');
  const a = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const baseKeys = ['version', 'caseId', 'deletionRecord', 'approvedAt', 'expiresAt', 'containerId',
    'database', 'subjectId', 'subjectFingerprint', 'publications', 'cleanup'];
  const legacy = a?.version === 1;
  const v3 = a?.version === 3;
  const targetKeys = [...baseKeys, 'databaseOid', 'targetRevision', 'recoveryPermitEpoch', 'sourceAuthorization', 'tallyReferences', 'sourceFiles'];
  const v3Keys = [...targetKeys, 'targetEvidenceSha256', 'tallySearchRef', 'priorRecords'];
  requireCondition((legacy ? !intentPath && shape(a, baseKeys) : !!intentPath && !!caseKeyPath
    && (v3 ? shape(a, v3Keys) : a?.version === 2 && shape(a, targetKeys)))
    && matches(uuid, a.caseId)
    && matches(reference, a.deletionRecord)
    && matches(/^synthetic-[A-Za-z0-9-]{1,100}$/, a.subjectId) && matches(hex, a.subjectFingerprint)
    && a.containerId === containerId && a.database === database, 'Approval does not match the disposable target or schema');
  const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
  const start = Date.parse(a.approvedAt);
  const end = Date.parse(a.expiresAt);
  const now = Date.now();
  requireCondition(matches(utc, a.approvedAt) && matches(utc, a.expiresAt)
    && start <= now && now < end && end - start <= 86_400_000, 'Erasure authorization is outside its approved window');
  requireCondition(Array.isArray(a.publications) && a.publications.length <= 1000
    && a.publications.every(p => shape(p, ['problemId', 'revisionId', 'digest']) && matches(uuid, p.problemId)
      && matches(uuid, p.revisionId) && matches(hex, p.digest))
    && new Set(a.publications.map(p => p.problemId)).size === a.publications.length,
  'Invalid publication approval inventory');
  requireCondition(Array.isArray(a.cleanup) && a.cleanup.length <= 1000
    && a.cleanup.every(o => shape(o, ['provider', 'pathname', 'held']) && registeredPath(o) && typeof o.held === 'boolean')
    && new Set(a.cleanup.map(pathKey)).size === a.cleanup.length,
  'Invalid cleanup approval inventory');

  if (!legacy) {
    const provenance = a.sourceAuthorization;
    const automatic = v3 && provenance?.format === 'automatic-v2';
    const provenanceKeys = ['caseId', 'intentSha256', 'outcome', 'evidenceRef', 'decision'];
    const formatKeys = v3 ? [...provenanceKeys, 'format', 'historyRef'] : provenanceKeys;
    requireCondition(Number.isInteger(a.databaseOid) && a.databaseOid > 0 && a.databaseOid <= 4294967295
      && (v3 ? a.targetRevision === '0030' && matches(hex, a.targetEvidenceSha256)
        && matches(reference, a.tallySearchRef) && matches(reference, provenance?.historyRef)
        && (automatic ? matches(reference, provenance.source) && matches(reference, provenance.versionRef) : provenance?.format === 'manual-v2')
        : ['0026', '0028'].includes(a.targetRevision))
      && (a.targetRevision === '0026' ? a.recoveryPermitEpoch === null : matches(uuid, a.recoveryPermitEpoch))
      && Array.isArray(a.tallyReferences) && a.tallyReferences.length <= 1000
      && a.tallyReferences.every(id => matches(/^[A-Za-z0-9_-]{1,100}$/, id))
      && new Set(a.tallyReferences).size === a.tallyReferences.length
      && shape(provenance, automatic ? [...formatKeys, 'source', 'versionRef'] : formatKeys) && matches(uuid, provenance.caseId)
      && provenance.caseId !== a.caseId && matches(hex, provenance.intentSha256)
      && ['receipt-confirmed', 'arming-unknown', 'execution-unknown'].includes(provenance.outcome)
      && matches(reference, provenance.evidenceRef)
      && provenance.decision === (provenance.outcome === 'receipt-confirmed' ? 'reconcile-confirmed' : 'adjudicated-reapply'),
    'Invalid source authorization or target binding');
    let intent;
    if (automatic) intent = readAutomaticIntent(intentPath, caseKeyPath, provenance.intentSha256);
    else intent = readCaseRecord(intentPath, caseKeyPath, provenance.intentSha256);
    const verifiedException = intent.scope?.exceptionAuthoritySha256;
    const automaticBinding = !automatic || (
      intent.kind === 'physcratic-automatic-erasure-v2' && intent.source === provenance.source
      && typeof intent.accountEmailVerified === 'boolean' && typeof intent.tallyContact === 'string'
      && intent.accountEmailVerified === intent.scope?.accountEmailVerified
      && sha256(intent.tallyContact) === intent.scope?.emailSha256
      && intent.scope.standingPolicy === 'standing-v1' && matches(hex, intent.scope.standingEvidenceSha256)
      && matches(uuid, intent.scope.automaticGeneration)
      && (verifiedException === undefined ? intent.accountEmailVerified === true
        : matches(hex, verifiedException) && intent.exceptionAuthority?.subject === a.subjectId
          && intent.exceptionAuthority.subjectFingerprint === a.subjectFingerprint
          && intent.exceptionAuthority.emailSha256 === intent.scope.emailSha256
          && typeof intent.reviewer === 'string' && intent.reviewer !== a.subjectId)
    );
    requireCondition(intent.caseId === provenance.caseId
      && intent.subject === a.subjectId && matches(hex, intent.scopeSha256)
      && intent.scope.subjectFingerprint === a.subjectFingerprint
      && matches(uuid, intent.scope.permitEpoch) && intent.scope.permitEpoch !== a.recoveryPermitEpoch
      && automaticBinding && Array.isArray(intent.scope.publications) && intent.scope.publications.length <= 1000
      && intent.scope.publications.every(p => matches(uuid, p?.id))
      && (automatic
        ? Array.isArray(intent.scope.tallyReferences) && intent.scope.tallyReferences.every(id => a.tallyReferences.includes(id))
        : intent.tallyReview.submissions.every(s => a.tallyReferences.includes(s.id))
          && [intent.authorizationRef, intent.dispositionRef, intent.custodyRef].every(v => typeof v === 'string' && v.trim().length > 0 && v.length <= 256))
      && Number.isFinite(Date.parse(intent.recordedUtc)) && Date.parse(intent.recordedUtc) <= start
      && Date.parse(intent.expiresUtc) > Date.parse(intent.recordedUtc)
      && Date.parse(intent.expiresUtc) - Date.parse(intent.recordedUtc) <= 86_400_000,
    'External arm intent and signed approval differ');
    const currentPaths = sourcePaths(intent);
    const paths = automatic ? reconcilePriorRecords(a,intent,intentPath,caseKeyPath,currentPaths) : currentPaths;
    requireCondition(!v3 || Array.isArray(a.priorRecords) && (automatic || a.priorRecords.length === 0),
      'Invalid independently reviewed prior custody inventory');
    requireCondition(Array.isArray(a.sourceFiles) && a.sourceFiles.length === paths.length
      && a.sourceFiles.every(f => shape(f, ['provider', 'pathname', 'disposition', 'evidenceRef'])
        && registeredPath(f) && matches(reference, f.evidenceRef)
        && (['restore-outbox', 'retained-revision', 'external-pending', 'external-resolved'].includes(f.disposition)
          || (v3 && f.disposition === 'external-held')))
      && new Set(a.sourceFiles.map(pathKey)).size === a.sourceFiles.length,
    'Signed dispositions must cover every source pathname exactly once');
    const sourceFiles = new Map(a.sourceFiles.map(f => [pathKey(f), f]));
    const cleanup = new Map(a.cleanup.map(f => [pathKey(f), f]));
    a.verifiedSourceFiles = paths.map(p => {
      const file = sourceFiles.get(pathKey(p));
      requireCondition(file, 'Signed dispositions must cover every source pathname exactly once');
      const job = cleanup.get(pathKey(p));
      requireCondition(file.disposition === 'restore-outbox' ? job?.held === p.held
        : !job && (file.disposition === 'external-held' ? p.held
          : !p.held && (file.disposition !== 'retained-revision' || p.revision_dependency)),
      'Restored authorization differs from independent approval');
      return { ...file, hold_sha256: p.hold_sha256 };
    });
    if (v3) {
      a.verifiedAutomatic = automatic;
      a.verifiedExceptional = verifiedException !== undefined;
      a.verifiedExceptionDigest = automatic ? verifiedException ?? null : null;
      a.verifiedExceptionReviewer = automatic ? intent.reviewer ?? null : null;
      a.verifiedSourceGeneration = automatic ? intent.scope.automaticGeneration : null;
    }
    a.verifiedIntentScopeSha256 = intent.scopeSha256;
    a.verifiedIntentProblemIds = intent.scope.publications.map(p => p.id);
  }

  const read = localDocker(['inspect', '--type=container', containerId]);
  requireCondition(read.status === 0, 'Disposable container is unavailable on the local Docker socket');
  const [target] = JSON.parse(read.stdout);
  const host = target?.HostConfig;
  const networks = Object.keys(target?.NetworkSettings?.Networks ?? {});
  requireCondition(target?.Id === containerId && target.State.Running && target.Config.Image === 'postgres:18.7-alpine'
    && target.Config.Labels?.['io.physcratic.purpose'] === 'disposable-erasure-restore'
    && host.AutoRemove && !host.Privileged && host.NetworkMode === 'none'
    && networks.length === 1 && networks[0] === 'none' && !host.PublishAllPorts
    && Object.keys(host.PortBindings ?? {}).length === 0 && !host.Binds?.length
    && !host.Mounts?.length && !host.VolumesFrom?.length
    && target.Mounts.every(mount => mount.Type === 'volume' && mount.Destination === '/var/lib/postgresql'),
  'Container is not a network-isolated disposable restore target');

  const sql = readFileSync(new URL('reconcile-local.sql', import.meta.url), 'utf8');
  const nonce = sha256(Buffer.concat([Buffer.from('physcratic-local-erasure-v1\0'), bytes]));
  // Deliver the signed input over stdin, outside shell arguments and psql diagnostics.
  const input = `\\set approved_document ${Buffer.from(JSON.stringify(a)).toString('base64')}\n\\set approved_nonce ${nonce}\n${sql}`;
  const result = localDocker(['exec', '-i', containerId, 'psql', '-X', '-w', '-qAt',
    '-h', '/var/run/postgresql', '-U', 'postgres', '-d', database, '-f', '-'], input);
  if (result.status !== 0) {
    const messages = (result.stderr ?? '').split('\n').map(line => line.split('ERROR:  ')[1]);
    const diagnostic = errors.find(error => messages.includes(error));
    throw new Error(diagnostic ?? 'Local PostgreSQL reconciliation failed. Check the isolated target before retrying');
  }
  const outcome = result.stdout.trim();
  requireCondition(outcome === 'RECONCILED' || outcome === 'ALREADY_RECONCILED',
    'Local PostgreSQL did not confirm the outcome. Retry the same signed approval');
  console.log(outcome);
}

try {
  main();
} catch (error) {
  // File paths and data parsed from the approval are intentionally omitted from errors.
  console.error(error.code || error instanceof SyntaxError ? 'Cannot read the local approval or target' : error.message);
  process.exitCode = 1;
}
