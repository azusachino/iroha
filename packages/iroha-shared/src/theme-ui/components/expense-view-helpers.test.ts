// The shared Expenses helpers state the same facts in both languages, and
// they hold at the edges the scope can produce: a month with no expenses, a
// single currency, a currency observed empty, a category without money.
import { describe, expect, it } from "vitest";
import {
  expenseEmptyCurrenciesNote,
  expensePrimaryMetric,
  expenseSecondaryItems,
  expenseShortDailySummary,
  observedExpenseCategories,
  observedExpenseDays,
  primaryExpenseCurrency,
  splitExpenseCurrencies,
} from "./expense-view-helpers";

const formatMoney = (amountMinor: number, currency: string, exponent: number) =>
  `${currency} ${(amountMinor / 10 ** exponent).toFixed(exponent)}`;

describe("observedExpenseDays", () => {
  it("drops the days the sources carry no money for", () => {
    expect(
      observedExpenseDays([
        ["2026-08-01", 100],
        ["2026-08-02", null],
        ["2026-08-03", 250],
      ]),
    ).toEqual([
      ["2026-08-01", 100],
      ["2026-08-03", 250],
    ]);
  });

  it("keeps nothing when the month has no expenses", () => {
    expect(observedExpenseDays([["2026-08-01", null]])).toEqual([]);
  });
});

describe("observedExpenseCategories", () => {
  it("drops the categories without money, keeping the observed ones", () => {
    expect(
      observedExpenseCategories([
        { category: "food", amount: 500 },
        { category: "transport", amount: null },
      ]),
    ).toEqual([{ category: "food", amount: 500 }]);
  });
});

describe("splitExpenseCurrencies", () => {
  it("separates the observed currencies from the ones observed empty", () => {
    const split = splitExpenseCurrencies([
      { currency: "JPY", amountMinor: 12345, exponent: 0, count: 2 },
      { currency: "USD", amountMinor: null, exponent: 2, count: 0 },
    ]);
    expect(split.active).toEqual([
      { currency: "JPY", amountMinor: 12345, exponent: 0, count: 2 },
    ]);
    expect(split.empty).toEqual([
      { currency: "USD", amountMinor: null, exponent: 2, count: 0 },
    ]);
  });
});

describe("primaryExpenseCurrency", () => {
  it("prefers the requested currency among the observed", () => {
    const split = splitExpenseCurrencies([
      { currency: "USD", amountMinor: 500, exponent: 2, count: 1 },
      { currency: "JPY", amountMinor: 12345, exponent: 0, count: 2 },
    ]);
    expect(primaryExpenseCurrency(split.active, "JPY")?.currency).toBe("JPY");
  });

  it("falls back to the largest observed currency", () => {
    const split = splitExpenseCurrencies([
      { currency: "USD", amountMinor: 500, exponent: 2, count: 1 },
    ]);
    expect(primaryExpenseCurrency(split.active, "JPY")?.currency).toBe("USD");
  });

  it("is null when the scope observed no money at all", () => {
    expect(primaryExpenseCurrency([], "JPY")).toBeNull();
  });
});

describe("expensePrimaryMetric", () => {
  it("states the currency, the money and the record count", () => {
    expect(
      expensePrimaryMetric(
        { currency: "JPY", amountMinor: 12345, exponent: 0, count: 2 },
        "JPY",
        formatMoney,
      ),
    ).toEqual({
      label: "Period spend · JPY",
      value: "JPY 12345",
      detail: "2 records",
    });
  });

  it("states one record singular", () => {
    expect(
      expensePrimaryMetric(
        { currency: "EUR", amountMinor: 250, exponent: 2, count: 1 },
        "EUR",
        formatMoney,
      ).detail,
    ).toBe("1 record");
  });

  it("says the count is unavailable when the count series has no value", () => {
    expect(
      expensePrimaryMetric(
        { currency: "EUR", amountMinor: 250, exponent: 2, count: null },
        "EUR",
        formatMoney,
      ).detail,
    ).toBe("Record count unavailable");
  });

  it("stays honest with a dash when the scope observed nothing", () => {
    expect(expensePrimaryMetric(null, "JPY", formatMoney)).toEqual({
      label: "Period spend · JPY",
      value: "—",
      detail: "Record count unavailable",
    });
  });
});

describe("expenseSecondaryItems", () => {
  it("lists the other observed currencies, never summing across them", () => {
    expect(
      expenseSecondaryItems(
        [
          { currency: "JPY", amountMinor: 12345, exponent: 0, count: 2 },
          { currency: "USD", amountMinor: 123456, exponent: 2, count: 1 },
        ],
        "JPY",
        formatMoney,
      ),
    ).toEqual([{ label: "USD", value: "USD 1234.56", detail: "1 record" }]);
  });

  it("is empty for a single currency", () => {
    expect(
      expenseSecondaryItems(
        [{ currency: "JPY", amountMinor: 12345, exponent: 0, count: 2 }],
        "JPY",
        formatMoney,
      ),
    ).toEqual([]);
  });
});

describe("expenseEmptyCurrenciesNote", () => {
  it("names the currency observed empty", () => {
    expect(
      expenseEmptyCurrenciesNote([
        { currency: "GBP", amountMinor: null, exponent: 2, count: 0 },
      ]),
    ).toBe("1 currency empty: GBP");
  });

  it("is undefined when every currency carries money", () => {
    expect(expenseEmptyCurrenciesNote([])).toBeUndefined();
  });
});

describe("expenseShortDailySummary", () => {
  it("says no spending days were observed in an empty month", () => {
    expect(
      expenseShortDailySummary([], "JPY", 0, formatMoney),
    ).toBe("No JPY spending days observed in this scope.");
  });

  it("states the single observed day with its money", () => {
    expect(
      expenseShortDailySummary(
        [["2026-08-14T00:00:00Z", 12345]],
        "JPY",
        0,
        formatMoney,
      ),
    ).toBe("Single day observed: 2026-08-14 · JPY 12345.");
  });

  it("states both observed days with their own money", () => {
    expect(
      expenseShortDailySummary(
        [
          ["2026-08-14T00:00:00Z", 10000],
          ["2026-08-15T00:00:00Z", 250],
        ],
        "EUR",
        2,
        formatMoney,
      ),
    ).toBe(
      "Two days observed: 2026-08-14 (EUR 100.00) and 2026-08-15 (EUR 2.50).",
    );
  });
});
