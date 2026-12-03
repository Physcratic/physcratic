import 'server-only';
import { Pool } from 'pg';
import { createDeletionStorage, processDeletionFile } from './file-cleanup';

const connectionString=process.env.ACCOUNT_DELETION_FILE_CLEANUP_DATABASE_URL;
if(!connectionString)throw Error('Dedicated file cleanup connection is not configured');
const pool=new Pool({connectionString,max:2,connectionTimeoutMillis:3000,statement_timeout:5000});
const storage=createDeletionStorage();

export async function runScheduledFileCleanup() {
  let processed=0, completed=0;
  const started=Date.now();
  while(processed<3 && Date.now()-started<12000) {
    const result=await processDeletionFile(async(action,payload)=>{
      const {rows}=await pool.query('SELECT account_deletion_cleanup_files($1,$2) AS job',[action,payload]);
      return rows[0].job;
    },storage);
    if(!result.processed)break;
    processed+=result.processed;
    if(result.completed)completed++;
  }
  return {processed,completed};
}
