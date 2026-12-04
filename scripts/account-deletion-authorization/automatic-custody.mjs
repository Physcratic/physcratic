import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPublicKey,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const sha = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const maxBytes = 512 * 1024;
const version = 'physcratic-automatic-erasure-v2';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const rsa = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' };

function recoveryPublicKeys(keys) {
  if (keys.length !== 2) throw new Error('Two recovery public keys required');
  const publicKeys = keys.map(key => key.type === 'public' ? key : createPublicKey(key));
  if (publicKeys.some(key => key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048)) {
    throw new Error('Use RSA recovery keys of at least 2048 bits');
  }
  const ids = publicKeys.map(key => digest(key.export({ type: 'spki', format: 'der' })));
  if (ids[0] === ids[1]) throw new Error('Recovery keys must be independently held');
  return publicKeys.map((key, index) => ({ key, id: ids[index] }));
}

function seal(record, binding, keys) {
  const plain = Buffer.from(JSON.stringify(record));
  const key = randomBytes(32);
  const nonce = randomBytes(12);
  try {
    if (plain.length > maxBytes) throw new Error('Custody record too large');
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(binding));
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    return JSON.stringify({
      binding, nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
      encrypted: encrypted.toString('base64'),
      keys: keys.map(recipient => ({
        id: recipient.id, wrapped: publicEncrypt({ ...rsa, key: recipient.key }, key).toString('base64'),
      })),
    });
  } finally {
    plain.fill(0);
    key.fill(0);
  }
}

function parseEnvelope(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > maxBytes * 2) throw new Error('Invalid custody envelope');
  const outer = JSON.parse(bytes.toString('utf8'));
  if (typeof outer.envelope !== 'string' || !sha.test(outer.mac)) throw new Error('Invalid custody envelope');
  return outer;
}

// Recovery needs only the exact acknowledged digest and one independently held
// private key. Neither the service account nor the source database holds it.
export function recoverAutomaticCase(bytes, expectedDigest, privateKey) {
  const { envelope } = parseEnvelope(bytes);
  if (!sha.test(expectedDigest) || digest(bytes) !== expectedDigest) throw new Error('Custody digest mismatch');
  const data = JSON.parse(envelope);
  const publicId = digest(createPublicKey(privateKey).export({ type: 'spki', format: 'der' }));
  const wrapped = data.keys.find(key => key.id === publicId);
  if (!wrapped) throw new Error('Recovery key not found');
  const key = privateDecrypt({ ...rsa, key: privateKey }, Buffer.from(wrapped.wrapped, 'base64'));
  let plain;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(data.nonce, 'base64'));
    decipher.setAAD(Buffer.from(data.binding));
    decipher.setAuthTag(Buffer.from(data.tag, 'base64'));
    plain = Buffer.concat([decipher.update(Buffer.from(data.encrypted, 'base64')), decipher.final()]);
    const record = JSON.parse(plain.toString('utf8'));
    if (data.binding !== JSON.stringify([record.kind, record.source, record.caseId, record.scopeSha256, record.expiresUtc])) {
      throw new Error('Custody record binding mismatch');
    }
    return record;
  } finally {
    key.fill(0);
    plain?.fill(0);
  }
}

// Run in the custodian's trust domain. db exposes only scope and attest to its
// dedicated LOGIN. store must never replace an existing record and read must
// fetch the durable version, not infer success from the write response.
export function createAutomaticCustodian({ db, store, acknowledgementKey, recoveryKeys, source }) {
  if (!Buffer.isBuffer(acknowledgementKey) || acknowledgementKey.length !== 32 || !source) {
    throw new Error('Independent custodian configuration required');
  }
  const keys = recoveryPublicKeys(recoveryKeys);
  const mac = envelope => createHmac('sha256', acknowledgementKey).update(envelope).digest();

  return async function retain(caseId, nonceHash) {
    if (!uuid.test(caseId) || !sha.test(nonceHash)) throw new Error('Invalid custody request');
    const { existingDigest, existingScope, ...record } = await db.scope(caseId, nonceHash);
    if (record.caseId !== caseId || !sha.test(record.scopeSha256) || !record.scope || !record.subject ||
        typeof record.tallyContact !== 'string' || typeof record.accountEmailVerified !== 'boolean' || Date.parse(record.expiresUtc) <= Date.now() ||
        !Number.isFinite(Date.parse(record.expiresUtc))) throw new Error('Invalid database custody scope');

    const binding = JSON.stringify([version, source, caseId, record.scopeSha256, record.expiresUtc]);
    const key = caseId + '/' + record.scopeSha256;
    const envelope = seal({ kind: version, source, recordedUtc: new Date().toISOString(), ...record }, binding, keys);
    const proposed = Buffer.from(JSON.stringify({ envelope, mac: mac(envelope).toString('hex') }));
    const retainedVersion = await store.putIfAbsent(key, proposed);
    if (typeof retainedVersion !== 'string' || !retainedVersion) throw new Error('Missing durable custody version');
    const retained = await store.read(key, retainedVersion);
    const existing = parseEnvelope(retained);
    if (!timingSafeEqual(mac(existing.envelope), Buffer.from(existing.mac, 'hex')) ||
        JSON.parse(existing.envelope).binding !== binding ||
        (existingScope === record.scopeSha256 && digest(retained) !== existingDigest)) {
      throw new Error('Independent custody verification failed');
    }
    if (await db.attest(caseId, nonceHash, record.scopeSha256, digest(retained)) !== caseId) {
      throw new Error('Custody acknowledgement unavailable');
    }
  };
}

// Composition for a separate execution identity. The application has only the
// request key. The pool, storage credential and acknowledgement key stay here.
export function createAutomaticCustodyHandler({ pool, requestKey, ...options }) {
  if (typeof requestKey !== 'string' || requestKey.length < 32) throw new Error('Custody request authentication required');
  const expected = Buffer.from(digest(`Bearer ${requestKey}`),'hex');
  const retain = createAutomaticCustodian({
    ...options,
    db:{
      async scope(caseId, nonceHash) {
        const { rows } = await pool.query('SELECT public.account_deletion_automatic_custody_scope($1,$2) AS scope',[caseId,nonceHash]);
        return rows[0].scope;
      },
      async attest(caseId, nonceHash, scope, intent) {
        const { rows } = await pool.query('SELECT public.account_deletion_attest_automatic($1,$2,$3,$4) AS id',[caseId,nonceHash,scope,intent]);
        return rows[0].id;
      },
    },
  });
  const response = status => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  return async request => {
    if (request.method !== 'POST') return response(405);
    if (!timingSafeEqual(Buffer.from(digest(request.headers.get('authorization')??''),'hex'),expected)) return response(401);
    if (!request.headers.get('content-type')?.startsWith('application/json') || !request.body) return response(400);
    let input;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request.body) {
        size += chunk.byteLength;
        if (size > 512) return response(400);
        chunks.push(chunk);
      }
      input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!input || Object.keys(input).length !== 2 || !uuid.test(input.caseId) || !sha.test(input.nonceHash)) return response(400);
    } catch { return response(400); }
    try {
      await retain(input.caseId,input.nonceHash);
      return response(204);
    } catch { return response(503); }
  };
}
