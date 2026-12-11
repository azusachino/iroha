// Every `/public/v1` part is scoped to one calendar year. The server answers a
// bare part with the current year and takes `?year=<YYYY>`; the media parts
// additionally take `?year=undated` for the records with no usable date. That
// bucket is not a year: the archive's Year control lists calendar years only,
// and each media panel reaches its own undated records from the panel itself.
// There is deliberately no "every year" request: the archive browses one year
// at a time (azusachino/iroha#265).
export const UNDATED_SCOPE = "undated";

/** The path of one public part inside a scope. */
export function publicPartPath(part: string, scope: string): string {
  return `/public/v1/${part}?year=${encodeURIComponent(scope)}`;
}
