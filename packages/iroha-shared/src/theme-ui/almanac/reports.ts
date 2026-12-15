// Pure formatting helpers for Almanac's Reports composition, kept beside it
// so the composition stays under the file-size gate and the helpers stay
// testable without a component.
export function monthLabel(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, number - 1, 1)));
}
