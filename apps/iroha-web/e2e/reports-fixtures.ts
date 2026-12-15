import type { Page } from "@playwright/test";
import type {
  MonthlyReport,
  MonthlyReportSeries,
} from "@iroha/shared/domain/report";
import { fakeSession } from "./session";

// The verifier's rich ledger (verify-64-1): every domain observed at once,
// so the figures row carries four long values — Observation coverage
// 22 / 31 days, Movement 123.5 km, Sleep 7:30:00, Expenses ¥1,234,567 —
// and the shared provenance chrome renders at full breadth. Media stays
// empty: the row shows exactly the four figures the fix round asserts on.
function richSections(month: string): MonthlyReport["sections"] {
  const distance = month === "2026-08" ? 123500 : 133500;
  return {
    movement: {
      schema: "monthly-report.movement.v1",
      state: "available",
      data: {
        activity_count: 12,
        distance_m: distance,
        distance_activity_count: 12,
        duration_s: 40000,
        by_sport: [
          {
            sport: "running",
            activity_count: 12,
            distance_m: distance,
            distance_activity_count: 12,
            duration_s: 40000,
          },
        ],
      },
    },
    sleep: {
      schema: "monthly-report.sleep.v1",
      state: "available",
      data: {
        session_count: 28,
        main_sleep_count: 27,
        nap_count: 6,
        average_asleep_s: 27000,
        average_time_in_bed_s: 28800,
        average_efficiency: 0.91,
        stage_seconds: {
          core: 145000,
          deep: 40000,
          rem: 55000,
          awake: 5000,
          unspecified: 25000,
        },
      },
    },
    daily_health: {
      schema: "monthly-report.daily-health.v1",
      state: "available",
      data: {
        observed_days: 22,
        metric_averages: [
          { metric: "steps", value: 8432.5, unit: "count", observed_days: 22 },
          { metric: "resting_hr", value: 61.4, unit: "bpm", observed_days: 21 },
          { metric: "hrv_sdnn", value: 48.2, unit: "ms", observed_days: 20 },
        ],
      },
    },
    media: { schema: "monthly-report.media.v1", state: "empty", data: null },
    expenses: {
      schema: "monthly-report.expenses.v1",
      state: "available",
      data: {
        expense_count: 42,
        purchase_count: 42,
        refund_count: 0,
        totals_by_currency: [
          {
            currency: "JPY",
            currency_exponent: 0,
            amount_minor: 1234567,
            gross_amount_minor: 1234567,
            refund_amount_minor: 0,
            net_amount_minor: 1234567,
            expense_count: 42,
            purchase_count: 42,
            refund_count: 0,
          },
        ],
        by_category: [
          {
            category: "groceries",
            currency: "JPY",
            currency_exponent: 0,
            amount_minor: 800000,
            gross_amount_minor: 800000,
            refund_amount_minor: 0,
            net_amount_minor: 800000,
            expense_count: 30,
            purchase_count: 30,
            refund_count: 0,
          },
          {
            category: "utilities",
            currency: "JPY",
            currency_exponent: 0,
            amount_minor: 434567,
            gross_amount_minor: 434567,
            refund_amount_minor: 0,
            net_amount_minor: 434567,
            expense_count: 12,
            purchase_count: 12,
            refund_count: 0,
          },
        ],
      },
    },
  };
}

function reportForBase(
  month: string,
  timezone: string,
  empty: boolean,
): MonthlyReport {
  const [year, number] = month.split("-").map(Number);
  const distance = month === "2026-08" ? 8000 : 9000;
  return {
    schema: "monthly-report.v1",
    period: {
      kind: "month",
      month,
      from: `${month}-01`,
      to: new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10),
      timezone,
    },
    generated_at: "2026-10-04T12:00:00Z",
    status: {
      calendar_completeness: "complete",
      observation_state: empty ? "empty" : "observed",
      collection_completeness: "unknown",
    },
    sections: {
      movement: {
        schema: "monthly-report.movement.v1",
        state: empty ? "empty" : "available",
        data: empty
          ? null
          : {
              activity_count: 1,
              distance_m: distance,
              distance_activity_count: 1,
              duration_s: 3600,
              by_sport: [
                {
                  sport: "running",
                  activity_count: 1,
                  distance_m: distance,
                  distance_activity_count: 1,
                  duration_s: 3600,
                },
              ],
            },
      },
      sleep: { schema: "monthly-report.sleep.v1", state: "empty", data: null },
      daily_health: {
        schema: "monthly-report.daily-health.v1",
        state: "empty",
        data: null,
      },
      media: { schema: "monthly-report.media.v1", state: "empty", data: null },
      expenses: {
        schema: "monthly-report.expenses.v1",
        state: "empty",
        data: null,
      },
    },
  };
}

