import { describe, it, expect } from "vitest";
import {
  listActivities,
  listAllActivities,
  listDaily,
  getDailyDates,
  listAllDaily,
  getMediaAggregates,
  getMedia,
  listMediaEvents,
  createMediaEvent,
  listMediaChanges,
  getActivity,
  getActivityRoute,
  getActivitySamplings,
  getActivityLaps,
  getSleep,
  getSleepOverview,
  getActivityOverview,
  getActivitySummary,
  getActivityRoutes,
  listTasks,
  createTask,
  updateTask,
  getMonthlyReport,
  getMonthlyReportSeries,
  getMetricCatalog,
  getMetricDefinition,
  getMetricSeries,
  listExpenses,
  listAllExpenses,
  getExpense,
  createExpense,
  updateExpense,
  deleteExpense,
  listJobs,
  getJob,
  triggerAction,
  putJSON,
  deleteJSON,
  ApiError,
  type Activity,
  type DailyRow,
  type Expense,
  type Page,
  type RoutePoint,
  type SamplingPoint,
  type Lap,
  type Summary,
  type ActivityOverview,
  type RouteFeatureCollection,
} from "./api";

describe("control room API", () => {
  it("sends typed PUT and DELETE requests", async () => {
    const calls: RequestInit[] = [];
    const fakeFetch = (async (
      _input: string | Request | URL,
      init?: RequestInit,
    ) => {
      calls.push(init ?? {});
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => ({}),
      };
    }) as typeof fetch;

    await putJSON(
      "/api/v1/expenses/expense_1",
      { amount_minor: 100 },
      fakeFetch,
    );
    await deleteJSON("/api/v1/expenses/expense_1", fakeFetch);
    expect(calls[0].method).toBe("PUT");
    expect(calls[1].method).toBe("DELETE");
  });

  it("accepts empty 204 mutation responses", async () => {
    const fakeFetch = (async () => ({
      ok: true,
      status: 204,
      statusText: "No Content",
      json: async () => {
        throw new Error("204 must not parse JSON");
      },
    })) as unknown as typeof fetch;

    await expect(
      deleteJSON("/api/v1/expenses/expense_1", fakeFetch),
    ).resolves.toBeUndefined();
  });

  it("retains structured API errors", async () => {
    const { fakeFetch } = createFakeFetch(
      {
        code: "invalid_expense",
        message: "expense is invalid",
        request_id: "req_1",
      },
      false,
      400,
      "Bad Request",
    );

    await expect(
      putJSON("/api/v1/expenses/expense_1", {}, fakeFetch),
    ).rejects.toMatchObject({
      name: "ApiError",
      code: "invalid_expense",
      requestId: "req_1",
    });
    expect(ApiError).toBeDefined();
  });

  it("lists tasks with status and due filters", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await listTasks({ status: "open", due: "2026-08-04", limit: 5 }, fakeFetch);
    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/tasks?");
    expect(url).toContain("status=open");
    expect(url).toContain("due=2026-08-04");
    expect(url).toContain("limit=5");
  });

  it("uses named task and job actions", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await createTask({ title: "Review sleep" }, fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/tasks");
    await updateTask("task_1", "completed", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/tasks/task_1");
    await listJobs({ status: "running" }, fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/jobs?status=running");
    await listJobs(
      { kind: "media_sync_anilist,media_sync_bangumi" },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain(
      "kind=media_sync_anilist%2Cmedia_sync_bangumi",
    );
    await getJob("job_1", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/jobs/job_1");
    await triggerAction("media-sync-anilist", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/actions/media-sync-anilist");
  });

  it("uses the canonical expense endpoints and filters", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({
      items: [],
      next_cursor: null,
      has_more: false,
    });
    await listExpenses(
      {
        from: "2026-08-01",
        to: "2026-09-01",
        currency: "JPY",
        category: "food",
        limit: 20,
        cursor: "next",
      },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain("/api/v1/expenses?");
    expect(getCapturedUrl()).toContain("from=2026-08-01");
    expect(getCapturedUrl()).toContain("currency=JPY");
    expect(getCapturedUrl()).toContain("category=food");
    expect(getCapturedUrl()).toContain("cursor=next");

    await getExpense("expense/1", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/expenses/expense%2F1");
    await createExpense(
      {
        occurred_on: "2026-08-12",
        currency: "JPY",
        amount_minor: 800,
        category: "food",
        source: { kind: "cli", ref: "receipt-1" },
      },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain("/api/v1/expenses");
    await updateExpense(
      "expense_1",
      {
        occurred_on: "2026-08-12",
        currency: "JPY",
        amount_minor: 900,
        category: "food",
      },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain("/api/v1/expenses/expense_1");
    await deleteExpense("expense_1", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/expenses/expense_1");
  });

  it("builds the sleep detail URL", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getSleep("sleep_1", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/sleep/sleep_1");
  });

  it("requests the server-owned sleep overview projection", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getSleepOverview({ recent: 30 }, fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/sleep/overview?recent=30");
  });

  it("requests a monthly report for the selected month", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getMonthlyReport("2026-08", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/reports/monthly?");
    expect(getCapturedUrl()).toContain("date=2026-08");
    expect(getCapturedUrl()).toContain("timezone=Asia%2FTokyo");
  });

  it("requests the server-owned twelve-month report series", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getMonthlyReportSeries("2026-08", 12, fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/reports/monthly-series?");
    expect(getCapturedUrl()).toContain("date=2026-08");
    expect(getCapturedUrl()).toContain("months=12");
    expect(getCapturedUrl()).toContain("timezone=Asia%2FTokyo");
  });

  it("requests catalog and lossless metric series parameters", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getMetricCatalog(fakeFetch);
    expect(getCapturedUrl()).toBe("/api/v1/metrics");
    await getMetricDefinition("expenses.amount_minor", fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/metrics/expenses.amount_minor");
    await getMetricSeries(
      "expenses.amount_minor",
      {
        from: "2026-01-01",
        to: "2026-02-01",
        grain: "month",
        timezone: "Asia/Tokyo",
        dimensions: ["currency:JPY", "category:food"],
      },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain("dimension=currency%3AJPY");
    expect(getCapturedUrl()).toContain("dimension=category%3Afood");
    await getMetricSeries(
      "health.steps",
      { from: "2026-01-01", to: "2026-02-01", grain: "month" },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain("timezone=Asia%2FTokyo");
  });
});

const emptyPage: Page<Activity> = {
  items: [],
  next_cursor: null,
  has_more: false,
};

const emptyActivity: Activity = {
  id: "activity",
  sport_type: "run",
  title: "",
  started_at: "2026-01-01T00:00:00Z",
  timezone: "UTC",
  source_kind: "test",
  first_raw_file_id: "file",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const emptyDailyRow: DailyRow = {
  id: "daily",
  day: "2026-01-01T00:00:00Z",
  ring: null,
  source: "test",
  first_raw_file_id: "file",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const emptyExpense: Expense = {
  id: "expense",
  account_key: "default",
  kind: "expense",
  occurred_on: "2026-01-01",
  currency: "JPY",
  currency_exponent: 0,
  amount_minor: 0,
  category: "other",
  merchant: "",
  note: "",
  items: [],
  source: { kind: "test", ref: "test" },
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

// Helper to create a fake fetch function that captures the URL and returns a response
function createFakeFetch(
  responseData: any,
  ok = true,
  status = 200,
  statusText = "OK",
) {
  let capturedUrl = "";

  const fakeFetch = (async (input: string | Request | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    capturedUrl = url;
    return {
      ok,
      status,
      statusText,
      json: async () => responseData,
    };
  }) as typeof fetch;

  return { fakeFetch, getCapturedUrl: () => capturedUrl };
}

describe("listActivities", () => {
  it("builds URL without params", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await listActivities({}, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities");
    expect(url).not.toContain("?");
  });

  it("adds sport_type param when provided", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await listActivities({ sport_type: "run" }, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("sport_type=run");
  });

  it("adds limit param when provided", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await listActivities({ limit: 10 }, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("limit=10");
  });

  it("adds both sport_type and limit params", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await listActivities({ sport_type: "run", limit: 20 }, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("sport_type=run");
    expect(url).toContain("limit=20");
  });

  it("adds cursor param when provided", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch(emptyPage);
    await listActivities({ cursor: "abc123" }, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("cursor=abc123");
  });

  it("returns the activities page envelope", async () => {
    const mockPage: Page<Activity> = {
      items: [
        {
          id: "act1",
          sport_type: "run",
          title: "Morning Run",
          started_at: "2024-01-01T08:00:00Z",
          timezone: "UTC",
          source_kind: "manual",
          first_raw_file_id: "file1",
          created_at: "2024-01-01T08:00:00Z",
          updated_at: "2024-01-01T08:00:00Z",
        },
      ],
      next_cursor: "next123",
      has_more: true,
    };
    const { fakeFetch } = createFakeFetch(mockPage);

    const result = await listActivities({}, fakeFetch);
    expect(result).toEqual(mockPage);
  });
});

describe("listAllExpenses", () => {
  it("walks every canonical expense page", async () => {
    const urls: string[] = [];
    const fakeFetch = (async (input: string | Request | URL) => {
      const url = String(input);
      urls.push(url);
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () =>
          url.includes("cursor=page-2")
            ? {
                items: [{ ...emptyExpense, id: "second" }],
                next_cursor: null,
                has_more: false,
              }
            : {
                items: [{ ...emptyExpense, id: "first" }],
                next_cursor: "page-2",
                has_more: true,
              },
      };
    }) as typeof fetch;

    const result = await listAllExpenses(
      { from: "2026-01-01", to: "2026-02-01" },
      fakeFetch,
    );

    expect(result.map((expense) => expense.id)).toEqual(["first", "second"]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("limit=100");
    expect(urls[1]).toContain("cursor=page-2");
  });
});

describe("listAllActivities", () => {
  it("walks cursor pages until the complete sweep is loaded", async () => {
    const firstPage: Page<Activity> = {
      items: [{ ...emptyActivity, id: "first" }],
      next_cursor: "page-2",
      has_more: true,
    };
    const secondPage: Page<Activity> = {
      items: [{ ...emptyActivity, id: "second" }],
      next_cursor: null,
      has_more: false,
    };
    const urls: string[] = [];
    const fakeFetch = (async (input: string | Request | URL) => {
      const url = String(input);
      urls.push(url);
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () =>
          url.includes("cursor=page-2") ? secondPage : firstPage,
      };
    }) as typeof fetch;

    const result = await listAllActivities({}, 10, fakeFetch);

    expect(result.map((activity) => activity.id)).toEqual(["first", "second"]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("limit=100");
    expect(urls[1]).toContain("cursor=page-2");
  });

  it("honors the requested item cap", async () => {
    const { fakeFetch } = createFakeFetch({
      items: [
        { ...emptyActivity, id: "first" },
        { ...emptyActivity, id: "second" },
      ],
      next_cursor: "ignored",
      has_more: true,
    });

    const result = await listAllActivities({}, 1, fakeFetch);

    expect(result.map((activity) => activity.id)).toEqual(["first"]);
  });
});

describe("listAllDaily", () => {
  it("walks cursor pages for historical daily data", async () => {
    const firstPage: Page<DailyRow> = {
      items: [{ ...emptyDailyRow, id: "first" }],
      next_cursor: "day-2",
      has_more: true,
    };
    const secondPage: Page<DailyRow> = {
      items: [{ ...emptyDailyRow, id: "second" }],
      next_cursor: null,
      has_more: false,
    };
    const urls: string[] = [];
    const fakeFetch = (async (input: string | Request | URL) => {
      const url = String(input);
      urls.push(url);
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () =>
          url.includes("cursor=day-2") ? secondPage : firstPage,
      };
    }) as typeof fetch;

    const result = await listAllDaily({}, 10, fakeFetch);

    expect(result.map((row) => row.id)).toEqual(["first", "second"]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("/api/v1/daily");
    expect(urls[0]).toContain("limit=100");
    expect(urls[1]).toContain("cursor=day-2");
  });

  it("keeps the single-page daily API available for callers", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({
      items: [],
      next_cursor: null,
      has_more: false,
    });

    await listDaily({ limit: 24 }, fakeFetch);

    expect(getCapturedUrl()).toContain("/api/v1/daily");
    expect(getCapturedUrl()).toContain("limit=24");
  });

  it("requests the canonical daily date index", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch(["2026-08-15"]);
    await getDailyDates(fakeFetch);
    expect(getCapturedUrl()).toBe("/api/v1/daily/dates?timezone=Asia%2FTokyo");
  });
});

describe("getMediaAggregates", () => {
  it("requests the media aggregates endpoint", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getMediaAggregates({}, fakeFetch);

    expect(getCapturedUrl()).toContain("/api/v1/media/aggregates");
  });

  it("sends the same library filters as the media list", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getMediaAggregates(
      { family: "anime", status: "completed", completed_year: 2026 },
      fakeFetch,
    );

    expect(getCapturedUrl()).toContain("family=anime");
    expect(getCapturedUrl()).toContain("status=completed");
    expect(getCapturedUrl()).toContain("completed_year=2026");
  });
});

describe("getMedia", () => {
  it("encodes the media id in the detail path", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getMedia("media_123/unsafe", fakeFetch);

    expect(getCapturedUrl()).toContain("/api/v1/media/media_123%2Funsafe");
  });
});

describe("listMediaEvents", () => {
  it("builds the date-filtered events URL", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await listMediaEvents(
      { from: "2026-01-01", to: "2026-01-31", limit: 20 },
      fakeFetch,
    );

    expect(getCapturedUrl()).toContain("/api/v1/media/events");
    expect(getCapturedUrl()).toContain("from=2026-01-01");
    expect(getCapturedUrl()).toContain("to=2026-01-31");
  });
});

describe("media exact-event API", () => {
  it("posts an exact event to the canonical intake route", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await createMediaEvent(
      {
        media_id: "med_123",
        event_type: "read",
        event_at: "2026-08-15T10:30:00Z",
        idempotency_key: "capture-1",
      },
      fakeFetch,
    );
    expect(getCapturedUrl()).toContain("/api/v1/media/events");
  });

  it("lists provider state changes separately from exact events", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await listMediaChanges({ from: "2026-01-01", limit: 10 }, fakeFetch);
    expect(getCapturedUrl()).toContain("/api/v1/media/changes");
    expect(getCapturedUrl()).toContain("from=2026-01-01");
  });
});

describe("getActivity", () => {
  it("builds correct path with id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getActivity("test-id", fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities/test-id");
  });

  it("encodes special characters in id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch({});
    await getActivity("test id with spaces", fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain(encodeURIComponent("test id with spaces"));
    expect(url).not.toContain("test id with spaces");
  });

  it("returns the activity object", async () => {
    const mockActivity: Activity = {
      id: "act1",
      sport_type: "run",
      title: "Morning Run",
      started_at: "2024-01-01T08:00:00Z",
      timezone: "UTC",
      distance_m: 5000,
      source_kind: "manual",
      first_raw_file_id: "file1",
      created_at: "2024-01-01T08:00:00Z",
      updated_at: "2024-01-01T08:00:00Z",
    };
    const { fakeFetch } = createFakeFetch(mockActivity);

    const result = await getActivity("test-id", fakeFetch);
    expect(result).toEqual(mockActivity);
  });
});

describe("getActivityRoute", () => {
  it("builds correct path with id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await getActivityRoute("test-id", fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities/test-id/route");
  });

  it("encodes special characters in id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await getActivityRoute("test/id", fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain(encodeURIComponent("test/id"));
  });

  it("returns route points array", async () => {
    const mockRoute: RoutePoint[] = [
      {
        seq: 1,
        lat: 51.5,
        lon: -0.1,
        elevation_m: 100,
        distance_m: 0,
        speed_mps: 0,
      },
      {
        seq: 2,
        lat: 51.51,
        lon: -0.11,
        elevation_m: 105,
        distance_m: 100,
        speed_mps: 5,
      },
    ];
    const { fakeFetch } = createFakeFetch(mockRoute);

    const result = await getActivityRoute("test-id", fakeFetch);
    expect(result).toEqual(mockRoute);
  });
});

