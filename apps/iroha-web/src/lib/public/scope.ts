// Every `/public/v1` part is scoped to one calendar year. The server answers a
// bare part with the current year and takes `?year=<YYYY>` or, for the media
// parts, `?year=undated`. There is deliberately no "every year" request: the
// archive browses one year at a time (azusachino/iroha#265).
export const UNDATED_SCOPE = "undated";

/** The path of one public part inside a scope. */
export function publicPartPath(part: string, scope: string): string {
  return `/public/v1/${part}?year=${encodeURIComponent(scope)}`;
}

/** Whether a scope is a calendar year rather than the undated bucket. */
export function isYearScope(scope: string): boolean {
  return /^\d{4}$/.test(scope);
}
