<script lang="ts">
  import BarChart from "../components/BarChart.svelte";
  import CoverageBars from "../../components/CoverageBars.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import FocalBand, {
    type FocalPrimaryMetric,
    type FocalSecondaryItem,
  } from "../../components/FocalBand.svelte";
  import IconLegend from "../../components/IconLegend.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import ReportCoverage from "../components/ReportCoverage.svelte";
  import ReportReceipt from "../components/ReportReceipt.svelte";
  import type { ReportEvidenceRow } from "../../domain/report";
  import type { DesignLanguage } from "../../theme/themes";
  import ReportFactGrid from "../components/ReportFactGrid.svelte";
  import ReportMetricCard from "../components/ReportMetricCard.svelte";
  import MetricPanel from "../../components/MetricPanel.svelte";
  import type { PanelRow } from "../../components/metric-panel";
  import { formatMetricValue } from "../../format/format";
  import { healthMetricLabel } from "../../domain/health-metric-labels";
  import { healthPanelRows } from "../../domain/health-panel-rows";
  import { sportColor, sportColorVar, sportLabel } from "../../domain/sport";
  import { categoryColor, categoryColorVar } from "../../domain/category-color";
  import { sleepStageColor } from "../../domain/sleep-stages";
  import { sportIcon } from "../../domain/sport-icons";
  import { expenseCategoryLabel } from "../../view-contracts/expense-view";
  import { expenseCategoryIcon } from "../../domain/expense-icons";
  import {
    reportPeriodDays,
    reportSectionData,
    type ReportThemeProps,
  } from "../../domain/report";

  let {
    report,
    primaryCurrency,
    primaryExponent,
    formatMoney,
    formatDuration,
    theme,
  }: ReportThemeProps & { theme: DesignLanguage } = $props();

  const month = $derived(report.period.month);
  const movement = $derived(
    reportSectionData<
      ReportThemeProps["report"]["sections"]["movement"]["data"]
    >(report, "movement"),
  );
  const sleep = $derived(
    reportSectionData<ReportThemeProps["report"]["sections"]["sleep"]["data"]>(
      report,
      "sleep",
    ),
  );
  const health = $derived(
    reportSectionData<
      ReportThemeProps["report"]["sections"]["daily_health"]["data"]
    >(report, "daily_health"),
  );
  const media = $derived(
    reportSectionData<ReportThemeProps["report"]["sections"]["media"]["data"]>(
      report,
      "media",
    ),
  );
  const expenses = $derived(
    reportSectionData<
      ReportThemeProps["report"]["sections"]["expenses"]["data"]
    >(report, "expenses"),
  );
  const categoryTotals = $derived(
    [...(expenses?.by_category ?? [])]
      .filter((item) => item.currency === primaryCurrency)
      .sort((left, right) => right.amount_minor - left.amount_minor),
  );
  const sleepStages = $derived<[string, number][]>(
    sleep
      ? [
          ["Core", sleep.stage_seconds.core],
          ["Deep", sleep.stage_seconds.deep],
          ["REM", sleep.stage_seconds.rem],
          ["Awake", sleep.stage_seconds.awake],
          ["Unspecified", sleep.stage_seconds.unspecified],
        ]
      : [],
  );
  const periodDays = $derived(reportPeriodDays(report));
  const healthRows = $derived<PanelRow[]>(
    healthPanelRows(health?.metric_averages ?? [], periodDays, {
      colored: false,
    }),
  );
  const movementRows = $derived<PanelRow[]>(
    (movement?.by_sport ?? []).map((item) => ({
      label: sportLabel(item.sport),
      icon: sportIcon(item.sport),
      colorVar: sportColorVar(item.sport),
      value: item.distance_m / 1000,
      display: number(item.distance_m / 1000) + " km",
    })),
  );
  // Sleep stage labels are display strings; the palette is keyed by source stage.
  function stageColor(label: string): string {
    return sleepStageColor(
      label === "Unspecified" ? "asleep_unspecified" : label.toLowerCase(),
    );
  }
  const sleepRows = $derived<PanelRow[]>(
    sleepStages.map(([stage, seconds]) => ({
      label: stage,
      value: seconds / 3600,
      display: number(seconds / 3600) + "h",
    })),
  );
  const expenseRows = $derived<PanelRow[]>(
    categoryTotals.map((item) => ({
      label: expenseCategoryLabel[item.category],
      icon: expenseCategoryIcon(item.category),
      colorVar: categoryColorVar(item.category),
      value: item.amount_minor,
      display: formatMoney(item.amount_minor, primaryCurrency, primaryExponent),
    })),
  );
  const evidence = $derived<ReportEvidenceRow[]>([
    ...(health?.metric_averages ?? []).map((item) => ({
      label: "Health · " + healthMetricLabel(item.metric),
      value: formatMetricValue(item.value, item.unit) + " " + item.unit,
      detail: item.observed_days + " observed days",
    })),
    ...(movement?.by_sport ?? []).map((item) => ({
      label: "Movement · " + sportLabel(item.sport),
      value: number(item.distance_m / 1000) + " km",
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
  ]);

  function number(value: number): string {
    return new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 1,
    }).format(value);
  }

  const primaryExpenseTotal = $derived(
    expenses?.totals_by_currency.find((item) => item.currency === primaryCurrency) ??
      null,
  );

  const primarySelection = $derived.by<{
    key: "health" | "movement" | "sleep" | "expenses" | "media";
    metric: FocalPrimaryMetric;
  } | null>(() => {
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
          value: number(movement.distance_m / 1000),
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
  });

  const primaryMetric = $derived<FocalPrimaryMetric | undefined>(
    primarySelection?.metric,
  );

  const secondaryItems = $derived.by<FocalSecondaryItem[]>(() => {
    const items: FocalSecondaryItem[] = [];
    if (
      primarySelection?.key !== "movement" &&
      movement &&
      movement.activity_count > 0
    ) {
      items.push({
        label: "Movement",
        value: `${number(movement.distance_m / 1000)} km`,
        detail: `${movement.activity_count} sessions`,
      });
    }
    if (
      primarySelection?.key !== "sleep" &&
      sleep &&
      sleep.session_count > 0
    ) {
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
    if (
      primarySelection?.key !== "media" &&
      media &&
      media.event_count > 0
    ) {
      items.push({
        label: "Media",
        value: `${media.event_count} events`,
        detail: `${media.completed_count} completed`,
      });
    }
    return items.slice(0, 3);
  });

  const emptySections = $derived.by(() => {
    const missing: string[] = [];
    if (!health?.metric_averages.length) missing.push("Daily health");
    if (!categoryTotals.length) missing.push("Expenses");
    if (!movement?.by_sport.length) missing.push("Movement");
    if (!sleep) missing.push("Sleep");
    if (!media?.by_kind.length) missing.push("Media");
    return missing;
  });
</script>

<section class="grapher-reports" aria-labelledby="grapher-reports-title">
  <header class="grapher-heading">
    <div>
      <p class="kicker">Monthly comparison</p>
      <h2 id="grapher-reports-title">Compare the canonical signals.</h2>
      <p>
        Every chart exposes its unit, coverage, table parity, and source method.
      </p>
    </div>
  </header>

  <FocalBand
    heading="Monthly summary"
    primary={primaryMetric}
    secondary={secondaryItems}
    empty={emptySections.length
      ? `No canonical records: ${emptySections.join(", ")}`
      : undefined}
  />

  <ReportCoverage {report} />

  {#if health?.metric_averages.length || categoryTotals.length}
    <div class="grapher-primary">
      {#if health?.metric_averages.length}
        <ReportMetricCard
          label="Daily health"
          title="Observation coverage"
          tone="feature"
        >
          <MetricPanel
            metricId="daily_health.observed_days"
            label="Observation coverage"
            unit="mixed"
            method={report.sections.daily_health.schema}
            coverage={{
              expected_periods: periodDays,
              observed_periods: health.observed_days,
            }}
            rowHeader="Metric"
            rows={healthRows}
            period={month}
          >
            <CoverageBars rows={healthRows} />
          </MetricPanel>
          <ReportFactGrid
            facts={(health.metric_averages ?? []).slice(0, 3).map((item) => ({
              label: healthMetricLabel(item.metric),
              value: formatMetricValue(item.value, item.unit),
              detail: item.unit,
            }))}
          />
        </ReportMetricCard>
      {/if}

      {#if categoryTotals.length}
        <ReportMetricCard
          label="Expenses"
          title="Category comparison"
          summary={categoryTotals.length
            ? `${categoryTotals.length} ${categoryTotals.length === 1 ? "category" : "categories"}`
            : undefined}
          tone="feature"
        >
          <MetricPanel
            metricId="expenses.amount_minor"
            label="Spend by category"
            unit={primaryCurrency + " minor"}
            method={report.sections.expenses.schema}
            rowHeader="Category"
            rows={expenseRows}
            period={month}
          >
            <IconLegend rows={expenseRows} />
            <BarChart
              categories={expenseRows.map((row) => row.label)}
              primary={{
                name: primaryCurrency,
                values: expenseRows.map((row) => row.value),
                color: "var(--accent-2)",
                colors: categoryTotals.map((item) =>
                  categoryColor(item.category),
                ),
                formatter: (value) =>
                  formatMoney(value, primaryCurrency, primaryExponent),
              }}
              orientation="horizontal"
              height={270}
            />
          </MetricPanel>
        </ReportMetricCard>
      {/if}
    </div>
  {/if}

  {#if movement?.by_sport.length || sleep || media?.by_kind.length}
    <div class="grapher-grid">
      {#if movement?.by_sport.length}
        <ReportMetricCard
          label="Movement"
          title="Distance by sport"
          summary={movement?.by_sport.length
            ? `${movement.by_sport.length} ${movement.by_sport.length === 1 ? "sport" : "sports"}`
            : undefined}
        >
          <MetricPanel
            metricId="movement.distance_m"
            label="Distance by sport"
            unit="km"
            method={report.sections.movement.schema}
            rowHeader="Sport"
            rows={movementRows}
            period={month}
          >
            <IconLegend rows={movementRows} />
            <BarChart
              categories={movementRows.map((row) => row.label)}
              primary={{
                name: "Distance",
                values: movementRows.map((row) => row.value),
                color: "var(--accent)",
                colors: (movement?.by_sport ?? []).map((item) =>
                  sportColor(item.sport),
                ),
                formatter: (value) => number(value) + " km",
              }}
              orientation="horizontal"
              height={220}
            />
          </MetricPanel>
        </ReportMetricCard>
      {/if}

      {#if sleep}
        <ReportMetricCard
          label="Sleep"
          title="Stage composition"
          summary={sleep
            ? `${sleep.session_count} ${sleep.session_count === 1 ? "session" : "sessions"}`
            : undefined}
        >
          <MetricPanel
            metricId="sleep.stage_seconds"
            label="Sleep-stage composition"
            unit="hours"
            method={report.sections.sleep.schema}
            rowHeader="Stage"
            rows={sleepRows}
            period={month}
          >
            <BarChart
              categories={sleepStages.map(([stage]) => stage)}
              primary={{
                name: "Hours",
                values: sleepStages.map(([, seconds]) => seconds / 3600),
                color: "var(--accent-2)",
                colors: sleepStages.map(([stage]) => stageColor(stage)),
                formatter: (value) => number(value) + "h",
              }}
              height={220}
            />
          </MetricPanel>
        </ReportMetricCard>
      {/if}

      {#if media?.by_kind.length}
        <ReportMetricCard
          label="Media"
          title="Events and completions"
          summary={media?.by_kind.length
            ? `${media.by_kind.length} ${media.by_kind.length === 1 ? "kind" : "kinds"}`
            : undefined}
        >
          <MetricPanel
            metricId="media.event_count"
            label="Events and completions"
            unit="count"
            method={report.sections.media.schema}
            rowHeader="Kind"
            rows={media.by_kind.map((item) => ({
              label: item.kind,
              value: item.event_count,
              display:
                item.event_count +
                " events · " +
                item.completed_count +
                " completed",
            }))}
            period={month}
          >
            <BarChart
              categories={media.by_kind.map((item) => item.kind)}
              primary={{
                name: "Events",
                values: media.by_kind.map((item) => item.event_count),
                color: "var(--mark-violet)",
              }}
              secondary={{
                name: "Completed",
                values: media.by_kind.map((item) => item.completed_count),
                color: "var(--mark-teal)",
              }}
              height={220}
            />
          </MetricPanel>
        </ReportMetricCard>
      {/if}
    </div>
  {/if}

  <PanelFrame title="Audit receipt">
    {#snippet meta()}
      <span>{evidence.length} rows</span>
    {/snippet}
    {#if evidence.length}
      <ReportReceipt rows={evidence} {theme} />
    {:else}
      <EmptyNote text="No canonical evidence rows for this month." />
    {/if}
  </PanelFrame>
</section>

<style>
  .grapher-reports {
    display: grid;
    gap: 1.25rem;
    font-family: var(--font-sans);
    min-width: 0;
  }
  .grapher-reports > * {
    min-width: 0;
  }

  h2,
  p {
    margin: 0;
  }

  .grapher-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 1rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 1rem;
  }

  h2 {
    max-width: 43rem;
    font-family: var(--font-serif);
    font-size: var(--grapher-utility-title-size);
    font-weight: 500;
    letter-spacing: -0.03em;
    line-height: 1.15;
  }

  .grapher-heading p:last-child {
    max-width: 38rem;
    margin-top: 0.8rem;
    color: var(--text-muted);
    font-family: var(--font-sans);
    line-height: 1.5;
  }

  .kicker {
    color: var(--accent);
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .grapher-primary,
  .grapher-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }

  .grapher-primary :global(.report-metric-card) {
    border-top: 3px solid var(--accent);
    border-radius: var(--radius, 14px);
    background: var(--tile-surface, var(--surface));
    box-shadow: var(--tile-shadow);
  }

  @media (max-width: 768px) {
    .grapher-heading {
      display: grid;
    }

    .grapher-primary,
    .grapher-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