describe("getActivitySamplings", () => {
  it("builds correct path with id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await getActivitySamplings("test-id", undefined, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities/test-id/samplings");
  });

  it("encodes special characters in id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await getActivitySamplings("test?id", undefined, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain(encodeURIComponent("test?id"));
  });

  it("returns sampling points array", async () => {
    const mockSamplings: SamplingPoint[] = [
      {
        id: "samp1",
        sampling_type: "heart_rate",
        ts: "2024-01-01T08:00:00Z",
        value: 120,
        unit: "bpm",
      },
      {
        id: "samp2",
        sampling_type: "heart_rate",
        ts: "2024-01-01T08:01:00Z",
        value: 125,
        unit: "bpm",
      },
    ];
    const { fakeFetch } = createFakeFetch(mockSamplings);

    const result = await getActivitySamplings("test-id", undefined, fakeFetch);
    expect(result).toEqual(mockSamplings);
  });
});

describe("getActivityLaps", () => {
  it("builds correct path with id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await getActivityLaps("test-id", fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities/test-id/laps");
  });

  it("encodes special characters in id", async () => {
    const { fakeFetch, getCapturedUrl } = createFakeFetch([]);
    await getActivityLaps("test&id", fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain(encodeURIComponent("test&id"));
  });

  it("returns laps array", async () => {
    const mockLaps: Lap[] = [
      {
        id: "lap1",
        lap_no: 1,
        distance_m: 1000,
        duration_s: 300,
        avg_hr: 120,
        avg_pace_s_per_km: 300,
      },
      {
        id: "lap2",
        lap_no: 2,
        distance_m: 1000,
        duration_s: 295,
        avg_hr: 125,
        avg_pace_s_per_km: 295,
      },
    ];
    const { fakeFetch } = createFakeFetch(mockLaps);

    const result = await getActivityLaps("test-id", fakeFetch);
    expect(result).toEqual(mockLaps);
  });
});

