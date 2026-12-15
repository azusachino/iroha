<script lang="ts">
  import type { Snippet } from "svelte";
  import BarChart from "../components/BarChart.svelte";
  import ExpenseLedger from "../components/ExpenseLedger.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import FocalBand, {
    type FocalPrimaryMetric,
    type FocalSecondaryItem,
  } from "../../components/FocalBand.svelte";
  import MetricMetadata from "../../components/MetricMetadata.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import type { ExpenseThemeProps } from "../../view-contracts/expense-view";
  import { formatExpenseDay } from "../../view-contracts/expense-view";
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

  let {
    section = "all",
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

  // The band figures, the short-series sentences and the CSV download are
  // the shared Expenses helpers: the Almanac composition states the same
  // facts from the same derivation, so neither language re-derives data.
  const { active: activeCurrencies, empty: emptyCurrencies } =
    $derived(splitExpenseCurrencies(currencyTotals));
  const primaryTotal = $derived(
    primaryExpenseCurrency(activeCurrencies, primaryCurrency),
  );

  const primaryMetric = $derived<FocalPrimaryMetric>(
    expensePrimaryMetric(primaryTotal, primaryCurrency, formatMoney),
  );

  const secondaryItems = $derived<FocalSecondaryItem[]>(
    expenseSecondaryItems(activeCurrencies, primaryTotal?.currency, formatMoney),
  );

  const emptyCurrenciesNote = $derived(
    expenseEmptyCurrenciesNote(emptyCurrencies),
  );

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

<section class="grapher-expenses" aria-label="Expense evidence">
  {#if section !== "ledger"}
    <div class="band-wrap" class:single-currency={secondaryItems.length === 0}>
      <FocalBand
        heading="Spending summary"
        {controls}
        primary={primaryMetric}
        secondary={secondaryItems}
        empty={emptyCurrenciesNote}
      />
      {#if month}
        <p class="scope-statement">Observed period: {month}</p>
      {/if}
    </div>
    {#if filters}
      {@render filters()}
    {/if}

    <div class="chart-controls-bar">
      <MetricMetadata
        unit={dailyPanel.unit}
        method={dailyPanel.method}
        coverage={dailyPanel.coverage}
        sourceKinds={dailyPanel.sourceKinds}
      />
      <div class="chart-actions" role="group" aria-label="Spending charts view">
        <button
          type="button"
          aria-pressed={chartView === "chart"}
          onclick={() => (chartView = "chart")}>Chart</button
        >
        <button
          type="button"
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

    <PanelFrame label="Daily spend">
      <h2>Daily spend · {primaryCurrency}</h2>
      {#if chartView === "chart"}
        {#if useShortDailySummary}
          <EmptyNote text={shortDailySummary} />
        {:else}
          <BarChart
            categories={dailyTotals.map(([day]) => formatExpenseDay(day))}
            primary={{
              name: primaryCurrency,
              values: dailyTotals.map(([, amount]) => amount),
              color: "var(--accent)",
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
    </PanelFrame>

    <PanelFrame label="Spend by category">
      <h2>Spend by category · {primaryCurrency}</h2>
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
    </PanelFrame>
  {/if}
  {#if section !== "spending"}
    {#if month}
      <p class="scope-statement">Observed period: {month}</p>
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
  .grapher-expenses {
    --accent: var(--mark-teal);
    display: grid;
    gap: var(--space-4);
    min-width: 0;
    font-family: var(--font-sans);
  }
  .grapher-expenses :global(.focal-primary-value),
  .grapher-expenses :global(.focal-secondary-item dd > span:first-child) {
    font-family: var(--font-mono);
  }
  .band-wrap :global(.focal-band) {
    margin-bottom: 0;
  }
  .band-wrap.single-currency :global(.focal-grid) {
    grid-template-columns: minmax(0, 1fr);
  }
  .band-wrap.single-currency :global(.focal-secondary) {
    display: none;
  }
  .scope-statement {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--type-caption);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .chart-controls-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    min-width: 0;
  }
  .chart-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .chart-actions button {
    min-height: var(--control-height);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text-muted);
    font: inherit;
    font-size: var(--type-caption);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
    transition:
      border-color var(--motion-micro),
      color var(--motion-micro);
  }
  .chart-actions button[aria-pressed="true"] {
    border-color: var(--accent);
    color: var(--accent);
  }
  .chart-actions button:disabled {
    cursor: default;
    opacity: 0.5;
  }
  .chart-actions button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  h2 {
    margin: 0;
    font-size: var(--type-title-small);
  }
</style>
