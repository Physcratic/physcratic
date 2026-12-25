import "server-only";
import { pool } from "./db";
import { submissionUser, isSubmissionOrigin } from "./submission-server";
import { createAuthoredAttemptApi } from "./authored-attempt-api";
import { practicePointsEnabled } from "./practice-points-flag";
export const authoredAttemptApi = createAuthoredAttemptApi({
  pool,
  user: submissionUser,
  origin: isSubmissionOrigin,
  points: () => practicePointsEnabled(),
});
