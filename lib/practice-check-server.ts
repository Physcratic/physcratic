import 'server-only';
import { pool } from './db';
import { submissionUser, isSubmissionOrigin } from './submission-server';
import { createPracticeCheckApi } from './practice-check-api';
import { practicePointsEnabled } from './practice-points-flag';
export const practiceCheckApi=createPracticeCheckApi({pool,user:submissionUser,origin:isSubmissionOrigin,points:()=>practicePointsEnabled()});
