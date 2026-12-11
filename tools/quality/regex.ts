/** Escape a literal string so it can be embedded in a RegExp source. */

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
