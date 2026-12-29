import {
  ApiError,
  type ExpenseCategory,
  type ExpenseCurrency,
  type MetricSeriesResponse,
} from "$lib/api";
import { DISPLAY_LOCALE } from "@iroha/shared/format/locale";
import { expenseCategoryLabel } from "@iroha/shared/view-contracts/expense-view";

// The filter vocabulary the expenses screen offers, and the two derived
// option lists the period and filter controls render.
export const CURRENCIES: ExpenseCurrency[] = ["JPY", "USD", "EUR", "GBP"];
export const CATEGORIES: ExpenseCategory[] = [
  "food",
  "groceries",
  "transport",
  "shopping",
  "housing",
  "utilities",
  "health",
  "entertainment",
  "subscriptions",
  "work",
  "other",
];

export const CURRENCY_OPTIONS = CURRENCIES.map((currency) => ({
  value: currency,
  label: currency,
}));

export const CATEGORY_OPTIONS = [
  { value: "", label: "All categories" },
  ...CATEGORIES.map((category) => ({
    value: category,
    label: expenseCategoryLabel[category],
  })),
];

export function metricDimensions(
  chartCurrencies: ExpenseCurrency[],
  chartCategories: ExpenseCategory[] = [],
): string[] {
  return [
    ...chartCurrencies.map((currency) => `currency:${currency}`),
    ...chartCategories.map((category) => `category:${category}`),
  ];
}

export function formatError(cause: unknown): string {
  if (cause instanceof ApiError && cause.requestId) {
    return `${cause.message} (${cause.code}, request ${cause.requestId})`;
  }
  return cause instanceof Error ? cause.message : String(cause);
}

export function formatMoney(
  amountMinor: number,
  currency: string,
  exponent: number,
): string {
  return new Intl.NumberFormat(DISPLAY_LOCALE, {
    style: "currency",
    currency,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(amountMinor / 10 ** exponent);
}

export function seriesPointValue(
  series: MetricSeriesResponse | null,
  index = 0,
): number | null {
  const point = series?.series[index]?.points[0];
  return point?.value_minor ?? null;
}

export function numericSeriesPointValue(
  series: MetricSeriesResponse | null,
  index = 0,
): number | null {
  const point = series?.series[index]?.points[0];
  return point && "value" in point ? (point.value ?? null) : null;
}
