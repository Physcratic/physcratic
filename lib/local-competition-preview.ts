/** Local preview cannot enable the launch in a production build. */
export function localCompetitionPreviewAllowed(environment: string | undefined, flag: string | undefined) {
  return environment === "development" && flag === "1";
}

export function isLocalCompetitionPreviewEnabled() {
  return localCompetitionPreviewAllowed(process.env.NODE_ENV, process.env.NEXT_PUBLIC_PHYSCRATIC_LOCAL_COMPETITIONS);
}
