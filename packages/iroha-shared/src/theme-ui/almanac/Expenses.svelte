<script lang="ts">
  // Almanac's Expenses: the ledger page as an almanac sheet — the observed
  // period as a dateline, the currency band as a ruled row of serif figures
  // (one figure per currency; money is never summed across currencies), the
  // spending charts and their compare tables as ruled sections, and the
  // exact records ledger as the shared ExpenseLedger dressed by the Almanac
  // tokens. It implements the same ExpenseThemeProps contract as Grapher's
  // composition, reuses the shared charts, tables, metadata, ledger and the
  // shared Expenses helpers, and never re-derives data: the band figures,
  // the short-series sentences and the CSV download come from
  // expense-view-helpers, and the sections, controls, tables and notes keep
  // Grapher's accessible names so the page reads the same in either
  // language.
  import type { Snippet } from "svelte";
  import type { ExpenseThemeProps } from "../../view-contracts/expense-view";
  import { formatExpenseDay } from "../../view-contracts/expense-view";
  import BarChart from "../components/BarChart.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import ExpenseLedger from "../components/ExpenseLedger.svelte";
  import MetricMetadata from "../../components/MetricMetadata.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import {
    DAILY_CHART_MIN_POINTS,
    downloadExpenseSpendingCsv,
    expenseEmptyCurrenciesNote,
    expensePrimaryMetric,
    expenseSecondaryItems,
    expenseShortDailySummary,
    observedExpenseCategories,
    observedExpenseDays,
    primaryExpenseCurrency,
    splitExpenseCurrencies,
  } from "../components/expense-view-helpers";
  import type { StatFigureData } from "./StatRow.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import StatRow from "./StatRow.svelte";

  let {
    section = "all",
    theme,
    month,
    primaryCurrency,
    primaryExponent,
    currencyTotals,
    categoryTotals,
    dailyTotals,
    dailyPanel,
    categoryPanel,
    expenses,
    selected,
    selectedId,
    detailLoading,
    onSelect,
    onRemove,
    formatMoney,
    controls,
    filters,
  }: ExpenseThemeProps & {
    controls?: Snippet;
    filters?: Snippet;
  } = $props();

  let chartView = $state<"chart" | "table">("chart");

  const { active: activeCurrencies, empty: emptyCurrencies } =
    $derived(splitExpenseCurrencies(currencyTotals));
  const primaryTotal = $derived(
    primaryExpenseCurrency(activeCurrencies, primaryCurrency),
  );

  const primaryMetric = $derived(
    expensePrimaryMetric(primaryTotal, primaryCurrency, formatMoney),
  );

  const secondaryItems = $derived(
    expenseSecondaryItems(activeCurrencies, primaryTotal?.currency, formatMoney),
  );

  const emptyCurrenciesNote = $derived(
    expenseEmptyCurrenciesNote(emptyCurrencies),
  );

  // The band as ruled figures: the primary currency leads, the other
  // observed currencies state their own totals beside it. The FocalBand
  // figures' detail line is the ruled figure's sub line — the same words
  // under the figure.
  const bandFigures = $derived<StatFigureData[]>([
    {
      key: "primary",
      label: primaryMetric.label,
      value: primaryMetric.value,
      sub: primaryMetric.detail,
    },
    ...secondaryItems.map((item, index) => ({
      key: `currency-${index}`,
      label: item.label,
      value: item.value,
      sub: item.detail,
    })),
  ]);

  const hasChartRows = $derived(
    dailyPanel.rows.length > 0 || categoryPanel.rows.length > 0,
  );

  const observedDailyTotals = $derived(observedExpenseDays(dailyTotals));
  const useShortDailySummary = $derived(
    observedDailyTotals.length < DAILY_CHART_MIN_POINTS,
  );
  const shortDailySummary = $derived(
    expenseShortDailySummary(
      observedDailyTotals,
      primaryCurrency,
      primaryExponent,
      formatMoney,
    ),
  );

  const observedCategoryTotals = $derived(
    observedExpenseCategories(categoryTotals),
  );

  function downloadSpendingCsv() {
    downloadExpenseSpendingCsv(dailyPanel, categoryPanel, month);
  }
</script>

<section
  class="almanac-expenses"
  data-theme={theme}
  data-composition="almanac-expenses"
  aria-label="Expense evidence"
