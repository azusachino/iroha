import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { Getter } from "../iroha_auth.ts";
import {
  capture,
  captureCounts,
  dailyVitalsProbes,
  delta,
  newGpxActivityCount,
  printCounts,
  psqlFloat,
  psqlInt,
  psqlRows,
  psqlScalar,
} from "./probe.ts";

const FAKE_PSQL = `#!/bin/sh
sql="$*"
case "$sql" in
  *"distinct sampling_type"*) printf 'heart_rate\\nstep_count\\n' ;;
  *"from tb_activity_samplings;"*) printf '3\\n' ;;
  *"group by metric;"*) printf 'resting_hr|900|48|57|82\\nstep_count|12|100|2000|9000\\n' ;;
  *"group by source_kind"*) printf 'activity|4\\nsleep|2\\n' ;;
  *"sum(value) filter"*) printf '1234.5\\n' ;;
  *"avg("*) printf '512.25\\n' ;;
  *"from tb_import_snapshots;"*) printf '5\\n' ;;
  *"from tb_activities;"*) printf '9\\n' ;;
  *"er.provider = 'gpx'"*) printf '0\\n' ;;
  *"min(s.day)::text"*) printf '2026-08-02\\n' ;;
  *"min(m.day)::text"*) printf '2026-08-03\\n' ;;
  *"select now()::text;"*) printf '2026-12-11 10:00:00+09\\n' ;;
  *) printf '0\\n' ;;
esac
`;

const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), "ris-bin-"));
const originalPath = process.env.PATH;

beforeAll(() => {
  const executable = path.join(fakeBin, "psql");
  fs.writeFileSync(executable, FAKE_PSQL);
  fs.chmodSync(executable, 0o755);
  process.env.PATH = `${fakeBin}:${originalPath ?? ""}`;
});

afterAll(() => {
  process.env.PATH = originalPath;
  fs.rmSync(fakeBin, { recursive: true, force: true });
});

describe("real_import_smoke.probe", () => {
  test("capture returns stdout and throws on a failing command", () => {
    expect(capture(["sh", "-c", "printf hello"])).toBe("hello");
    expect(() => capture(["sh", "-c", "exit 3"])).toThrow(/failed/);
  });

  test("psql helpers read scalars, ints, floats and rows", () => {
    expect(psqlScalar("postgres://x", "select now()::text;")).toBe("2026-12-11 10:00:00+09");
    expect(psqlInt("postgres://x", "select count(*) from tb_import_snapshots;")).toBe(5);
    expect(psqlFloat("postgres://x", "select avg(move_kcal) from tb_daily_summaries;")).toBe(512.25);
    expect(psqlRows("postgres://x", "select source_kind from x group by source_kind")).toEqual([
      ["activity", "4"],
      ["sleep", "2"],
    ]);
  });

  test("captureCounts maps every query to its field", () => {
    const counts = captureCounts("postgres://x");
    expect(counts.snapshots).toBe(5);
    expect(counts.samplings_total).toBe(3);
    expect(counts.sampling_types).toEqual(["heart_rate", "step_count"]);
    expect(counts.daily_steps_total).toBe(1234.5);
    expect(counts.daily_move_avg).toBe(512.25);
    expect((counts.daily_metric_stats as Record<string, Record<string, number>>).resting_hr).toEqual({
      count: 900,
      min: 48,
      avg: 57,
      max: 82,
    });
    expect(counts.activities_total).toBe(9);
  });

  test("gpx and delta helpers only compare numbers", () => {
    expect(newGpxActivityCount("postgres://x", "2026-12-11T00:00:00Z")).toBe(0);
    const before = { snapshots: 4, sampling_types: ["a"] } as never;
    const after = { snapshots: 5, sampling_types: ["b"] } as never;
    expect(delta(before, after)).toEqual({ snapshots: 1 });
  });

  test("printCounts writes one line per field", () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (message: string) => lines.push(String(message));
    try {
      printCounts({ snapshots: 5, sampling_types: ["a"] });
    } finally {
      console.log = original;
    }
    expect(lines).toEqual(['  snapshots=5', '  sampling_types=["a"]']);
  });

  test("dailyVitalsProbes reads the API row for each fixture day", async () => {
    const get = (async (url: string) =>
      Response.json({
        items: [{ day: url.includes("2026-08-02") ? "2026-08-02" : "2026-08-03", resting_hr: 57 }],
      })) as unknown as Getter;
    const probes = await dailyVitalsProbes("postgres://x", get, "http://api.test");
    expect(probes.ring_day).toBe("2026-08-02");
    expect(probes.non_ring_day).toBe("2026-08-03");
    expect((probes.ring as Record<string, unknown>).day).toBe("2026-08-02");
    expect((probes.non_ring as Record<string, unknown>).day).toBe("2026-08-03");
  });

  test("dailyVitalsProbes returns null rows when a day is missing", async () => {
    const probes = await dailyVitalsProbes("postgres://x", (async () => Response.json({ items: [] })) as unknown as Getter, "http://api.test");
    expect(probes.ring).toBeNull();
    expect(probes.non_ring).toBeNull();
  });
});