describe("getActivitySummary", () => {
  it("builds correct path", async () => {
    const mockSummary: Summary = {
      totals: {
        activity_count: 0,
        distance_m: 0,
        distance_known_count: 0,
        distance_unknown_count: 0,
        duration_s: 0,
        elevation_gain_m: 0,
      },
      by_year: [],
      by_month: [],
      by_sport: [],
    };
    const { fakeFetch, getCapturedUrl } = createFakeFetch(mockSummary);
    await getActivitySummary({}, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities/summary");
  });

  it("returns the summary object", async () => {
    const mockSummary: Summary = {
      totals: {
        activity_count: 10,
        distance_m: 50000,
        distance_known_count: 10,
        distance_unknown_count: 0,
        duration_s: 18000,
        elevation_gain_m: 0,
      },
      by_year: [
        {
          key: "2026",
          activity_count: 10,
          distance_m: 50000,
          distance_known_count: 10,
          distance_unknown_count: 0,
          duration_s: 18000,
          elevation_gain_m: 0,
        },
      ],
      by_month: [
        {
          key: "2026-07",
          activity_count: 5,
          distance_m: 25000,
          distance_known_count: 5,
          distance_unknown_count: 0,
          duration_s: 9000,
          elevation_gain_m: 0,
        },
      ],
      by_sport: [
        {
          key: "run",
          activity_count: 8,
          distance_m: 40000,
          distance_known_count: 8,
          distance_unknown_count: 0,
          duration_s: 14000,
          elevation_gain_m: 0,
        },
      ],
    };
    const { fakeFetch } = createFakeFetch(mockSummary);

    const result = await getActivitySummary({}, fakeFetch);
    expect(result).toEqual(mockSummary);
  });

  it("encodes year and sport params", async () => {
    const mockSummary: Summary = {
      totals: {
        activity_count: 0,
        distance_m: 0,
        distance_known_count: 0,
        distance_unknown_count: 0,
        duration_s: 0,
        elevation_gain_m: 0,
      },
      by_year: [],
      by_month: [],
      by_sport: [],
    };
    const { fakeFetch, getCapturedUrl } = createFakeFetch(mockSummary);
    await getActivitySummary({ year: "2025", sport: "run" }, fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("year=2025");
    expect(url).toContain("sport=run");
  });
});

describe("getActivityOverview", () => {
  it("encodes the projection controls and returns the canonical shape", async () => {
    const mockOverview: ActivityOverview = {
      summary: {
        totals: {
          activity_count: 1,
          distance_m: 1000,
          distance_known_count: 1,
          distance_unknown_count: 0,
          duration_s: 600,
          elevation_gain_m: 0,
        },
        by_year: [],
        by_month: [],
        by_sport: [],
      },
      active_days: [{ day: "2026-08-15", activity_count: 1 }],
      sports_by_month: [],
      recent: [],
      current_streak: 1,
    };
    const { fakeFetch, getCapturedUrl } = createFakeFetch(mockOverview);

    const result = await getActivityOverview(
      { recent: 5, timezone: "Asia/Tokyo" },
      fakeFetch,
    );

    expect(result).toEqual(mockOverview);
    expect(getCapturedUrl()).toContain("/api/v1/activities/overview");
    expect(getCapturedUrl()).toContain("recent=5");
    expect(getCapturedUrl()).toContain("timezone=Asia%2FTokyo");
  });
});

describe("getActivityRoutes", () => {
  it("builds correct path", async () => {
    const emptyCollection: RouteFeatureCollection = {
      type: "FeatureCollection",
      features: [],
    };
    const { fakeFetch, getCapturedUrl } = createFakeFetch(emptyCollection);
    await getActivityRoutes(fakeFetch);

    const url = getCapturedUrl();
    expect(url).toContain("/api/v1/activities/routes");
  });

  it("returns the route feature collection", async () => {
    const mockCollection: RouteFeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-0.1, 51.5],
              [-0.11, 51.51],
            ],
          },
          properties: { sport_type: "run", year: "2026" },
        },
      ],
    };
    const { fakeFetch } = createFakeFetch(mockCollection);

    const result = await getActivityRoutes(fakeFetch);
    expect(result).toEqual(mockCollection);
  });
});

describe("error handling", () => {
  it("rejects when fetch returns ok: false with status and statusText", async () => {
    const { fakeFetch } = createFakeFetch(null, false, 404, "Not Found");

    await expect(listActivities({}, fakeFetch)).rejects.toThrow(
      /request failed: 404 Not Found/,
    );
  });

  it("includes the path in error message", async () => {
    const { fakeFetch } = createFakeFetch(
      null,
      false,
      500,
      "Internal Server Error",
    );

    await expect(getActivity("test-id", fakeFetch)).rejects.toThrow(
      /request failed: 500 Internal Server Error/,
    );
  });

  it("handles 403 Forbidden errors", async () => {
    const { fakeFetch } = createFakeFetch(null, false, 403, "Forbidden");

    await expect(getActivityRoute("restricted-id", fakeFetch)).rejects.toThrow(
      /request failed: 403 Forbidden/,
    );
  });
});
