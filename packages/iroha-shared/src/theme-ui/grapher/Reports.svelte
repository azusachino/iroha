<script lang="ts">
  import BarChart from "../components/BarChart.svelte";
  import CoverageBars from "../../components/CoverageBars.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import FocalBand from "../../components/FocalBand.svelte";
  import IconLegend from "../../components/IconLegend.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import ReportCoverage from "../components/ReportCoverage.svelte";
  import ReportReceipt from "../components/ReportReceipt.svelte";
  import type { DesignLanguage } from "../../theme/themes";
  import ReportFactGrid from "../components/ReportFactGrid.svelte";
  import ReportMetricCard from "../components/ReportMetricCard.svelte";
  import MetricPanel from "../../components/MetricPanel.svelte";
  import { formatMetricValue } from "../../format/format";
  import { healthMetricLabel } from "../../domain/health-metric-labels";
  import { sportColor } from "../../domain/sport";
  import { categoryColor } from "../../domain/category-color";
  import type { ReportThemeProps } from "../../domain/report";
  import { reportNumber, reportStageColor, reportView } from "../components/report-view";

  let {
    report,
    primaryCurrency,
    primaryExponent,
    formatMoney,
    formatDuration,
    theme,
  }: ReportThemeProps & { theme: DesignLanguage } = $props();

  const view = $derived(
    reportView({
      report,
      primaryCurrency,
      primaryExponent,
      formatMoney,
      formatDuration,
    }),
  );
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
    primary={view.primaryMetric}
    secondary={view.secondaryItems}
    empty={view.emptySections.length
      ? `No canonical records: ${view.emptySections.join(", ")}`
      : undefined}
  />

  <ReportCoverage {report} />

  {#if view.health?.metric_averages.length || view.categoryTotals.length}
    <div class="grapher-primary">
      {#if view.health?.metric_averages.length}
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
              expected_periods: view.periodDays,
              observed_periods: view.health.observed_days,
            }}
            rowHeader="Metric"
            rows={view.healthRows}
            period={view.month}
          >
            <CoverageBars rows={view.healthRows} />
          </MetricPanel>
          <ReportFactGrid
            facts={(view.health.metric_averages ?? []).slice(0, 3).map((item) => ({
              label: healthMetricLabel(item.metric),
              value: formatMetricValue(item.value, item.unit),
              detail: item.unit,
            }))}
          />
        </ReportMetricCard>
      {/if}

      {#if view.categoryTotals.length}
        <ReportMetricCard
          label="Expenses"
          title="Category comparison"
          summary={view.categoryTotals.length
            ? `${view.categoryTotals.length} ${view.categoryTotals.length === 1 ? "category" : "categories"}`
            : undefined}
          tone="feature"
        >
          <MetricPanel
            metricId="expenses.amount_minor"
            label="Spend by category"
            unit={primaryCurrency + " minor"}
            method={report.sections.expenses.schema}
            rowHeader="Category"
            rows={view.expenseRows}
            period={view.month}
          >
            <IconLegend rows={view.expenseRows} />
            <BarChart
              categories={view.expenseRows.map((row) => row.label)}
              primary={{
                name: primaryCurrency,
                values: view.expenseRows.map((row) => row.value),
                color: "var(--accent-2)",
                colors: view.categoryTotals.map((item) =>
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

  {#if view.movement?.by_sport.length || view.sleep || view.media?.by_kind.length}
    <div class="grapher-grid">
      {#if view.movement?.by_sport.length}
        <ReportMetricCard
          label="Movement"
          title="Distance by sport"
          summary={view.movement?.by_sport.length
            ? `${view.movement.by_sport.length} ${view.movement.by_sport.length === 1 ? "sport" : "sports"}`
            : undefined}
        >
          <MetricPanel
            metricId="movement.distance_m"
            label="Distance by sport"
            unit="km"
            method={report.sections.movement.schema}
            rowHeader="Sport"
            rows={view.movementRows}
            period={view.month}
          >
            <IconLegend rows={view.movementRows} />
            <BarChart
              categories={view.movementRows.map((row) => row.label)}
              primary={{
                name: "Distance",
                values: view.movementRows.map((row) => row.value),
                color: "var(--accent)",
                colors: (view.movement?.by_sport ?? []).map((item) =>
                  sportColor(item.sport),
                ),
                formatter: (value) => reportNumber(value) + " km",
              }}
              orientation="horizontal"
              height={220}
            />
          </MetricPanel>
        </ReportMetricCard>
      {/if}

      {#if view.sleep}
        <ReportMetricCard
          label="Sleep"
          title="Stage composition"
          summary={view.sleep
            ? `${view.sleep.session_count} ${view.sleep.session_count === 1 ? "session" : "sessions"}`
            : undefined}
        >
          <MetricPanel
            metricId="sleep.stage_seconds"
            label="Sleep-stage composition"
            unit="hours"
            method={report.sections.sleep.schema}
            rowHeader="Stage"
            rows={view.sleepRows}
            period={view.month}
          >
            <BarChart
              categories={view.sleepStages.map(([stage]) => stage)}
              primary={{
                name: "Hours",
                values: view.sleepStages.map(([, seconds]) => seconds / 3600),
                color: "var(--accent-2)",
                colors: view.sleepStages.map(([stage]) =>
                  reportStageColor(stage),
                ),
                formatter: (value) => reportNumber(value) + "h",
              }}
              height={220}
            />
          </MetricPanel>
        </ReportMetricCard>
      {/if}

      {#if view.media?.by_kind.length}
        <ReportMetricCard
          label="Media"
          title="Events and completions"
          summary={view.media?.by_kind.length
            ? `${view.media.by_kind.length} ${view.media.by_kind.length === 1 ? "kind" : "kinds"}`
            : undefined}
        >
          <MetricPanel
            metricId="media.event_count"
            label="Events and completions"
            unit="count"
            method={report.sections.media.schema}
            rowHeader="Kind"
            rows={view.media.by_kind.map((item) => ({
              label: item.kind,
              value: item.event_count,
              display:
                item.event_count +
                " events · " +
                item.completed_count +
                " completed",
            }))}
            period={view.month}
          >
            <BarChart
              categories={view.media.by_kind.map((item) => item.kind)}
              primary={{
                name: "Events",
                values: view.media.by_kind.map((item) => item.event_count),
                color: "var(--mark-violet)",
              }}
              secondary={{
                name: "Completed",
                values: view.media.by_kind.map((item) => item.completed_count),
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
      <span>{view.evidence.length} rows</span>
    {/snippet}
    {#if view.evidence.length}
      <ReportReceipt rows={view.evidence} {theme} />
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
