import { createHash, timingSafeEqual } from 'node:crypto';
import {accountDeletionEnabled} from '@/lib/account-deletion/route';
import {deletionReply} from '@/lib/account-deletion/contracts';
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if(!accountDeletionEnabled())return deletionReply({error:'Account deletion is not available.'},503);
 try{return(await import('@/lib/account-deletion/operator-server')).deletionOperatorApi(request);}catch{return deletionReply({error:'Operator service is unavailable.'},503);}
}

export async function GET(request:Request) {
  const headers = {'Cache-Control':'private, no-store'};
  const secret=process.env.CRON_SECRET;
  if (process.env.VERCEL_ENV!=='production' || process.env.ACCOUNT_DELETION_FILE_CRON_ENABLED!=='true' || !secret) {
    return new Response(null,{status:404,headers});
  }
  const hash=(value:string)=>createHash('sha256').update(value).digest();
  if (!timingSafeEqual(hash(request.headers.get('authorization')??''),hash(`Bearer ${secret}`))) {
    return new Response(null,{status:401,headers});
  }
  try {
    const {runScheduledFileCleanup}=await import('@/lib/account-deletion/file-cleanup-server');
    return Response.json(await runScheduledFileCleanup(),{headers});
  } catch {
    return new Response(null,{status:503,headers});
  }
}
