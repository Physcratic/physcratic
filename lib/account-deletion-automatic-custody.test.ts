import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createAutomaticCustodian, createAutomaticCustodyHandler, recoverAutomaticCase } from '../scripts/account-deletion-authorization/automatic-custody.mjs';

const primary = generateKeyPairSync('rsa',{modulusLength:2048});
const backup = generateKeyPairSync('rsa',{modulusLength:2048});

function fixture() {
  const caseId=randomUUID();
  const nonceHash='a'.repeat(64);
  const scopeSha256='b'.repeat(64);
  const versions=new Map<string,Buffer>();
  let storedVersion:string|undefined;
  let acknowledgedDigest:string|null=null;
  let acknowledgedScope:string|null=null;
  let attestations=0;
  const deps={
    recoveryKeys:[primary.publicKey,backup.publicKey],
    acknowledgementKey:randomBytes(32),
    source:'synthetic disposable target',
    db:{
      async scope(id:string,nonce:string){
        assert.equal(id,caseId);
        assert.equal(nonce,nonceHash);
        return {caseId,scopeSha256,scope:{paths:[]},subject:'synthetic-test-subject',
          accountEmailVerified: true, tallyContact:'synthetic@example.invalid',expiresUtc:new Date(2e12).toISOString(),
          existingDigest:acknowledgedDigest,existingScope:acknowledgedScope};
      },
      async attest(id:string,nonce:string,scope:string,digest:string){
        assert.equal(id,caseId);
        assert.equal(nonce,nonceHash);
        assert.equal(scope,scopeSha256);
        attestations+=1;
        acknowledgedScope=scope;
        acknowledgedDigest=digest;
        return id;
      },
    },
    store:{
      async putIfAbsent(key:string,bytes:Buffer){
        assert.equal(key,caseId+'/'+scopeSha256);
        if(!storedVersion){
          storedVersion=randomUUID();
          versions.set(storedVersion,Buffer.from(bytes));
        }
        return storedVersion;
      },
      async read(_key:string,revision:string){return Buffer.from(versions.get(revision)!);},
    },
  };
  return { deps,caseId,nonceHash,versions,stored:()=>versions.get(storedVersion!)!,
    acknowledged:()=>acknowledgedDigest,attestations:()=>attestations };
}

test('custody handles an uncertain deposit and recovers the same version with either key',async()=>{
  const f=fixture();
  const persist=f.deps.store.putIfAbsent;
  f.deps.store.putIfAbsent=async(key,bytes)=>{
    await persist(key,bytes);
    throw Error('Lost write acknowledgement');
  };
  const retain=createAutomaticCustodian(f.deps);
  await assert.rejects(retain(f.caseId,f.nonceHash),/Lost write acknowledgement/);
  assert.equal(f.attestations(),0);
  assert.equal(f.versions.size,1);
  f.deps.store.putIfAbsent=persist;
  await retain(f.caseId,f.nonceHash);
  await retain(f.caseId,f.nonceHash);
  assert.equal(f.versions.size,1);
  const encrypted=f.stored();
  assert.equal(encrypted.includes(Buffer.from('synthetic@example.invalid')),false);
  const digest=f.acknowledged()!;
  assert.equal(digest,createHash('sha256').update(encrypted).digest('hex'));
  const a=recoverAutomaticCase(encrypted,digest,primary.privateKey);
  assert.deepEqual(recoverAutomaticCase(encrypted,digest,backup.privateKey),a);
  assert.equal(a.caseId,f.caseId);
  assert.equal(a.tallyContact,'synthetic@example.invalid');
  assert.throws(()=>recoverAutomaticCase(encrypted,'0'.repeat(64),primary.privateKey),/digest mismatch/);
});

test('missing, tampered and cross-case readback never reach database attestation',async()=>{
  const f=fixture();
  const retain=createAutomaticCustodian(f.deps);
  const read=f.deps.store.read;
  f.deps.store.read=async()=>Buffer.alloc(1);
  await assert.rejects(retain(f.caseId,f.nonceHash));
  f.deps.store.read=async(key,revision)=>{
    const saved=JSON.parse((await read(key,revision)).toString());
    saved.mac='0'.repeat(64);
    return Buffer.from(JSON.stringify(saved));
  };
  await assert.rejects(retain(f.caseId,f.nonceHash),/verification failed/);
  const other=fixture();
  other.deps.acknowledgementKey=f.deps.acknowledgementKey;
  await createAutomaticCustodian(other.deps)(other.caseId,other.nonceHash);
  f.deps.store.read=async()=>Buffer.from(other.stored());
  await assert.rejects(retain(f.caseId,f.nonceHash),/verification failed/);
  assert.equal(f.attestations(),0);
  assert.throws(()=>createAutomaticCustodian({...f.deps,recoveryKeys:[primary.publicKey,primary.publicKey]}),/independently held/);
});

test('separate HTTP adapter exposes only a bounded authenticated acknowledgement',async()=>{
  const f=fixture(),requestKey=randomBytes(32).toString('hex');
  const handler=createAutomaticCustodyHandler({
    ...f.deps,requestKey,
    pool:{
      async query(sql:string,args:string[]){
        const [caseId,nonceHash,scope,digest]=args;
        if(sql.startsWith('SELECT public.account_deletion_automatic_custody_scope')) {
          return {rows:[{scope:await f.deps.db.scope(caseId,nonceHash)}]};
        }
        assert.match(sql,/^SELECT public.account_deletion_attest_automatic/);
        return {rows:[{id:await f.deps.db.attest(caseId,nonceHash,scope,digest)}]};
      },
    },
  });
  const body=JSON.stringify({caseId:f.caseId,nonceHash:f.nonceHash});
  const send=(key:string,input=body)=>handler(new Request('https://custodian.example.invalid',{
    method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:input,
  }));
  assert.equal((await send('not authorized')).status,401);
  assert.equal((await send(requestKey,'a'.repeat(513))).status,400);
  assert.equal(f.attestations(),0);
  const response=await send(requestKey);
  assert.equal(response.status,204);
  assert.equal(await response.text(),'');
  assert.equal(f.attestations(),1);
});
