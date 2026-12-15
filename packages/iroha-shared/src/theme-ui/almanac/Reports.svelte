<script lang="ts">
  // Almanac's Reports: the monthly ledger read as an editorial page — a
  // ruled heading over the month's figures (small-caps keys, large serif
  // tabular values), the same provenance chrome and shared charts under
  // hairline rules, and the audit receipt as the ledger's colophon. It
  // implements the same ReportThemeProps contract as Grapher's composition
  // and derives everything through the shared `reportView` shaper; it never
  // re-derives data or re-styles the truthfulness chrome (MetricPanel, the
  // Report* family) — the Almanac token block turns those flat and ruled.
  import BarChart from "../components/BarChart.svelte";
  import CoverageBars from "../../components/CoverageBars.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import IconLegend from "../../components/IconLegend.svelte";
  import ReportCoverage from "../components/ReportCoverage.svelte";
  import ReportReceipt from "../components/ReportReceipt.svelte";
  import type { DesignLanguage } from "../../theme/themes";
  import ReportFactGrid from "../components/ReportFactGrid.svelte";
  import ReportMetricCard from "../components/ReportMetricCard.svelte";
  import MetricPanel from "../../components/MetricPanel.svelte";
  import StatRow, { type StatFigureData } from "./StatRow.svelte";
  import RuledSection from "./RuledSection.svelte";
  import Rule from "./Rule.svelte";
  import { formatMetricValue } from "../../format/format";
  import { healthMetricLabel } from "../../domain/health-metric-labels";
  import { sportColor } from "../../domain/sport";
  import { categoryColor } from "../../domain/category-color";
  import type { ReportThemeProps } from "../../domain/report";
  import {
    reportNumber,
    reportStageColor,
    reportView,
  } from "../components/report-view";
  import { monthLabel } from "./reports";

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

  const headingId = $props.id();

  // The focal summary read as the ledger's opening figures row: the one
  // primary metric leads, the other observed domains follow — the same
  // derivation Grapher's focal band renders.
  const summaryFigures = $derived<StatFigureData[]>([
    ...(view.primaryMetric
      ? [
          {
            key: "primary",
            label: view.primaryMetric.label,
            value: view.primaryMetric.value,
            context: view.primaryMetric.unit,
            sub: view.primaryMetric.detail,
          },
        ]
      : []),
    ...view.secondaryItems.map((item) => ({
      key: item.label,
      label: item.label,
      value: item.value,
      sub: item.detail,
    })),
  ]);
</script>

<section
  class="almanac-reports"
  data-composition="almanac-reports"
  data-theme={theme}
  aria-labelledby={headingId}
>
  <header class="reports-head">
    <p class="kicker">Monthly comparison</p>
    <h2 id={headingId}>Compare the canonical signals.</h2>
    <p class="note">
      Every chart exposes its unit, coverage, table parity, and source method.
    </p>
  </header>
  <Rule variant="double" />

  <RuledSection label={`The month in figures — ${monthLabel(view.month)}`}>
    {#if summaryFigures.length}
      <div class="figures">
        <StatRow
          figures={summaryFigures}
          ariaLabel="Monthly summary"
          columns={Math.max(summaryFigures.length, 1)}
        />
      </div>
    {/if}
    {#if view.emptySections.length}
      <p class="note">
        No canonical records: {view.emptySections.join(", ")}
      </p>
    {/if}
  </RuledSection>

  <ReportCoverage {report} />

  {#if view.health?.metric_averages.length || view.categoryTotals.length}
    <div class="reports-pair">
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
    <div class="reports-grid">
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

  <RuledSection label="Audit receipt">
    <p class="note">{view.evidence.length} rows</p>
    {#if view.evidence.length}
      <ReportReceipt rows={view.evidence} {theme} />
    {:else}
      <EmptyNote text="No canonical evidence rows for this month." />
    {/if}
  </RuledSection>
</section>

<style>
  .almanac-reports {
    display: grid;
    gap: var(--space-5);
    min-width: 0;
    color: var(--almanac-ink);
    /* The shared provenance chrome styles itself with the generic app
       tokens, which under Almanac resolve to Grapher navy and slate;
       remap them onto the Almanac paper and ink at this root (finding 1);
       the --almanac-* values flip light/dark at the html root. Muted is
       pulled 8% toward ink because the receipt paper (92% paper, 8%
       accent) sits darker than the plain paper ink-muted is valued on —
       unmixed it measured 4.48:1 there, under the 4.5 floor. */
    --text: var(--almanac-ink);
    --text-muted: color-mix(
      in srgb,
      var(--almanac-ink-muted) 92%,
      var(--almanac-ink)
    );
    --border: var(--almanac-rule-soft);
    --surface: var(--almanac-paper);
    --surface-2: color-mix(
      in srgb,
      var(--almanac-paper) 88%,
      var(--almanac-rule-soft)
    );
  }
  .almanac-reports > * {
    min-width: 0;
  }

  /* The figures row's serif steps down a token at the phone fold: long
     values do not carry StatFigure's headline figure in a 390px cell. */
  .figures {
    --stat-figure-size-narrow: var(--almanac-type-subhead);
  }

  .reports-head {
    display: grid;
    gap: var(--space-1);
  }

  .kicker {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }

  h2 {
    margin: 0;
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-headline);
    font-weight: 700;
    line-height: 1.15;
    color: var(--almanac-ink);
  }

  .note {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    line-height: 1.5;
    color: var(--almanac-ink-muted);
  }

  .reports-pair,
  .reports-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
    align-items: start;
  }

  @media (max-width: 768px) {
    .reports-pair,
    .reports-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
