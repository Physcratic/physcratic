import "server-only";
import { pool } from "./db";
import { createPracticePointsApi } from "./practice-points-api";
import { isSubmissionOrigin, submissionUser } from "./submission-server";

export const practicePointsApi = createPracticePointsApi({ pool, user: submissionUser, origin: isSubmissionOrigin });
