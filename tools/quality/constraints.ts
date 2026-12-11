/** The exception table in CONSTRAINTS.md: which floor rules a scope is exempt from, until when. */

export interface TrackedException {
  id: string;
  rule: string;
  scope: string;
  reason: string;
  owner: string;
  expires: string;
}

export function parseExceptions(content: string): TrackedException[] {
  const exceptions: TrackedException[] = [];
  for (const line of content.split(/\r?\n/)) {
    const match = line
      .trim()
      .match(/^\|\s*([WE]\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|/);
    if (!match) {
      continue;
    }
    const id = match[1].trim();
    if (id === "ID" || id === "---") {
      continue;
    }
    exceptions.push({
      id,
      rule: match[2].trim(),
      scope: match[3].trim(),
      reason: match[4].trim(),
      owner: match[5].trim(),
      expires: match[6].trim(),
    });
  }
  return exceptions;
}

function parseIsoDateKey(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [y, m, d] = value.split("-").map((part) => Number.parseInt(part, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return y * 10000 + m * 100 + d;
}

function localTodayKey(): number {
  const now = new Date();
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

export function isActiveException(exc: TrackedException, todayKey?: number): boolean {
  const refKey = todayKey ?? localTodayKey();
  if (!exc.owner || exc.owner === "Owner" || !exc.reason) {
    return false;
  }
  const expiryKey = parseIsoDateKey(exc.expires);
  if (expiryKey === null) {
    return false;
  }
  return expiryKey >= refKey;
}

export function sameException(a: TrackedException, b: TrackedException): boolean {
  return (
    a.id === b.id &&
    a.rule === b.rule &&
    a.scope === b.scope &&
    a.reason === b.reason &&
    a.owner === b.owner &&
    a.expires === b.expires
  );
}
