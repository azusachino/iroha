import { onMount } from "svelte";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import {
  deleteExpense,
  getExpenseBounds,
  listAllExpenses,
  type Expense,
  type ExpenseCategory,
  type ExpenseCurrency,
  type MetricSeriesResponse,
} from "$lib/api";
import {
  currentMonth,
  monthOptionsInRange,
  yearOptionsInRange,
  MONTH_OPTIONS,
} from "@iroha/shared/format/month";
import {
  currentCalendarScope,
  parseCalendarScope,
  readCalendarScope,
  serializeCalendarScope,
  writeCalendarScope,
  type DateBounds,
} from "@iroha/shared/format/scope";
import { IROHA_TIMEZONE } from "$lib/config";
import type { ExpenseThemeProps } from "@iroha/shared/view-contracts/expense-view";
import { createAsyncResource } from "$lib/asyncResource.svelte";

import {
  CATEGORIES,
  CURRENCIES,
  formatError,
  formatMoney,
} from "./expense-helpers";
import {
  categoryPanelFrom,
  categoryTotalsFrom,
  currencyTotalsFrom,
  dailyPanelFrom,
  dailyTotalsFrom,
  loadExpenseSpending,
} from "./expense-spending";

// The screen's controls import their option lists from here.
export { CATEGORY_OPTIONS, CURRENCY_OPTIONS } from "./expense-helpers";

