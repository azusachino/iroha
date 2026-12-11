<script lang="ts">
  import type { MonthlyReportSeries } from "../../domain/report";
  import type { DesignLanguage } from "../../theme/themes";
  import BarChart from "./BarChart.svelte";
  import { formatCanonicalMonth, formatMetricValue } from "../../format/format";
  import {
    trendColor,
    trendDelta,
    trendNumber,
    trendSeries,
  } from "./report-trend-series";

  let {
    series,
    formatMoney,
    theme,
  }: {
    series: MonthlyReportSeries | null;
    formatMoney: (
      amountMinor: number,
      currency: string,
      exponent: number,
    ) => string;
    theme: DesignLanguage;
  } = $props();

  const points = $derived(series?.reports ?? []);
  const trends = $derived(trendSeries(points));
</script>

<section
  class="report-comparison"
  data-theme={theme}
  aria-labelledby="report-comparison-title"
>
  <header class="comparison-header">
    <div>
      <p class="eyebrow">Canonical comparison · twelve months</p>
      <h2 id="report-comparison-title">Twelve-month trends</h2>
      <p class="description">
        Monthly points are aggregated by the server. Calendar closure and source
        coverage are separate; months with no canonical records stay out of the
        plot.
      </p>
    </div>
    {#if series}<span class="period-range"
        >{formatCanonicalMonth(series.from_month)} →
        {formatCanonicalMonth(series.to_month)}</span
      >{/if}
  </header>

  {#if trends.calendarOpenMonths.length}
    <p class="coverage-note">
      Calendar still open: {trends.calendarOpenMonths.join(", ")}. No
      annualization is applied.
    </p>
  {/if}

  {#if trends.collectionUnknownMonths.length}
    <p class="coverage-note">
      Source coverage is not asserted for: {trends.collectionUnknownMonths.join(
        ", ",
      )}. Observed records are shown without claiming a complete collection.
    </p>
  {/if}

  {#if !series || points.length === 0}
    <p class="empty">
      No canonical records are available in this trend window.
    </p>
  {:else}
    <div class="trend-grid">
      <article>
        <header><span>Movement</span><strong>Distance</strong></header>
        <BarChart
          categories={trends.categories}
          primary={{
            name: "Distance",
            values: trends.movementValues,
            color: trendColor(0),
            formatter: (value) => trendNumber(value) + " km",
          }}
          primaryType="line"
          height={210}
        />
        <p class="delta">
          {trendDelta(trends.movementValues, (value) => trendNumber(value) + " km")}
        </p>
      </article>
      <article>
        <header><span>Sleep</span><strong>Average asleep</strong></header>
        <BarChart
          categories={trends.categories}
          primary={{
            name: "Average asleep",
            values: trends.sleepValues,
            color: trendColor(1),
            formatter: (value) => trendNumber(value) + " h",
          }}
          primaryType="line"
          height={210}
        />
        <p class="delta">
          {trendDelta(trends.sleepValues, (value) => trendNumber(value) + " h")}
        </p>
      </article>
      {#each trends.health as health, index (health.metric)}
        <article>
          <header>
            <span>Daily health</span><strong>{health.label}</strong>
          </header>
          <BarChart
            categories={trends.categories}
            primary={{
              name: health.label,
              values: health.values,
              color: trendColor(2 + index),
              formatter: (value) =>
                formatMetricValue(value, health.unit) + " " + health.unit,
            }}
            primaryType="line"
            height={210}
          />
          <p class="delta">
            {trendDelta(
              health.values,
              (value) => formatMetricValue(value, health.unit) + " " + health.unit,
            )}
          </p>
        </article>
      {/each}
      <article>
        <header>
          <span>Media</span><strong>Events and completions</strong>
        </header>
        <BarChart
          categories={trends.categories}
          primary={{
            name: "Events",
            values: trends.mediaValues,
            color: trendColor(2 + trends.health.length),
          }}
          secondary={{
            name: "Completed",
            values: trends.mediaCompletedValues,
            color: trendColor(3 + trends.health.length),
          }}
          primaryType="line"
          height={210}
        />
        <p class="delta">
          {trendDelta(trends.mediaValues, (value) => trendNumber(value) + " events")}
        </p>
      </article>
      {#each trends.expenses as expense, index (expense.currency)}
        <article>
          <header>
            <span>Expenses · {expense.currency}</span><strong>Spend</strong>
          </header>
          <BarChart
            categories={trends.categories}
            primary={{
              name: expense.currency,
              values: expense.values,
              color: trendColor(4 + trends.health.length + index),
              formatter: (value) =>
                formatMoney(value, expense.currency, expense.exponent),
            }}
            primaryType="line"
            height={210}
          />
          <p class="delta">
            {trendDelta(expense.values, (value) =>
              formatMoney(value, expense.currency, expense.exponent),
            )}
          </p>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .report-comparison {
    display: grid;
    gap: 1rem;
    padding: clamp(1rem, 2.5vw, 1.5rem);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .report-comparison[data-theme="atlas"] {
    border-width: 2px;
    border-radius: 2px;
  }
  .report-comparison[data-theme="field-journal"] {
    border-style: dashed;
    border-radius: 0;
  }
  .report-comparison[data-theme="phenology"] {
    border-radius: 1.2rem;
  }
  .report-comparison[data-theme="cadence"] {
    border-inline-width: 3px;
  }
  .report-comparison[data-theme="archive"] {
    border-width: 3px;
    border-radius: 0;
  }
  .report-comparison[data-theme="grapher"] {
    border-radius: 2px;
    border-bottom-width: 3px;
  }

  .comparison-header,
  .comparison-header h2,
  .comparison-header p {
    margin: 0;
  }
  .comparison-header {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }
  .eyebrow {
    margin-bottom: 0.35rem !important;
    color: var(--accent);
    font-size: 0.66rem;
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .comparison-header h2 {
    font-size: clamp(1.45rem, 3vw, 2.3rem);
    letter-spacing: -0.04em;
  }
  .description,
  .period-range,
  .coverage-note,
  .empty,
  .delta {
    color: var(--text-muted);
    font-size: 0.78rem;
    line-height: 1.5;
  }
  .description {
    max-width: 44rem;
    margin-top: 0.35rem !important;
  }
  .period-range {
    white-space: nowrap;
  }
  .coverage-note {
    margin: 0;
    padding: 0.55rem 0.7rem;
    border-inline-start: 3px solid var(--accent-2);
    background: color-mix(in srgb, var(--accent-2) 8%, transparent);
  }
  .trend-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  article {
    min-width: 0;
    padding: 0.8rem;
    border: 1px solid var(--border);
    background: var(--surface-2);
  }
  article header {
    display: flex;
    justify-content: space-between;
    gap: 0.8rem;
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  article header strong {
    color: var(--text);
  }
  .delta {
    margin: 0.35rem 0 0;
  }
  @media (max-width: 768px) {
    .comparison-header {
      display: grid;
    }
    .trend-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
