import type {
  CreateExpenseInput,
  Expense,
  ExpenseInput,
  ListExpensesParams,
} from "@iroha/shared/domain/expense";
import type { DateBounds } from "@iroha/shared/format/scope";

import {
  deleteJSON,
  getJSON,
  mutateJSON,
  setTimezone,
  type Page,
  type RequestOptions,
} from "./http";

export function listExpenses(
  params: ListExpensesParams = {},
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<Page<Expense>> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  else {
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
  }
  if (params.date || params.from || params.to) setTimezone(query);
  if (params.currency) query.set("currency", params.currency);
  if (params.category) query.set("category", params.category);
  if (params.account_key) query.set("account_key", params.account_key);
  if (params.kind) query.set("kind", params.kind);
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return getJSON<Page<Expense>>(`/api/v1/expenses${suffix}`, fetchFnOrOptions);
}

export async function listAllExpenses(
  params: ListExpensesParams = {},
  maxItemsOrFetch?: number | typeof fetch | RequestOptions,
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
): Promise<Expense[]> {
  let maxItems = 2000;
  let options: typeof fetch | RequestOptions = fetch;
  if (typeof maxItemsOrFetch === "number") {
    maxItems = maxItemsOrFetch;
    options = fetchFnOrOptions;
  } else if (
    typeof maxItemsOrFetch === "function" ||
    (maxItemsOrFetch && typeof maxItemsOrFetch === "object")
  ) {
    options = maxItemsOrFetch;
  }
  const expenses: Expense[] = [];
  let cursor = params.cursor;
  do {
    const page = await listExpenses({ ...params, limit: 100, cursor }, options);
    expenses.push(...page.items);
    cursor = page.has_more ? (page.next_cursor ?? undefined) : undefined;
  } while (cursor && expenses.length < maxItems);
  return expenses;
}

export function getExpense(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<Expense> {
  return getJSON<Expense>(
    `/api/v1/expenses/${encodeURIComponent(id)}`,
    fetchFn,
  );
}

export function getExpenseBounds(
  fetchFn: typeof fetch = fetch,
): Promise<DateBounds> {
  const query = new URLSearchParams();
  setTimezone(query);
  return getJSON<DateBounds>(
    `/api/v1/expenses/bounds?${query.toString()}`,
    fetchFn,
  );
}

export function createExpense(
  input: CreateExpenseInput,
  fetchFn: typeof fetch = fetch,
): Promise<Expense> {
  return mutateJSON<Expense>("/api/v1/expenses", "POST", input, fetchFn);
}

export function updateExpense(
  id: string,
  input: ExpenseInput,
  fetchFn: typeof fetch = fetch,
): Promise<Expense> {
  return mutateJSON<Expense>(
    `/api/v1/expenses/${encodeURIComponent(id)}`,
    "PUT",
    input,
    fetchFn,
  );
}

export function deleteExpense(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return deleteJSON(`/api/v1/expenses/${encodeURIComponent(id)}`, fetchFn);
}
