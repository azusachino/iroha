import type {
  MonthlyReport,
  MonthlyReportSeries,
} from "@iroha/shared/domain/report";

import { getJSON, setTimezone, type RequestOptions } from "./http";

export function getMonthlyReport(
  month: string,
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<MonthlyReport> {
  const query = new URLSearchParams({ date: month });
  setTimezone(query);
  return getJSON<MonthlyReport>(
    `/api/v1/reports/monthly?${query.toString()}`,
    fetchFnOrOptions,
  );
}

export function getMonthlyReportSeries(
  endMonth: string,
  months = 12,
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<MonthlyReportSeries> {
  const query = new URLSearchParams({ date: endMonth, months: String(months) });
  setTimezone(query);
  return getJSON<MonthlyReportSeries>(
    `/api/v1/reports/monthly-series?${query.toString()}`,
    fetchFnOrOptions,
  );
}
