/** Rule keys and numeric thresholds in CONSTRAINTS.md, and whether a rewrite weakened one. */

export type Direction = "min" | "max" | null;

const MIN_BEFORE = /(?:>=|>|≥|at least|minimum|\bmin\b|no less than)\s*$/i;
const MAX_BEFORE = /(?:<=|<|≤|at most|maximum|\bmax\b|no more than|under|below)\s*$/i;
const MIN_AFTER = /^\s*\S*\s*(?:or more|or higher|must not fall|must not drop)/i;
const MAX_AFTER = /^\s*\S*\s*(?:or less|or lower|must not grow|must not exceed)/i;
const NUMBER = /\d+(?:\.\d+)?/g;

export function ruleKey(text: string): string | null {
  const stripped = text.trim();
  if (stripped.startsWith("|")) {
    const cells = stripped
      .split("|")
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0);
    return cells.length > 0 ? cells[0] : "";
  }
  if (stripped.startsWith("- ") || stripped.startsWith("* ")) {
    const body = stripped.slice(2);
    const colonIdx = body.indexOf(":");
    return (colonIdx === -1 ? body : body.slice(0, colonIdx)).trim();
  }
  return null;
}

export function thresholds(text: string): Array<[number, Direction]> {
  const values: Array<[number, Direction]> = [];
  for (const match of text.matchAll(NUMBER)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const before = text.slice(Math.max(0, start - 24), start);
    const after = text.slice(end, end + 40);
    const direction: Direction =
      MIN_BEFORE.test(before) || MIN_AFTER.test(after)
        ? "min"
        : MAX_BEFORE.test(before) || MAX_AFTER.test(after)
          ? "max"
          : null;
    values.push([Number.parseFloat(match[0]), direction]);
  }
  return values;
}

/**
 * Compare one rule's old and new text. A removed threshold, a min lowered, a max raised,
 * or an untagged number changed all weaken the floor; tightening is quiet.
 */
export function thresholdViolations(previousText: string, nextText: string): string[] {
  const violations: string[] = [];
  const before = thresholds(previousText);
  const after = thresholds(nextText);
  for (const direction of ["min", "max", null] as const) {
    const previous = before.filter(([, dir]) => dir === direction);
    const current = after.filter(([, dir]) => dir === direction);
    for (let index = 0; index < previous.length; index++) {
      if (index >= current.length) {
        violations.push("threshold-removed");
        break;
      }
      const oldValue = previous[index][0];
      const newValue = current[index][0];
      const weakened =
        direction === "min"
          ? newValue < oldValue
          : direction === "max"
            ? newValue > oldValue
            : newValue !== oldValue;
      if (weakened) {
        violations.push(direction ? "threshold-weakened" : "threshold-changed");
        break;
      }
    }
  }
  return violations;
}