// The rich ledger swaps only the sections in: the period, status and
// generation envelope stay the thin fixture's, so both variants share one
// identity and the assertions read the composition's rendering of the
// sections alone.
function reportFor(
  month: string,
  timezone: string,
  empty: boolean,
  rich = false,
): MonthlyReport {
  const report = reportForBase(month, timezone, empty);
  return rich && !empty ? { ...report, sections: richSections(month) } : report;
}

export async function installReportsFixtures(
  page: Page,
  opts: { rich?: boolean } = {},
) {
  const fixture = {
    rich: opts.rich ?? false,
    failures: new Set<string>(),
    holds: new Map<string, Promise<void>>(),
    requests: [] as string[],
    unknown: [] as string[],
    empty: false,
    boundsFailure: false,
    boundsHold: null as Promise<void> | null,
  };
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    fixture.requests.push(url.pathname + url.search);
    if (url.pathname === "/api/v1/daily/bounds") {
      if (fixture.boundsHold) await fixture.boundsHold;
      return route.fulfill(
        fixture.boundsFailure
          ? { status: 503, json: { error: "Synthetic bounds unavailable" } }
          : { json: { min: "2025-08-01", max: "2026-09-30" } },
      );
    }
    if (url.pathname !== "/api/v1/reports/monthly-series") {
      fixture.unknown.push(url.pathname + url.search);
      return route.fulfill({
        status: 404,
        json: { error: "Unknown synthetic endpoint" },
      });
    }
    const month = url.searchParams.get("date") ?? "";
    const timezone = url.searchParams.get("timezone") ?? "Asia/Tokyo";
    const months = Number(url.searchParams.get("months"));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || months < 1 || months > 24)
      return route.fulfill({
        status: 400,
        json: { error: "Invalid synthetic month/series" },
      });
    if (fixture.holds.has(month)) await fixture.holds.get(month);
    if (fixture.failures.has(month))
      return route.fulfill({
        status: 503,
        json: {
          error: "Synthetic report unavailable",
          code: "internal_error",
          request_id: "synthetic-report-request",
        },
      });
    const current = reportFor(
      month,
      timezone,
      fixture.empty || !["2026-08", "2026-09"].includes(month),
      fixture.rich,
    );
    const [year, number] = month.split("-").map(Number);
    const range = Array.from({ length: months }, (_, index) =>
      new Date(Date.UTC(year, number - months + index, 1))
        .toISOString()
        .slice(0, 7),
    );
    const observed = fixture.empty
      ? []
      : range.filter((value) => ["2026-08", "2026-09"].includes(value));
    const value: MonthlyReportSeries = {
      schema: "monthly-report-series.v2",
      end_month: month,
      requested_months: months,
      from_month: range[0],
      to_month: month,
      generated_at: current.generated_at,
      current_report: current,
      reports: observed.map((value) => ({
        month: value,
        completeness: "complete",
        collection_completeness: "unknown",
        movement: { distance_m: value === "2026-08" ? 8000 : 9000 },
        sleep: null,
        daily_health: null,
        media: null,
        expenses: null,
      })),
      empty_months: range.filter((value) => !observed.includes(value)),
    };
    return route.fulfill({ json: value });
  });
  await fakeSession(page, {
    setup_required: false,
    authenticated: true,
    username: "synthetic-owner",
  });
  return fixture;
}
