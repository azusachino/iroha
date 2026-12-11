import { describe, expect, test } from "bun:test";

import { parseArgs } from "./real_import_smoke.ts";
import { parseVitalsExploreOutput, withinTolerance } from "./real_import_smoke/probe.ts";

const VITALS_OUTPUT = `metric            unit          records   days  rd/day max/day      min     mean      max  range
resting_hr        count/min          939    900     1.0       2    48.00    57.00    82.00  2020..2024
hrv_sdnn          ms                  20     10     2.0       4     6.00   120.00   269.00  2020..2024
`;

describe("real_import_smoke.parseVitalsExploreOutput", () => {
  test("reads per-metric totals", () => {
    const totals = parseVitalsExploreOutput(VITALS_OUTPUT);
    expect(totals.resting_hr.records).toBe(939);
    expect(totals.resting_hr.days).toBe(900);
    expect(totals.hrv_sdnn.avg).toBe(120);
    expect(totals.hrv_sdnn.max).toBe(269);
  });

  test("fails on output without metric rows", () => {
    expect(() => parseVitalsExploreOutput("no rows here")).toThrow(/no metric totals/);
  });
});

describe("real_import_smoke.parseArgs", () => {
  test("keeps every flag and its default", () => {
    const options = parseArgs(["export.zip"]);
    expect(options.file).toBe("export.zip");
    expect(options.apiBase).toBe("http://127.0.0.1:8080");
    expect(options.sourceKind).toBe("apple_health_export");
    expect(options.timeoutS).toBe(360);
    expect(options.uploadedVia).toBe("telegram");
  });

  test("rejects mutually exclusive assert modes and an unknown flag", () => {
    expect(() => parseArgs(["a.zip", "--assert", "--assert-reprocess"])).toThrow(/mutually exclusive/);
    expect(() => parseArgs(["a.zip", "--nope"])).toThrow(/unrecognized/);
    expect(() => parseArgs([])).toThrow(/source file is required/);
  });

  test("tolerance allows two percent of the expected value", () => {
    expect(withinTolerance(16.2, 16, 0.5)).toBe(true);
    expect(withinTolerance(18.5, 16, 0.5)).toBe(false);
  });
});
