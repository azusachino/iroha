import type { ExpenseCategory, ExpenseCurrency } from "$lib/api";
import type { MetricSeriesResponse } from "$lib/api";
import { parseCalendarScope, scopeBounds } from "@iroha/shared/format/scope";
import type { ExpensePanel } from "@iroha/shared/view-contracts/expense-view";
import { getMetricSeries } from "$lib/api";

import {
  CATEGORIES,
  CURRENCIES,
  formatMoney,
  metricDimensions,
  numericSeriesPointValue,
  seriesPointValue,
} from "./expense-helpers";

// The chart series the spending panels read, fetched for one scope. Kept out
// of the state closure so the request shape is readable on its own.
export interface ExpenseSpending {
  month: string;
  currency: string;
  category: string;
  primaryCurrency: ExpenseCurrency;
  dailySeries: MetricSeriesResponse | null;
  categorySeries: MetricSeriesResponse[];
  currencySeries: MetricSeriesResponse[];
  currencyCountSeries: MetricSeriesResponse[];
}

export async function loadExpenseSpending(
  selectedMonth: string,
  currency: string,
  category: string,
  forceRefresh: boolean,
): Promise<ExpenseSpending> {
  const scope = parseCalendarScope(selectedMonth)!;
  const bounds = scopeBounds(scope)!;
  const totalsGrain = scope.kind === "year" ? "year" : "month";
  const chartCurrencies = currency ? [currency as ExpenseCurrency] : CURRENCIES;
  const selectedCategory = CATEGORIES.includes(category as ExpenseCategory)
    ? [category as ExpenseCategory]
    : [];
  const [currenciesForMonth, countsForCurrency] = await Promise.all([
    getMetricSeries(
      "expenses.amount_minor",
      {
        from: bounds.from,
        to: bounds.to,
        grain: totalsGrain,
        dimensions: metricDimensions(chartCurrencies, selectedCategory),
      },
      { forceRefresh },
    ),
    getMetricSeries(
      "expenses.count",
      {
        from: bounds.from,
        to: bounds.to,
        grain: totalsGrain,
        dimensions: metricDimensions(chartCurrencies, selectedCategory),
      },
      { forceRefresh },
    ),
  ]);
  const chartCurrency = (currency ||
    currenciesForMonth.series.find(
      (_, index) => (seriesPointValue(currenciesForMonth, index) ?? 0) !== 0,
    )?.dimensions.currency ||
    currenciesForMonth.series[0]?.dimensions.currency ||
    "JPY") as ExpenseCurrency;
  const chartCategories: ExpenseCategory[] = category
    ? [category as ExpenseCategory]
    : CATEGORIES;
  const [daily, categoriesForCurrency] = await Promise.all([
    getMetricSeries(
      "expenses.amount_minor",
      {
        from: bounds.from,
        to: bounds.to,
        grain: "day",
        dimensions: metricDimensions([chartCurrency], selectedCategory),
      },
      { forceRefresh },
    ),
    getMetricSeries(
      "expenses.amount_minor",
      {
        from: bounds.from,
        to: bounds.to,
        grain: totalsGrain,
        dimensions: metricDimensions([chartCurrency], chartCategories),
      },
      { forceRefresh },
    ),
  ]);
  return {
    month: selectedMonth,
    currency,
    category,
    primaryCurrency: chartCurrency,
    dailySeries: daily,
    categorySeries: [categoriesForCurrency],
    currencySeries: [currenciesForMonth],
    currencyCountSeries: [countsForCurrency],
  };
}

export interface CurrencyTotal {
  currency: ExpenseCurrency;
  amountMinor: number | null;
  exponent: number;
  count: number | null;
}

export interface CategoryTotal {
  category: string;
  amount: number | null;
}

export function currencyTotalsFrom(
  currencySeries: MetricSeriesResponse[],
  currencyCountSeries: MetricSeriesResponse[],
): CurrencyTotal[] {
  return currencySeries
    .flatMap((response) =>
      response.series.map((dimensionSeries, index) => {
        const currency = dimensionSeries.dimensions.currency as ExpenseCurrency;
        const countResponse = currencyCountSeries[0] ?? null;
        const countIndex =
          countResponse?.series.findIndex(
            (candidate) => candidate.dimensions.currency === currency,
          ) ?? -1;
        return {
          currency,
          amountMinor: seriesPointValue(response, index),
          exponent: currency === "JPY" ? 0 : 2,
          count:
            countIndex < 0
              ? null
              : numericSeriesPointValue(countResponse, countIndex),
        };
      }),
    )
    .filter((item) => item.currency)
    .toSorted(
      (a, b) => (b.amountMinor ?? -Infinity) - (a.amountMinor ?? -Infinity),
    );
}

export function categoryTotalsFrom(
  categorySeries: MetricSeriesResponse[],
): CategoryTotal[] {
  return categorySeries
    .flatMap((response) =>
      response.series.map((dimensionSeries, index) => ({
        category: dimensionSeries.dimensions.category ?? "",
        amount: seriesPointValue(response, index),
      })),
    )
    .filter((item) => item.category)
    .toSorted((a, b) => (b.amount ?? -Infinity) - (a.amount ?? -Infinity));
}

export function dailyTotalsFrom(
  dailySeries: MetricSeriesResponse | null,
): [string, number | null][] {
  return (dailySeries?.series[0]?.points ?? []).map(
    (point) =>
      [point.period, point.value_minor ?? null] as [string, number | null],
  );
}

// A panel's rows carry their own display string, because the money format
// depends on the panel's primary currency and its exponent.
export function dailyPanelFrom(
  dailySeries: MetricSeriesResponse | null,
  dailyTotals: [string, number | null][],
  primaryCurrency: ExpenseCurrency,
  primaryExponent: number,
): ExpensePanel {
  return {
    metricId: "expenses.amount_minor",
    unit: `${primaryCurrency} minor`,
    method: dailySeries?.series[0]?.source.method ?? "expenses.sum_active.v1",
    coverage: dailySeries?.series[0]?.coverage,
    sourceKinds: dailySeries?.series[0]?.source.source_kinds ?? [],
    rowHeader: "Day",
    rows: dailyTotals.map(([day, amount]) => ({
      label: day,
      value: amount,
      display:
        amount == null
          ? "—"
          : formatMoney(amount, primaryCurrency, primaryExponent),
    })),
  };
}

export function categoryPanelFrom(
  categorySeries: MetricSeriesResponse[],
  categoryTotals: CategoryTotal[],
  primaryCurrency: ExpenseCurrency,
  primaryExponent: number,
): ExpensePanel {
  return {
    metricId: "expenses.amount_minor",
    unit: `${primaryCurrency} minor`,
    method:
      categorySeries[0]?.series[0]?.source.method ?? "expenses.sum_active.v1",
    sourceKinds: categorySeries[0]?.series[0]?.source.source_kinds ?? [],
    rowHeader: "Category",
    rows: categoryTotals.map((item) => ({
      label: item.category,
      value: item.amount,
      display:
        item.amount == null
          ? "—"
          : formatMoney(item.amount, primaryCurrency, primaryExponent),
    })),
  };
}
