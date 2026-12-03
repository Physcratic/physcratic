import 'server-only';
import { z } from 'zod';
import { createPrivateAuthorStorage } from '../author-media-storage';
import { createPrivateProfileStorage } from '../community/profile-media-storage';
import { createPrivateMedalStorage } from '../community/medal-storage';

const jobSchema = z.strictObject({
  id: z.uuid(), provider: z.enum(['author','profile','medal']), pathname: z.string().max(500), leaseToken: z.uuid(),
});
const namespaces = {
  author: /^(author-media|solution-evidence)\/[A-Za-z0-9/_.-]+$/,
  profile: /^community-profile-media\/[0-9a-f-]{36}\.webp$/,
  medal: /^community-medal-proof\/[0-9a-f-]{36}\.pdf$/,
};
export type DeletionStorage = { del: (provider: 'author'|'profile'|'medal', pathname: string) => Promise<void> };
type Queue = (action: 'claim'|'complete'|'retry', payload: { id?: string; leaseToken?: string }) => Promise<unknown>;

export async function processDeletionFile(queue:Queue, storage:DeletionStorage) {
  const claimed = await queue('claim',{});
  if (!claimed) return { processed:0 };
  const job = jobSchema.parse(claimed);
  if (!namespaces[job.provider].test(job.pathname) || job.pathname.includes('..')) {
    throw Error('Invalid registered object');
  }
  let completed = false;
  try {
    await storage.del(job.provider,job.pathname);
    completed = true;
  } catch { /* The database records the retry without provider diagnostics. */ }
  await queue(completed?'complete':'retry',{id:job.id,leaseToken:job.leaseToken});
  return {processed:1,completed};
}

export function createDeletionStorage():DeletionStorage {
  const adapters={
    author:createPrivateAuthorStorage(),profile:createPrivateProfileStorage(),medal:createPrivateMedalStorage(),
  };
  return {del:(provider,pathname)=>adapters[provider].del(pathname)};
}
