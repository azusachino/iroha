// Wire shapes the server returns, re-exported from @iroha/shared. The
// request functions below are split by domain under ./api/ and re-exported
// here so `$lib/api` stays the one import path callers know.

export type {
  Activity,
  ActivityActiveDay,
  ActivitySportMonth,
  ActivityDisplaySummary,
  ActivityOverview,
  ActivitySummary,
  ActivitySummaryBucket as SummaryBucket,
  ActivitySummaryTotals as SummaryTotals,
  ActivitySummary as Summary,
  Lap,
  ListActivitiesParams,
  RouteFeature,
  RouteFeatureCollection,
  RouteFeatureProperties,
  RoutePoint,
  SamplingPoint,
} from "@iroha/shared/domain/activity";
export type { MetricSeriesResponse } from "@iroha/shared/components/metric-series";
export type {
  DailyAggregateBucket,
  DailyAggregates,
  DailyDates,
  DailyMetricAggregate,
  DailyRing,
  DailyRow,
  ListDailyParams,
} from "@iroha/shared/domain/daily";
export type {
  MediaAggregates,
  MediaChange,
  MediaChangePage,
  MediaDaySection,
  MediaCompletionBucket,
  MediaDetail,
  MediaEvent,
  MediaEventInput,
  MediaEventPage,
  MediaHomeEvent,
  MediaPage,
  MediaRow,
  MediaScoreBucket,
  MediaTypeBucket,
} from "@iroha/shared/domain/media";
export type {
  CreateExpenseInput,
  Expense,
  ExpenseCategory,
  ExpenseCurrency,
  ExpenseKind,
  ExpenseInput,
  ExpenseItem,
  ExpenseSource,
  ListExpensesParams,
} from "@iroha/shared/domain/expense";
export type {
  DailyHealthReportData,
  ExpensesReportData,
  MediaReportData,
  MovementReportData,
  MonthlyReport,
  MonthlyReportSeries,
  MonthlyReportSeriesPoint,
  ReportStatus,
  ReportSection,
  SleepReportData,
} from "@iroha/shared/domain/report";
export type {
  ListSleepParams,
  SleepAggregateBucket,
  SleepAggregates,
  SleepOverview,
  SleepSegment,
  SleepSession,
} from "@iroha/shared/domain/sleep";
export type {
  Connection,
  ConnectionAction,
  ConnectionCoverage,
  ConnectionImport,
  ConnectionList,
  ConnectionReceipt,
  MatchingDecision,
  MatchingDecisionInput,
} from "@iroha/shared/domain/connections";

// Types mirror the iroha-server read API JSON contract (snake_case).
// Optional fields use `?` because the server omits them when absent.

export {
  ApiError,
  UNAUTHENTICATED_EVENT,
  deleteJSON,
  putJSON,
  setCsrfToken,
  type Page,
  type RequestOptions,
} from "./api/http";
export * from "./api/metrics";
export * from "./api/connections";
export * from "./api/reports";
export * from "./api/daily";
export * from "./api/tasks";
export * from "./api/jobs";
export * from "./api/expenses";
export * from "./api/activities";
export * from "./api/media";
export * from "./api/sleep";
export * from "./api/auth";
export * from "./api/admin";
