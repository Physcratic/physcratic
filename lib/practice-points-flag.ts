/** Off by default. Points need saved Arena checks, so both settings must be on. */
export function practicePointsEnabled(env: Record<string, string | undefined> = process.env) {
  return env.PRACTICE_POINTS_ENABLED === "true" && env.PRACTICE_CHECKS_ENABLED === "true";
}
