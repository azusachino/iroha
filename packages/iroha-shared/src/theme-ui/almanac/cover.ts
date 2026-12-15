// The lettered paper block's two derivations, shared by every Almanac list
// that shows a cover or its stand-in (the media tabs and the books tab):
// one copy, so the block reads the same on every tab.

/** The lettered block's character: the title's first grapheme. */
export function coverLetter(title: string): string {
  return [...title.trim()][0] ?? "?";
}

/** A stable hue for the lettered block, hashed from the whole title, so the
 * same work always blocks in the same colour at every width and mode. */
export function titleHue(title: string): number {
  let hash = 0;
  for (const character of title) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % 360;
}