export function createExpensesState() {
  const expensesResource = createAsyncResource<{
    month: string;
    currency: string;
    category: string;
    expenses: Expense[];
  }>();
  const spendingResource = createAsyncResource<{
    month: string;
    currency: string;
    category: string;
    primaryCurrency: ExpenseCurrency;
    dailySeries: MetricSeriesResponse | null;
    categorySeries: MetricSeriesResponse[];
    currencySeries: MetricSeriesResponse[];
    currencyCountSeries: MetricSeriesResponse[];
  }>();
  const boundsResource = createAsyncResource<DateBounds>();

  const expenses = $derived(expensesResource.data?.expenses ?? []);
  const dailySeries = $derived(spendingResource.data?.dailySeries ?? null);
  const categorySeries = $derived(spendingResource.data?.categorySeries ?? []);
  const currencySeries = $derived(spendingResource.data?.currencySeries ?? []);
  const currencyCountSeries = $derived(
    spendingResource.data?.currencyCountSeries ?? [],
  );

  let selected = $state<Expense | null>(null);
  let selectedId = $state("");
  const detailLoading = false;
  let deleteError = $state<string | null>(null);
  let confirmDeleteOpen = $state(false);
  let pendingDelete = $state<Expense | null>(null);

  const defaultMonthScope = currentCalendarScope(
    "month",
    new Date(),
    IROHA_TIMEZONE,
  );
  const requestedMonthScope = readCalendarScope(page.url.searchParams, {
    fallback: defaultMonthScope,
    allowDay: false,
  });
  let month = $state(
    requestedMonthScope.kind === "month" || requestedMonthScope.kind === "year"
      ? (serializeCalendarScope(requestedMonthScope) as string)
      : currentMonth(new Date(), IROHA_TIMEZONE),
  );
  let filterCurrency = $state(
    CURRENCIES.includes(
      page.url.searchParams.get("currency") as ExpenseCurrency,
    )
      ? (page.url.searchParams.get("currency") as ExpenseCurrency)
      : "",
  );
  let filterCategory = $state<ExpenseCategory | "">(
    CATEGORIES.includes(
      page.url.searchParams.get("category") as ExpenseCategory,
    )
      ? (page.url.searchParams.get("category") as ExpenseCategory)
      : "",
  );

  const dateBounds = $derived(boundsResource.data ?? {});
  const periodYears = $derived(
    yearOptionsInRange(dateBounds).length
      ? yearOptionsInRange(dateBounds)
      : [month.slice(0, 4)],
  );
  const periodYear = $derived(month.slice(0, 4));
  const periodMonth = $derived(
    /^\d{4}-\d{2}$/.test(month) ? String(Number(month.slice(5, 7))) : "",
  );
  const periodMonths = $derived(
    dateBounds.min && dateBounds.max
      ? monthOptionsInRange(periodYear, dateBounds)
      : MONTH_OPTIONS.toReversed(),
  );

  async function loadBounds() {
    const result = await boundsResource.run(async () => {
      try {
        return await getExpenseBounds();
      } catch (cause) {
        throw new Error(formatError(cause));
      }
    });
    if (!result) return;
    if (!dateBounds.min || !dateBounds.max) return;
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    if (month < dateBounds.min.slice(0, 7)) month = dateBounds.min.slice(0, 7);
    else if (month > dateBounds.max.slice(0, 7))
      month = dateBounds.max.slice(0, 7);
    else return;
    syncUrl();
    void loadExpenses(month);
  }

  async function loadExpenses(selectedMonth = month, forceRefresh = false) {
    await Promise.all([
      loadRecords(selectedMonth, forceRefresh),
      loadSpending(selectedMonth, forceRefresh),
    ]);
  }

  async function loadRecords(selectedMonth = month, forceRefresh = false) {
    const currency = filterCurrency;
    const category = filterCategory;
    const result = await expensesResource.run(async () => {
      try {
        return {
          month: selectedMonth,
          currency,
          category,
          expenses: await listAllExpenses(
            {
              date: selectedMonth,
              currency: (currency || undefined) as ExpenseCurrency | undefined,
              category: (category || undefined) as ExpenseCategory | undefined,
            },
            { forceRefresh },
          ),
        };
      } catch (cause) {
        throw new Error(formatError(cause));
      }
    });
    if (!result) return;
    selected =
      result.expenses.find((expense) => expense.id === selectedId) ??
      result.expenses[0] ??
      null;
    selectedId = selected?.id ?? "";
  }

  async function loadSpending(selectedMonth = month, forceRefresh = false) {
    const currency = filterCurrency;
    const category = filterCategory;
    await spendingResource.run(async () => {
      try {
        return await loadExpenseSpending(
          selectedMonth,
          currency,
          category,
          forceRefresh,
        );
      } catch (cause) {
        throw new Error(formatError(cause));
      }
    });
  }

  function selectMonth(value: string) {
    month = value;
    syncUrl();
    void loadExpenses(value);
  }

  function selectPeriodYear(value: string) {
    if (!/^\d{4}$/.test(value)) return;
    selectMonth(
      periodMonth ? `${value}-${periodMonth.padStart(2, "0")}` : value,
    );
  }

  function selectPeriodMonth(value: string) {
    if (value === "") {
      selectMonth(periodYear);
      return;
    }
    if (!/^(?:[1-9]|1[0-2])$/.test(value)) return;
    selectMonth(`${periodYear}-${value.padStart(2, "0")}`);
  }

  function selectCurrency(value: string) {
    filterCurrency = CURRENCIES.includes(value as ExpenseCurrency)
      ? (value as ExpenseCurrency)
      : "";
    syncUrl();
    void loadExpenses();
  }

  function selectCategory(value: string) {
    filterCategory = CATEGORIES.includes(value as ExpenseCategory)
      ? (value as ExpenseCategory)
      : "";
    syncUrl();
    void loadExpenses();
  }

  async function selectExpense(id: string) {
    selectedId = id;
    selected = expenses.find((expense) => expense.id === id) ?? null;
  }

  function syncUrl() {
    const url = new URL(window.location.href);
    writeCalendarScope(
      url.searchParams,
      parseCalendarScope(month) ?? defaultMonthScope,
    );
    if (filterCurrency) url.searchParams.set("currency", filterCurrency);
    else url.searchParams.delete("currency");
    if (filterCategory) url.searchParams.set("category", filterCategory);
    else url.searchParams.delete("category");
    if (url.search !== window.location.search) replaceState(url, page.state);
  }

  function removeExpense(expense: Expense) {
    pendingDelete = expense;
    confirmDeleteOpen = true;
  }

  async function confirmRemoveExpense() {
    const expense = pendingDelete;
    pendingDelete = null;
    if (!expense) return;
    deleteError = null;
    try {
      await deleteExpense(expense.id);
      await loadExpenses();
    } catch (cause) {
      deleteError = formatError(cause);
    }
  }

  const currencyTotals = $derived(
    currencyTotalsFrom(currencySeries, currencyCountSeries),
  );
  const primaryCurrency = $derived(
    spendingResource.data?.primaryCurrency ?? "JPY",
  );
  const primaryExponent = $derived(
    expenses.find((item) => item.currency === primaryCurrency)
      ?.currency_exponent ?? (primaryCurrency === "JPY" ? 0 : 2),
  );
  const categoryTotals = $derived(categoryTotalsFrom(categorySeries));
  const dailyTotals = $derived(dailyTotalsFrom(dailySeries));

  const dailyPanel = $derived(
    dailyPanelFrom(dailySeries, dailyTotals, primaryCurrency, primaryExponent),
  );
  const categoryPanel = $derived(
    categoryPanelFrom(
      categorySeries,
      categoryTotals,
      primaryCurrency,
      primaryExponent,
    ),
  );

  const themeProps = $derived<ExpenseThemeProps>({
    month: expensesResource.data?.month ?? month,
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
    onSelect: (id) => void selectExpense(id),
    onRemove: (expense) => void removeExpense(expense),
    formatMoney,
  });

  onMount(() => {
    syncUrl();
    void loadExpenses(month);
    void loadBounds();
  });

  return {
    expensesResource,
    spendingResource,
    boundsResource,
    get month() {
      return month;
    },
    get filterCurrency() {
      return filterCurrency;
    },
    get filterCategory() {
      return filterCategory;
    },
    get dateBounds() {
      return dateBounds;
    },
    get periodYears() {
      return periodYears;
    },
    get periodYear() {
      return periodYear;
    },
    get periodMonth() {
      return periodMonth;
    },
    get periodMonths() {
      return periodMonths;
    },
    get deleteError() {
      return deleteError;
    },
    get confirmDeleteOpen() {
      return confirmDeleteOpen;
    },
    set confirmDeleteOpen(value: boolean) {
      confirmDeleteOpen = value;
    },
    get pendingDelete() {
      return pendingDelete;
    },
    get themeProps() {
      return themeProps;
    },
    loadBounds,
    loadExpenses,
    loadRecords,
    loadSpending,
    selectPeriodYear,
    selectPeriodMonth,
    selectCurrency,
    selectCategory,
    confirmRemoveExpense,
  };
}