>
  {#if section !== "ledger"}
    <div class="band">
      <RuledSection label="Spending summary">
        <StatRow
          figures={bandFigures}
          ariaLabel="Spending summary"
          columns={Math.min(bandFigures.length, 4)}
        />
        {#if emptyCurrenciesNote}
          <EmptyNote text={emptyCurrenciesNote} />
        {/if}
      </RuledSection>
      {#if month}
        <p class="dateline">Observed period: {month}</p>
      {/if}
    </div>
    {@render controls?.()}
    {#if filters}
      {@render filters()}
    {/if}
    <Rule variant="single" />

    <div class="chart-controls">
      <MetricMetadata
        unit={dailyPanel.unit}
        method={dailyPanel.method}
        coverage={dailyPanel.coverage}
        sourceKinds={dailyPanel.sourceKinds}
      />
      <div class="chart-actions" role="group" aria-label="Spending charts view">
        <button
          type="button"
          class:active={chartView === "chart"}
          aria-pressed={chartView === "chart"}
          onclick={() => (chartView = "chart")}>Chart</button
        >
        <button
          type="button"
          class:active={chartView === "table"}
          aria-pressed={chartView === "table"}
          onclick={() => (chartView = "table")}>Table</button
        >
        <button
          type="button"
          onclick={downloadSpendingCsv}
          disabled={!hasChartRows}>CSV</button
        >
      </div>
    </div>

    <RuledSection label="Daily spend">
      <h3 class="figure-heading">Daily spend · {primaryCurrency}</h3>
      {#if chartView === "chart"}
        {#if useShortDailySummary}
          <EmptyNote text={shortDailySummary} />
        {:else}
          <BarChart
            categories={dailyTotals.map(([day]) => formatExpenseDay(day))}
            primary={{
              name: primaryCurrency,
              values: dailyTotals.map(([, amount]) => amount),
              color: "var(--mark-teal)",
              axis: {
                unit: primaryCurrency,
                scale: 10 ** -primaryExponent,
                minimumInterval: 1,
              },
              formatter: (value) =>
                formatMoney(value, primaryCurrency, primaryExponent),
            }}
            primaryType="line"
            height={300}
          />
        {/if}
      {:else}
        <MetricTable
          rows={dailyPanel.rows}
          unit={dailyPanel.unit}
          rowHeader={dailyPanel.rowHeader}
          numericAlign
        />
      {/if}
    </RuledSection>

    <RuledSection label="Spend by category">
      <h3 class="figure-heading">Spend by category · {primaryCurrency}</h3>
      {#if chartView === "chart"}
        {#if observedCategoryTotals.length === 0}
          <EmptyNote
            text={`No ${primaryCurrency} category spending observed in this scope.`}
          />
        {:else}
          <BarChart
            categories={observedCategoryTotals.map((item) => item.category)}
            primary={{
              name: primaryCurrency,
              values: observedCategoryTotals.map((item) => item.amount),
              color: "var(--mark-amber)",
              axis: {
                unit: primaryCurrency,
                scale: 10 ** -primaryExponent,
                minimumInterval: 1,
              },
              formatter: (value) =>
                formatMoney(value, primaryCurrency, primaryExponent),
            }}
            orientation="horizontal"
            categorical
            height={250}
          />
        {/if}
      {:else}
        <MetricTable
          rows={categoryPanel.rows}
          unit={categoryPanel.unit}
          rowHeader={categoryPanel.rowHeader}
          numericAlign
        />
      {/if}
    </RuledSection>
  {/if}
  {#if section !== "spending"}
    {#if month}
      <p class="dateline">Observed period: {month}</p>
    {/if}
    <ExpenseLedger
      {expenses}
      {selected}
      {selectedId}
      {detailLoading}
      {onSelect}
      {onRemove}
      {formatMoney}
    />
  {/if}
</section>

<style>
  .almanac-expenses {
    min-width: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
    display: grid;
    gap: var(--space-4);
  }
  .dateline {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
    font-variant-numeric: tabular-nums;
  }
  .band {
    /* The band's ruled figures fold to two columns at the phone width, where
       even a six-figure sum cannot hold the display serif in its column; the
       fold drops this row's figures to the subhead serif — the same token the
       five-column run row passes — so every figure fits its ruled box, which
       the cockpit spec measures (scrollWidth <= clientWidth at 390). */
    --stat-figure-size-narrow: var(--almanac-type-subhead);
  }
  .band :global(.empty-note) {
    margin-block-start: var(--space-2);
  }

  /* The chart view band: the metadata's small-caps keys, then the three
     views as text buttons with the accent underline on the active one —
     the Daily aggregation band's treatment, with Grapher's names. */
  .chart-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    min-width: 0;
  }
  .chart-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
  .chart-actions button {
    position: relative;
    min-height: var(--control-target-min);
    padding: 0.15rem 0;
    border: 0;
    background: none;
    color: var(--almanac-ink-muted);
    font: inherit;
    font-family: var(--font-sans);
    font-size: 0.8125rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .chart-actions button.active {
    color: var(--almanac-accent);
    font-weight: 700;
  }
  .chart-actions button.active::after {
    content: "";
    position: absolute;
    inset: auto 0 -0.05rem;
    border-block-end: 3px solid var(--almanac-accent);
  }
  .chart-actions button:disabled {
    cursor: default;
    opacity: 0.5;
  }
  .chart-actions button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  /* The charts' subheads: the serif headline under the small-caps section
     label, naming the currency the series is stated in. */
  .figure-heading {
    margin: var(--space-2) 0;
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-subhead);
    font-weight: 700;
    line-height: 1.2;
    color: var(--almanac-ink);
  }
</style>
