import 'server-only';
import {z} from 'zod';
import type {DeletionDependencies} from './api';
import {readRequestBytes} from '../submission-request';
import {deletionReceiptSchema,deletionReply} from './contracts';
import {processDeletionFile,type DeletionStorage} from './file-cleanup';
const command=z.strictObject({password:z.string().min(1).max(128),action:z.enum(['identify','inventory','prepare','approve','approve-exception','execute-exception-automatic','read','restrict','dispose','cleanup']),payload:z.record(z.string(),z.unknown())});
const exceptionalAuthority=z.strictObject({
 subject:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),subjectFingerprint:z.string().regex(/^[a-f0-9]{64}$/),
 emailSha256:z.string().regex(/^[a-f0-9]{64}$/),verifiedAtUtc:z.iso.datetime(),
 identityRef:z.string().trim().min(1).max(256),intentRef:z.string().trim().min(1).max(256),
 ordinaryRecoveryRef:z.string().trim().min(1).max(256),
});
export function createDeletionOperatorApi(deps:DeletionDependencies,storage:DeletionStorage){
 return async(request:Request)=>{
  if(request.method!=='POST'||!deps.origin(request))return deletionReply({error:'Request not allowed.'},403);
  let input;try{input=command.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readRequestBytes(request,16384))));}catch{return deletionReply({error:'Invalid operator request.'},400);}
  const automated=input.action==='execute-exception-automatic';
  const authority=automated?exceptionalAuthority.safeParse(input.payload):null;
  if(authority&&!authority.success)return deletionReply({error:'Exact exceptional authority is required.'},400);
  if(automated&&!deps.retainAutomaticCase)return deletionReply({error:'Automatic deletion is not available.'},503);
  try{
   const session=await deps.session(request);if(!session?.user.emailVerified)return deletionReply({error:'Verified recent sign-in required.'},403);
   const created=new Date(session.session.createdAt).getTime();if(!Number.isFinite(created)||created>Date.now()||Date.now()-created>600000)return deletionReply({error:'Sign in again.'},403);
   await deps.pool.query('SELECT account_deletion_charge($1,$2,true)',[session.user.id,session.session.token]);
   const proof=await deps.password(session.user.id,input.password);if(!proof.verified)return deletionReply({error:'Current password required.'},403);
   const values=[session.user.id,session.session.token,proof.hash];
   if(authority?.success&&deps.retainAutomaticCase){
    const {rows:[{handoff}]}=await deps.pool.query(
     'SELECT account_deletion_prepare_automatic_exception($1,$2,$3,$4) AS handoff',[...values,authority.data]);
    if(handoff.settledReceipt)return deletionReply({result:deletionReceiptSchema.parse(handoff.settledReceipt)});
    await deps.retainAutomaticCase(handoff.caseId,handoff.nonceHash);
    const {rows:[{receipt}]}=await deps.pool.query(
     'SELECT account_deletion_execute_automatic_exception($1,$2,$3,$4,$5) AS receipt',[...values,handoff.caseId,handoff.nonceHash]);
    return deletionReply({result:deletionReceiptSchema.parse(receipt)});
   }
   if(input.action==='cleanup'){
    return deletionReply(await processDeletionFile(async(action,payload)=>{
     const {rows}=await deps.pool.query('SELECT account_deletion_cleanup($1,$2,$3,$4,$5) AS job',[...values,action,payload]);
     return rows[0].job;
    },storage));
   }
   if(typeof input.payload.accessPurpose!=='string'||input.payload.accessPurpose.trim().length<5)return deletionReply({error:'Document the access purpose.'},400);
   const {rows}=await deps.pool.query('SELECT account_deletion_evidence_control($1,$2,$3,$4,$5) AS result',[...values,input.action,input.payload]);
   return deletionReply({result:rows[0].result});
  }catch(error){return deletionReply({error:'Operator action not confirmed.'},(error as {code?:string}).code==='42501'?403:503);}
 };
}
