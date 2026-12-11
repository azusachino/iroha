import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { COMMANDS, UsageError, parse } from "./iroha_cli/args.ts";
import {
  ApiError,
  IrohaClient,
  TransportError,
  apiBaseFromEnvironment,
  prepareExpenseCreateInput,
  readJsonInput,
} from "./iroha_cli/client.ts";
import {
  connectionTable,
  expenseTable,
  metricSeriesTable,
  monthlyReportTable,
} from "./iroha_cli/tables.ts";

function tempFile(content: string): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "iroha-cli-"));
  const file = path.join(directory, "input.json");
  fs.writeFileSync(file, content);
  return file;
}

describe("iroha_cli client", () => {
  test("api base comes from the environment", () => {
    expect(apiBaseFromEnvironment({ IROHA_API_BASE: "http://api.test/" })).toBe("http://api.test");
  });

  test("request returns response bytes unchanged", async () => {
    const body = '{"id":"e1","amount_minor":650}';
    const client = new IrohaClient({
      baseUrl: "http://api.test",
      fetcher: async () => new Response(body, { status: 200 }),
    });
    const bytes = await client.requestBytes("GET", "/api/v1/expenses/e1");
    expect(new TextDecoder().decode(bytes)).toBe(body);
  });

  test("request sends the JSON body without reformatting", async () => {
    let seen = "";
    const client = new IrohaClient({
      baseUrl: "http://api.test",
      fetcher: async (_url, init) => {
        seen = String(init?.body ?? "");
        return new Response("{}", { status: 201 });
      },
    });
    await client.requestWithStatus("POST", "/api/v1/expenses", '{"a": 1}');
    expect(seen).toBe('{"a": 1}');
  });

  test("upload uses multipart with the cli source", async () => {
    let form: FormData | undefined;
    const client = new IrohaClient({
      baseUrl: "http://api.test",
      fetcher: async (_url, init) => {
        form = init?.body as FormData;
        return new Response('{"id":"raw-1"}', { status: 201 });
      },
    });
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "iroha-upload-")), "export.zip");
    fs.writeFileSync(file, "bytes");
    await client.uploadFile(file, "apple_health_export");
    expect(form?.get("source_kind")).toBe("apple_health_export");
    expect(form?.get("uploaded_via")).toBe("cli");
    expect(form?.get("file")).toBeInstanceOf(Blob);
  });

  test("structured api error is preserved", async () => {
    const client = new IrohaClient({
      baseUrl: "http://api.test",
      fetcher: async () =>
        Response.json({ code: "not_found", message: "missing", request_id: "req-1" }, { status: 404 }),
    });
    const error = await client.requestBytes("GET", "/api/v1/expenses/x").catch((thrown) => thrown);
    expect(error).toBeInstanceOf(ApiError);
    expect([error.status, error.code, error.requestId]).toEqual([404, "not_found", "req-1"]);
    expect(error.message).toContain("request_id=req-1");
  });

  test("transport error is distinct from an api error", async () => {
    const client = new IrohaClient({
      baseUrl: "http://api.test",
      fetcher: async () => {
        throw new Error("connection refused");
      },
    });
    await expect(client.requestBytes("GET", "/api/v1/expenses/x")).rejects.toBeInstanceOf(
      TransportError,
    );
  });

  test("json input preserves file bytes and validates json", async () => {
    const file = tempFile('{"amount_minor": 650}\n');
    expect(new TextDecoder().decode(await readJsonInput(file))).toBe('{"amount_minor": 650}\n');
    await expect(readJsonInput(tempFile("{oops"))).rejects.toThrow(/invalid/);
    await expect(readJsonInput(tempFile("  "))).rejects.toThrow(/empty/);
  });

  test("expense create adds a hash ref and persists it", async () => {
    const file = tempFile('{"amount_minor":650,"currency":"JPY"}');
    const body = await prepareExpenseCreateInput(file);
    const value = JSON.parse(body) as { source: { kind: string; ref: string } };
    expect(value.source.kind).toBe("cli");
    expect(value.source.ref).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual(value);
  });

  test("explicit source ref is written to the draft", async () => {
    const file = tempFile('{"amount_minor":650}');
    const body = await prepareExpenseCreateInput(file, "paypay-1");
    expect((JSON.parse(body) as { source: { ref: string } }).source.ref).toBe("paypay-1");
  });
});

describe("iroha_cli tables", () => {
  const expense = {
    id: "e1",
    occurred_on: "2026-07-31",
    currency: "JPY",
    amount_minor: 650,
    category: "food",
    merchant: "吉野家",
  };

  test("expense table has stable columns for a list and a single row", () => {
    for (const value of [expense, { items: [expense] }]) {
      const [header, rule, row] = expenseTable(value).trimEnd().split("\n");
      expect(header).toBe("id  occurred_on  currency  amount_minor  category  merchant");
      expect(rule.startsWith("--")).toBe(true);
      expect(row).toContain("e1");
    }
  });

  test("monthly report table is presentation only", () => {
    const text = monthlyReportTable({
      period: { month: "2026-07", timezone: "Asia/Tokyo" },
      sections: {
        movement: { state: "observed", data: { activity_count: 3, distance_m: 1200 } },
        media: { state: "empty", data: null },
      },
    });
    expect(text.startsWith("period: 2026-07 (Asia/Tokyo)\n")).toBe(true);
    expect(text).toContain("activities=3 distance_m=1200");
  });

  test("metric series table keeps the minor value and dimensions", () => {
    const text = metricSeriesTable({
      metric_id: "expense_total",
      period: { timezone: "Asia/Tokyo" },
      series: [{ dimensions: { currency: "JPY" }, points: [{ period: "2026-07", value_minor: 650 }] }],
    });
    expect(text).toContain("metric: expense_total (Asia/Tokyo)");
    expect(text).toContain("currency=JPY");
    expect(text).toContain("650");
  });

  test("connection table lists advertised actions", () => {
    const text = connectionTable({
      connections: [
        {
          provider: "bangumi",
          instance_key: "primary",
          operation: "sync",
          collection: "anime",
          next_actions: [{ kind: "refresh" }],
        },
      ],
    });
    expect(text).toContain("refresh");
  });
});

describe("iroha_cli args", () => {
  test("every command keeps its format default", () => {
    for (const [key, spec] of Object.entries(COMMANDS)) {
      const format = spec.flags.format;
      expect(`${key} ${format.kind}`).toContain("enum");
    }
  });

  test("repeatable dimensions and required flags are enforced", () => {
    const parsed = parse([
      "metric",
      "series",
      "expense_total",
      "--from",
      "2026-01-01",
      "--to",
      "2026-02-01",
      "--grain",
      "month",
      "--dimension",
      "currency:JPY",
      "--dimension",
      "category:food",
    ]);
    expect(parsed.values.dimension).toEqual(["currency:JPY", "category:food"]);
    expect(() => parse(["metric", "series", "expense_total", "--from", "x"])).toThrow(UsageError);
    expect(() => parse(["metric", "nowhere"])).toThrow(/unsupported resource/);
    expect(() => parse(["report", "monthly", "--month", "2026-07", "--format", "xml"])).toThrow(
      /must be one of/,
    );
  });

  test("api base flag wins over the environment", () => {
    expect(parse(["--api-base", "http://flag.test", "metric", "list"]).apiBase).toBe(
      "http://flag.test",
    );
  });
});
