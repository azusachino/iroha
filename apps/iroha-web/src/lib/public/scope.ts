// Every `/public/v1` part is scoped to one calendar year: the server answers a
// bare part with the current year and takes `?year=<YYYY>`, `?year=all` or
// `?year=undated`. The archive still renders one long list per part, so it
// asks for every year explicitly; the year selector that makes the scope a
// choice is the next slice of azusachino/iroha#263.
export const PUBLIC_SCOPE_ALL = "all";

/** The path of one public part inside a scope. */
export function publicPartPath(
  part: string,
  scope: string = PUBLIC_SCOPE_ALL,
): string {
  return `/public/v1/${part}?year=${encodeURIComponent(scope)}`;
}
