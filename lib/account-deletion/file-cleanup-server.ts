import 'server-only';
import { Pool } from 'pg';
import { createDeletionStorage, runDeletionFileBatch } from './file-cleanup';

const connectionString=process.env.ACCOUNT_DELETION_FILE_CLEANUP_DATABASE_URL;
if(!connectionString)throw Error('Dedicated file cleanup connection is not configured');
const pool=new Pool({connectionString,max:2,connectionTimeoutMillis:3000,statement_timeout:5000,query_timeout:6000});
const storage=createDeletionStorage();

export async function runScheduledFileCleanup() {
  return runDeletionFileBatch(async(action,payload)=>{
    const {rows}=await pool.query('SELECT account_deletion_cleanup_files($1,$2) AS job',[action,payload]);
    return rows[0].job;
  },storage,process.env);
}
