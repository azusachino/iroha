import type { ReportEvidenceRow, ReportThemeProps } from "../../domain/report";
import { reportPeriodDays, reportSectionData } from "../../domain/report";
import type { PanelRow } from "../../components/metric-panel";
import { formatMetricValue } from "../../format/format";
import { DISPLAY_LOCALE } from "../../format/locale";
import { healthMetricLabel } from "../../domain/health-metric-labels";
import { healthPanelRows } from "../../domain/health-panel-rows";
import { sportColorVar, sportLabel } from "../../domain/sport";
import { sportIcon } from "../../domain/sport-icons";
import { categoryColorVar } from "../../domain/category-color";
import { sleepStageColor } from "../../domain/sleep-stages";
import { expenseCategoryLabel } from "../../view-contracts/expense-view";
import { expenseCategoryIcon } from "../../domain/expense-icons";

type Report = ReportThemeProps["report"];
type MovementSection = Report["sections"]["movement"]["data"];
type SleepSection = Report["sections"]["sleep"]["data"];
type HealthSection = Report["sections"]["daily_health"]["data"];
type MediaSection = Report["sections"]["media"]["data"];
type ExpensesSection = Report["sections"]["expenses"]["data"];

/** The focal band's primary metric, structurally FocalBand's FocalPrimaryMetric. */
export interface ReportViewPrimaryMetric {
  label: string;
  value: string;
  unit?: string;
  detail?: string;
}

/** The focal band's secondary item, structurally FocalBand's FocalSecondaryItem. */
export interface ReportViewSecondaryItem {
  label: string;
  value: string;
  detail?: string;
}

export interface ReportView {
  month: string;
  movement: MovementSection | undefined;
  sleep: SleepSection | undefined;
  health: HealthSection | undefined;
  media: MediaSection | undefined;
  expenses: ExpensesSection | undefined;
  categoryTotals: NonNullable<ExpensesSection>["by_category"];
  sleepStages: [string, number][];
  periodDays: number;
  healthRows: PanelRow[];
  movementRows: PanelRow[];
  sleepRows: PanelRow[];
  expenseRows: PanelRow[];
  evidence: ReportEvidenceRow[];
  primaryMetric: ReportViewPrimaryMetric | undefined;
  secondaryItems: ReportViewSecondaryItem[];
  emptySections: string[];
}

export function reportNumber(value: number): string {
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    maximumFractionDigits: 1,
  }).format(value);
}

// Sleep stage labels are display strings; the palette is keyed by source stage.
/** The palette color for a sleep-stage label shown in the report chart. */
export function reportStageColor(label: string): string {
  return sleepStageColor(
    label === "Unspecified" ? "asleep_unspecified" : label.toLowerCase(),
  );
}

/**
 * Everything the report composition reads for one month: the section data, the
 * panel rows and evidence behind each chart, and the focal band's summary.
 */
