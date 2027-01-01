/** The warning before a worked solution that would cost practice points. Pure rules and copy only. */
export const solutionWarningCopy = {
  title: "Open the solution?",
  message: "You won't earn practice points for this problem if you open the solution before solving it.",
  keepTrying: "Keep trying",
  open: "Open solution",
} as const;

export type SolutionWarningState = {
  /** A verified signed-in student. Guests never see the warning. */
  signedIn: boolean;
  /** PRACTICE_POINTS_ENABLED, as the server read it. */
  pointsEnabled: boolean;
  /** The problem already has an award, so a solve no longer pays. */
  solvedForPoints: boolean;
  /** Points a first solve could still earn, or null when the problem cannot earn any. */
  available: number | null;
  /** A worked solution of this problem was opened before, here or on an earlier visit. */
  openedBefore: boolean;
};

/** True only for the first opening of a solution that would still cost points. */
export function warnBeforeSolution(state: SolutionWarningState) {
  return state.signedIn && state.pointsEnabled && !state.solvedForPoints && !state.openedBefore
    && state.available !== null && state.available > 0;
}
