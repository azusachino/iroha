// Shared Expenses-view helpers: the currency-band figures, the short-series
// sentences, the observed-total filters and the spending CSV download that
// Grapher's Expenses composition and the Almanac Expenses composition state
// the same way, so a reader switching languages loses no fact. Extracted
// from Grapher's composition so neither language re-derives the data;
// DB-free and unit-testable, with fixtures that miss a signal (an empty
// month, a single currency, an amount-less currency) covered by tests.
import type {
  FocalPrimaryMetric,
  FocalSecondaryItem,
} from "../../components/FocalBand.svelte";
import { panelCsv } from "../../components/metric-panel";
import type {
  ExpenseCategoryTotal,
  ExpenseCurrencyTotal,
  ExpenseDailyTotal,
  ExpensePanel,
} from "../../view-contracts/expense-view";
import { formatExpenseDay } from "../../view-contracts/expense-view";

/** Below this many observed days the daily chart becomes a sentence. */
export const DAILY_CHART_MIN_POINTS = 3;

/** The observed daily totals: the days whose money the sources carry. */
export function observedExpenseDays(
  dailyTotals: ExpenseDailyTotal[],
): ExpenseDailyTotal[] {
  return dailyTotals.filter(([, amount]) => amount != null);
}

/** The observed category totals: the categories whose money the sources
 * carry. */
export function observedExpenseCategories(
  categoryTotals: ExpenseCategoryTotal[],
): ExpenseCategoryTotal[] {
  return categoryTotals.filter((item) => item.amount != null);
}

/** The currencies with money and the ones the scope observed empty; a
 * currency total without an amount is an observation of absence, not a
 * zero. */
export function splitExpenseCurrencies(currencyTotals: ExpenseCurrencyTotal[]): {
  active: ExpenseCurrencyTotal[];
  empty: ExpenseCurrencyTotal[];
} {
  return {
    active: currencyTotals.filter((total) => total.amountMinor != null),
    empty: currencyTotals.filter((total) => total.amountMinor == null),
  };
}

/** The band's primary currency: the requested one among the observed, else
 * the largest observed, else nothing. */
export function primaryExpenseCurrency(
  active: ExpenseCurrencyTotal[],
  primaryCurrency: ExpenseCurrencyTotal["currency"],
): ExpenseCurrencyTotal | null {
  return (
    active.find((total) => total.currency === primaryCurrency) ??
    active[0] ??
    null
  );
}

type MoneyFormatter = (
  amountMinor: number,
  currency: string,
  exponent: number,
) => string;

/** The band's primary figure for one currency, or the honest dash when the
 * scope observed no money at all. */
export function expensePrimaryMetric(
  primaryTotal: ExpenseCurrencyTotal | null,
  primaryCurrency: ExpenseCurrencyTotal["currency"],
  formatMoney: MoneyFormatter,
): FocalPrimaryMetric {
  if (!primaryTotal) {
    return {
      label: `Period spend · ${primaryCurrency}`,
      value: "—",
      detail: "Record count unavailable",
    };
  }
  return {
    label: `Period spend · ${primaryTotal.currency}`,
    value: formatMoney(
      primaryTotal.amountMinor!,
      primaryTotal.currency,
      primaryTotal.exponent,
    ),
    detail:
      primaryTotal.count == null
        ? "Record count unavailable"
        : `${primaryTotal.count} ${primaryTotal.count === 1 ? "record" : "records"}`,
  };
}

/** The band's other observed currencies, in the totals' order; money is
 * never summed across currencies, so each states its own. */
export function expenseSecondaryItems(
  active: ExpenseCurrencyTotal[],
  primaryCurrency: string | undefined,
  formatMoney: MoneyFormatter,
): FocalSecondaryItem[] {
  return active
    .filter((total) => total.currency !== primaryCurrency)
    .map((total) => ({
      label: total.currency,
      value: formatMoney(total.amountMinor!, total.currency, total.exponent),
      detail:
        total.count == null
          ? undefined
          : `${total.count} ${total.count === 1 ? "record" : "records"}`,
    }));
}

/** The note naming the currencies the scope observed empty. */
export function expenseEmptyCurrenciesNote(
  empty: ExpenseCurrencyTotal[],
): string | undefined {
  return empty.length > 0
    ? `${empty.length} ${empty.length === 1 ? "currency" : "currencies"} empty: ${empty.map((total) => total.currency).join(", ")}`
    : undefined;
}

/** The sentence that replaces the daily chart below three observed days:
 * none, one, or two days, each stated with its own money. */
export function expenseShortDailySummary(
  observed: ExpenseDailyTotal[],
  primaryCurrency: ExpenseCurrencyTotal["currency"],
  primaryExponent: number,
  formatMoney: MoneyFormatter,
): string {
  if (observed.length === 0) {
    return `No ${primaryCurrency} spending days observed in this scope.`;
  }
  if (observed.length === 1) {
    const [day, amount] = observed[0];
    return `Single day observed: ${formatExpenseDay(day)} · ${formatMoney(amount!, primaryCurrency, primaryExponent)}.`;
  }
  const [[dayA, amountA], [dayB, amountB]] = observed;
  return `Two days observed: ${formatExpenseDay(dayA)} (${formatMoney(amountA!, primaryCurrency, primaryExponent)}) and ${formatExpenseDay(dayB)} (${formatMoney(amountB!, primaryCurrency, primaryExponent)}).`;
}

/** The spending CSV: the daily and the category panels' exact rows, in one
 * download named for the scope. Nothing to state, no download. */
export function downloadExpenseSpendingCsv(
  dailyPanel: ExpensePanel,
  categoryPanel: ExpensePanel,
  month: string,
): void {
  const sections = [
    dailyPanel.rows.length > 0
      ? panelCsv(
          dailyPanel.metricId,
          dailyPanel.unit,
          dailyPanel.rowHeader,
          dailyPanel.rows,
        )
      : "",
    categoryPanel.rows.length > 0
      ? panelCsv(
          categoryPanel.metricId,
          categoryPanel.unit,
          categoryPanel.rowHeader,
          categoryPanel.rows,
        )
      : "",
  ].filter(Boolean);
  if (!sections.length) return;
  const blob = new Blob([sections.join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${dailyPanel.metricId}${month ? `-${month}` : ""}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