export function reportView({
  report,
  primaryCurrency,
  primaryExponent,
  formatMoney,
  formatDuration,
}: ReportThemeProps): ReportView {
  const month = report.period.month;
  const movement = reportSectionData<MovementSection>(report, "movement");
  const sleep = reportSectionData<SleepSection>(report, "sleep");
  const health = reportSectionData<HealthSection>(report, "daily_health");
  const media = reportSectionData<MediaSection>(report, "media");
  const expenses = reportSectionData<ExpensesSection>(report, "expenses");
  const categoryTotals = [...(expenses?.by_category ?? [])]
    .filter((item) => item.currency === primaryCurrency)
    .sort((left, right) => right.amount_minor - left.amount_minor);
  const sleepStages: [string, number][] = sleep
    ? [
        ["Core", sleep.stage_seconds.core],
        ["Deep", sleep.stage_seconds.deep],
        ["REM", sleep.stage_seconds.rem],
        ["Awake", sleep.stage_seconds.awake],
        ["Unspecified", sleep.stage_seconds.unspecified],
      ]
    : [];
  const periodDays = reportPeriodDays(report);
  const healthRows = healthPanelRows(health?.metric_averages ?? [], periodDays, {
    colored: false,
  });
  const movementRows: PanelRow[] = (movement?.by_sport ?? []).map((item) => ({
    label: sportLabel(item.sport),
    icon: sportIcon(item.sport),
    colorVar: sportColorVar(item.sport),
    value: item.distance_m / 1000,
    display: reportNumber(item.distance_m / 1000) + " km",
  }));
  const sleepRows: PanelRow[] = sleepStages.map(([stage, seconds]) => ({
    label: stage,
    value: seconds / 3600,
    display: reportNumber(seconds / 3600) + "h",
  }));
  const expenseRows: PanelRow[] = categoryTotals.map((item) => ({
    label: expenseCategoryLabel[item.category],
    icon: expenseCategoryIcon(item.category),
    colorVar: categoryColorVar(item.category),
    value: item.amount_minor,
    display: formatMoney(item.amount_minor, primaryCurrency, primaryExponent),
  }));
  const evidence: ReportEvidenceRow[] = [
    ...(health?.metric_averages ?? []).map((item) => ({
      label: "Health · " + healthMetricLabel(item.metric),
      value: formatMetricValue(item.value, item.unit) + " " + item.unit,
      detail: item.observed_days + " observed days",
    })),
    ...(movement?.by_sport ?? []).map((item) => ({
      label: "Movement · " + sportLabel(item.sport),
      value: reportNumber(item.distance_m / 1000) + " km",
      detail: item.activity_count + " activities",
    })),
    ...(sleep
      ? [
          {
            label: "Sleep average",
            value: formatDuration(sleep.average_asleep_s),
            detail:
              Math.round(sleep.average_efficiency * 100) +
              "% efficiency · " +
              sleep.main_sleep_count +
              " main · " +
              sleep.nap_count +
              " naps",
          },
        ]
      : []),
    ...(media
      ? [
          {
            label: "Media events",
            value: media.event_count + " events",
            detail: media.completed_count + " completed",
          },
        ]
      : []),
    ...categoryTotals.map((item) => ({
      label: "Expense · " + expenseCategoryLabel[item.category],
      value: formatMoney(item.amount_minor, primaryCurrency, primaryExponent),
      detail: item.expense_count + " records",
    })),
  ];
  const primaryExpenseTotal =
    expenses?.totals_by_currency.find(
      (item) => item.currency === primaryCurrency,
    ) ?? null;

  const primarySelection: {
    key: "health" | "movement" | "sleep" | "expenses" | "media";
    metric: ReportViewPrimaryMetric;
  } | null = (() => {
    if (health && health.observed_days > 0) {
      return {
        key: "health",
        metric: {
          label: "Observation coverage",
          value: String(health.observed_days),
          unit: `/ ${periodDays} days`,
          detail: `${health.metric_averages.length} health metrics averaged`,
        },
      };
    }
    if (movement && movement.activity_count > 0) {
      return {
        key: "movement",
        metric: {
          label: "Movement",
          value: reportNumber(movement.distance_m / 1000),
          unit: "km",
          detail: `${movement.activity_count} sessions`,
        },
      };
    }
    if (sleep && sleep.session_count > 0) {
      return {
        key: "sleep",
        metric: {
          label: "Sleep",
          value: formatDuration(sleep.average_asleep_s),
          detail: `${Math.round(sleep.average_efficiency * 100)}% efficiency`,
        },
      };
    }
    if (expenses && expenses.expense_count > 0) {
      return {
        key: "expenses",
        metric: {
          label: "Expenses",
          value: primaryExpenseTotal
            ? formatMoney(
                primaryExpenseTotal.amount_minor,
                primaryCurrency,
                primaryExponent,
              )
            : String(expenses.expense_count),
          unit: primaryExpenseTotal ? undefined : "records",
          detail: primaryExpenseTotal
            ? `${expenses.expense_count} records`
            : `No ${primaryCurrency} total`,
        },
      };
    }
    if (media && media.event_count > 0) {
      return {
        key: "media",
        metric: {
          label: "Media",
          value: String(media.event_count),
          unit: "events",
          detail: `${media.completed_count} completed`,
        },
      };
    }
    return null;
  })();

  const items: ReportViewSecondaryItem[] = [];
  if (
    primarySelection?.key !== "movement" &&
    movement &&
    movement.activity_count > 0
  ) {
    items.push({
      label: "Movement",
      value: `${reportNumber(movement.distance_m / 1000)} km`,
      detail: `${movement.activity_count} sessions`,
    });
  }
  if (primarySelection?.key !== "sleep" && sleep && sleep.session_count > 0) {
    items.push({
      label: "Sleep",
      value: formatDuration(sleep.average_asleep_s),
      detail: `${Math.round(sleep.average_efficiency * 100)}% efficiency`,
    });
  }
  if (
    primarySelection?.key !== "expenses" &&
    expenses &&
    expenses.expense_count > 0
  ) {
    items.push({
      label: "Expenses",
      value: primaryExpenseTotal
        ? formatMoney(
            primaryExpenseTotal.amount_minor,
            primaryCurrency,
            primaryExponent,
          )
        : `${expenses.expense_count} records`,
      detail: primaryExpenseTotal
        ? `${expenses.expense_count} records`
        : `No ${primaryCurrency} total`,
    });
  }
  if (primarySelection?.key !== "media" && media && media.event_count > 0) {
    items.push({
      label: "Media",
      value: `${media.event_count} events`,
      detail: `${media.completed_count} completed`,
    });
  }

  const emptySections: string[] = [];
  if (!health?.metric_averages.length) emptySections.push("Daily health");
  if (!categoryTotals.length) emptySections.push("Expenses");
  if (!movement?.by_sport.length) emptySections.push("Movement");
  if (!sleep) emptySections.push("Sleep");
  if (!media?.by_kind.length) emptySections.push("Media");

  return {
    month,
    movement,
    sleep,
    health,
    media,
    expenses,
    categoryTotals,
    sleepStages,
    periodDays,
    healthRows,
    movementRows,
    sleepRows,
    expenseRows,
    evidence,
    primaryMetric: primarySelection?.metric,
    secondaryItems: items.slice(0, 3),
    emptySections,
  };
}
