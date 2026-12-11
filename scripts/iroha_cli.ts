#!/usr/bin/env bun
/** Thin command-line client for the private Iroha API. */

import { HelpRequested, USAGE, UsageError, parse } from "./iroha_cli/args.ts";
import {
  CliError,
  IrohaClient,
  TIMEZONE_ENV,
  jsonValue,
  loggedInClient,
  prepareExpenseCreateInput,
  readJsonInput,
  writeResponse,
} from "./iroha_cli/client.ts";
import {
  connectionTable,
  expenseTable,
  metricSeriesTable,
  metricTable,
  monthlyReportTable,
} from "./iroha_cli/tables.ts";

type Values = Record<string, string | number | string[]>;
type Named = Record<string, string>;

function queryPath(path: string, values: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) {
      query.set(key, String(value));
    }
  }
  const encoded = query.toString();
  return encoded ? `${path}?${encoded}` : path;
}

async function outputResult(
  data: Uint8Array,
  format: string,
  formatter?: (value: unknown) => string,
): Promise<void> {
  if (data.length === 0) {
    return;
  }
  if (format === "json") {
    await writeResponse(data);
    return;
  }
  if (!formatter) {
    throw new CliError("table output is not supported for this command");
  }
  await Bun.write(Bun.stdout, formatter(jsonValue(data)));
}

async function runImport(values: Values, named: Named, client: IrohaClient): Promise<number> {
  const rawFile = jsonValue(await client.uploadFile(named.path, String(values.kind)));
  if (typeof rawFile !== "object" || rawFile === null || !(rawFile as { id?: string }).id) {
    throw new CliError("Iroha returned an unexpected raw-file response");
  }
  const body = JSON.stringify({
    raw_file_id: (rawFile as { id: string }).id,
    parser_kind: values.kind,
  });
  await outputResult(await client.requestBytes("POST", "/api/v1/imports/", body), String(values.format));
  return 0;
}

async function runRead(values: Values, named: Named, client: IrohaClient, resource: string): Promise<number> {
  let path: string;
  if (resource === "activity") {
    path =
      named.id !== undefined
        ? `/api/v1/activities/${named.id}`
        : queryPath("/api/v1/activities/", {
            started_from: values.from_date,
            started_to: values.to,
            sport_type: values.sport,
            limit: values.limit,
            cursor: values.cursor,
          });
  } else if (resource === "sleep") {
    path =
      named.id !== undefined
        ? `/api/v1/sleep/${named.id}`
        : queryPath("/api/v1/sleep/", {
            from: values.from_date,
            to: values.to,
            limit: values.limit,
            cursor: values.cursor,
          });
  } else if (resource === "daily") {
    path = queryPath("/api/v1/daily/", {
      from: values.from_date,
      to: values.to,
      limit: values.limit,
      cursor: values.cursor,
    });
  } else {
    path =
      named.id !== undefined
        ? `/api/v1/media/${named.id}`
        : queryPath("/api/v1/media/", {
            family: values.family,
            media_type: values.media_type,
            completed_year: values.completed_year,
            limit: values.limit,
            cursor: values.cursor,
          });
  }
  await outputResult(await client.requestBytes("GET", path), String(values.format));
  return 0;
}

async function runExpense(values: Values, named: Named, client: IrohaClient, action: string): Promise<number> {
  const format = String(values.format);
  if (action === "create") {
    const body = await prepareExpenseCreateInput(String(values.input), values.source_ref as string | undefined);
    await outputResult(await client.requestBytes("POST", "/api/v1/expenses", body), format, expenseTable);
    return 0;
  }
  if (action === "list") {
    const path = queryPath("/api/v1/expenses", {
      from: values.from_date,
      to: values.to,
      currency: values.currency,
      category: values.category,
      limit: values.limit,
      cursor: values.cursor,
    });
    await outputResult(await client.requestBytes("GET", path), format, expenseTable);
    return 0;
  }
  if (action === "get") {
    await outputResult(
      await client.requestBytes("GET", `/api/v1/expenses/${named.expense_id}`),
      format,
      expenseTable,
    );
    return 0;
  }
  if (action === "update") {
    const body = await readJsonInput(String(values.input));
    await outputResult(
      await client.requestBytes("PUT", `/api/v1/expenses/${named.expense_id}`, body),
      format,
      expenseTable,
    );
    return 0;
  }
  await client.requestBytes("DELETE", `/api/v1/expenses/${named.expense_id}`);
  return 0;
}

