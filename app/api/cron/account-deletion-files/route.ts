import { createHash, timingSafeEqual } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
