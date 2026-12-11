#!/usr/bin/env bun
/** Verify the deployed k3s report cache with read-only HTTP requests. */

import path from "node:path";

import { type Getter, login, ownerGetter } from "./iroha_auth.ts";

export const DEFAULT_API_BASE = "https://iroha.h.azusachino.com";
export const DEFAULT_MONTH = "2099-01";
export const REPORT_PATH = "/api/v1/reports/monthly";
export const CACHE_HEADER = "X-Iroha-Cache";
export const REPORT_SCHEMA = "monthly-report.v1";
export const USAGE = `usage: bun scripts/k3s_cache_smoke.ts [--api-base URL] [--month YYYY-MM]
       [--timezone TZ] [--timeout-s N]`;

export function reportUrl(apiBase: string, month: string, timezone?: string): string {
  const query = new URLSearchParams({ month });
  if (timezone) {
    query.set("timezone", timezone);
  }
  return `${apiBase.replace(/\/$/, "")}${REPORT_PATH}?${query.toString()}`;
}

async function fetchReport(get: Getter, url: string, timeoutMs: number): Promise<Response> {
  const response = await get(url, timeoutMs);
  if (response.status !== 200) {
    const detail = (await response.text()).slice(0, 200).replaceAll("\n", " ");
    throw new Error(`${url} returned HTTP ${response.status}: ${detail}`);
  }
  let payload: unknown;
  try {
    payload = await response.clone().json();
  } catch {
    throw new Error(`${url} returned invalid JSON`);
  }
  const schema = (payload as { schema?: string } | null)?.schema;
  if (typeof payload !== "object" || payload === null || schema !== REPORT_SCHEMA) {
    throw new Error(`${url} returned an unexpected report schema`);
  }
  return response;
}

export interface CacheResult {
  url: string;
  first: string;
  second: string;
}

export async function verifyCache(
  get: Getter,
  apiBase: string,
  month: string,
  timezone?: string,
  timeoutMs = 10_000,
): Promise<CacheResult> {
  const requestUrl = reportUrl(apiBase, month, timezone);
  const first = await fetchReport(get, requestUrl, timeoutMs);
  const second = await fetchReport(get, requestUrl, timeoutMs);
  const firstState = first.headers.get(CACHE_HEADER) ?? "";
  const secondState = second.headers.get(CACHE_HEADER) ?? "";

  if (firstState !== "MISS" && firstState !== "HIT") {
    throw new Error(`first cache state = '${firstState}', want MISS or HIT`);
  }
  if (secondState !== "HIT") {
    throw new Error(`second cache state = '${secondState}', want HIT`);
  }
  if ((await first.text()) !== (await second.text())) {
    throw new Error("cached report body differs from the first response");
  }

  console.log(`k3s cache smoke passed: ${firstState} -> ${secondState} ${REPORT_PATH}`);
  return { url: requestUrl, first: firstState, second: secondState };
}

interface Options {
  apiBase: string;
  month: string;
  timezone?: string;
  timeoutS: number;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    apiBase: process.env.IROHA_K3S_API_BASE ?? DEFAULT_API_BASE,
    month: process.env.IROHA_CACHE_SMOKE_MONTH ?? DEFAULT_MONTH,
    timeoutS: 10,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    const take = (): string => {
      index += 1;
      if (value === undefined) {
        throw new Error(`${arg} requires a value`);
      }
      return value;
    };
    if (arg === "--api-base") {
      options.apiBase = take();
    } else if (arg === "--month") {
      options.month = take();
    } else if (arg === "--timezone") {
      options.timezone = take();
    } else if (arg === "--timeout-s") {
      options.timeoutS = Number.parseFloat(take());
    } else if (arg.startsWith("--")) {
      throw new Error(`unrecognized argument: ${arg}`);
    }
  }
  return options;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`k3s cache smoke failed: ${(error as Error).message}`);
    console.error(USAGE);
    return 2;
  }
  try {
    const session = await login(options.apiBase);
    await verifyCache(
      ownerGetter(session),
      options.apiBase,
      options.month,
      options.timezone,
      options.timeoutS * 1000,
    );
  } catch (error) {
    console.error(`k3s cache smoke failed: ${(error as Error).message}`);
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}