async function runReport(values: Values, client: IrohaClient): Promise<number> {
  const timezone = (values.timezone as string | undefined) ?? process.env[TIMEZONE_ENV];
  const path = queryPath("/api/v1/reports/monthly", { month: values.month, timezone });
  await outputResult(await client.requestBytes("GET", path), String(values.format), monthlyReportTable);
  return 0;
}

async function runMetric(values: Values, named: Named, client: IrohaClient, action: string): Promise<number> {
  const format = String(values.format);
  if (action === "list") {
    await outputResult(await client.requestBytes("GET", "/api/v1/metrics"), format, metricTable);
    return 0;
  }
  if (action === "get") {
    await outputResult(
      await client.requestBytes("GET", `/api/v1/metrics/${named.metric_id}`),
      format,
      metricTable,
    );
    return 0;
  }
  const query = new URLSearchParams();
  query.set("from", String(values.from_date));
  query.set("to", String(values.to));
  query.set("grain", String(values.grain));
  if (values.timezone !== undefined) {
    query.set("timezone", String(values.timezone));
  }
  for (const dimension of (values.dimension as string[] | undefined) ?? []) {
    query.append("dimension", dimension);
  }
  const path = `/api/v1/metrics/${named.metric_id}/series?${query.toString()}`;
  await outputResult(await client.requestBytes("GET", path), format, metricSeriesTable);
  return 0;
}

async function runConnection(values: Values, named: Named, client: IrohaClient, action: string): Promise<number> {
  if (action === "list") {
    await outputResult(
      await client.requestBytes("GET", "/api/v1/connections"),
      String(values.format),
      connectionTable,
    );
    return 0;
  }
  if (!named.path.startsWith("/api/v1/")) {
    throw new CliError("connection action path must start with /api/v1/");
  }
  const body = values.input === undefined ? undefined : await readJsonInput(String(values.input));
  await outputResult(await client.requestBytes("POST", named.path, body), String(values.format));
  return 0;
}

async function runMediaWrite(values: Values, named: Named, client: IrohaClient): Promise<number> {
  const body = JSON.stringify({
    provider: named.provider,
    external_id: named.external_id,
    target_item_id: named.target_item_id,
    decision_kind: values.decision_kind,
  });
  await outputResult(
    await client.requestBytes("POST", "/api/v1/media/matching-decisions", body),
    String(values.format),
  );
  return 0;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let parsed;
  try {
    parsed = parse(argv);
  } catch (error) {
    if (error instanceof HelpRequested) {
      console.log(USAGE);
      return 0;
    }
    throw error;
  }
  const { resource, action, values, positional } = parsed;
  const client = await loggedInClient(parsed.apiBase);
  if (resource === "import") {
    return runImport(values, positional, client);
  }
  if (["activity", "sleep", "daily", "media"].includes(resource)) {
    return runRead(values, positional, client, resource);
  }
  if (resource === "expense") {
    return runExpense(values, positional, client, action);
  }
  if (resource === "report") {
    return runReport(values, client);
  }
  if (resource === "metric") {
    return runMetric(values, positional, client, action);
  }
  if (resource === "connection") {
    return runConnection(values, positional, client, action);
  }
  if (resource === "media-write") {
    return runMediaWrite(values, positional, client);
  }
  throw new CliError(`unsupported resource: ${resource}`);
}

if (import.meta.main) {
  try {
    process.exit(await main());
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`iroha-cli: ${error.message}`);
      console.error(USAGE);
      process.exit(2);
    }
    if (error instanceof CliError) {
      console.error(`iroha-cli: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}
