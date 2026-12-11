<script lang="ts">
  import PanelFrame from "../../components/PanelFrame.svelte";
  import { categoryColor } from "../../domain/category-color";
  import { expenseCategoryIcon } from "../../domain/expense-icons";
  import type { Expense } from "../../domain/expense";
  import {
    expenseCategoryLabel,
    expenseLedgerCsv,
  } from "../../view-contracts/expense-view";
  import ExpenseLedgerDetail from "./ExpenseLedgerDetail.svelte";

  let {
    expenses,
    selected,
    selectedId,
    detailLoading,
    onSelect,
    onRemove,
    formatMoney,
  }: {
    expenses: Expense[];
    selected: Expense | null;
    selectedId: string;
    detailLoading: boolean;
    onSelect: (id: string) => void;
    onRemove: (expense: Expense) => void;
    formatMoney: (
      amountMinor: number,
      currency: string,
      exponent: number,
    ) => string;
  } = $props();

  const VISIBLE_ROWS = 100;
  let visibleCount = $state(VISIBLE_ROWS);
  const visibleExpenses = $derived(expenses.slice(0, visibleCount));

  $effect(() => {
    expenses.length;
    visibleCount = VISIBLE_ROWS;
  });

  function downloadCsv() {
    const blob = new Blob(["\ufeff", expenseLedgerCsv(expenses, formatMoney)], {
      type: "text/csv;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "iroha-expenses.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }
</script>

<PanelFrame title="Expense records">
  {#snippet meta()}
    <span>Canonical records · exact data</span>
  {/snippet}

  <div class="ledger-grid">
    <section class="panel list-panel" aria-labelledby="expense-list-title">
      <header class="panel-head">
        <div>
          <p class="eyebrow">Record index</p>
          <h3 id="expense-list-title">Browse entries</h3>
        </div>
        <div class="ledger-actions">
          <span class="count"
            >{Math.min(visibleCount, expenses.length)} of {expenses.length} shown</span
          >
          <button type="button" class="export" onclick={downloadCsv}>
            Export CSV
          </button>
        </div>
      </header>
      {#if expenses.length}
        <ul class="expense-list">
          {#each visibleExpenses as expense (expense.id)}
            <li>
              <button
                class:chosen={expense.id === selectedId}
                class="expense-row"
                type="button"
                onclick={() => onSelect(expense.id)}
              >
                <span>
                  <strong>
                    {#if expenseCategoryIcon(expense.category)}
                      {@const Icon = expenseCategoryIcon(expense.category)}
                      <Icon
                        class="category-icon"
                        size={14}
                        style={`color: ${categoryColor(expense.category) ?? "var(--text-muted)"}`}
                        aria-hidden="true"
                      />
                    {:else}
                      <i
                        class="category-mark"
                        style={`background: ${categoryColor(expense.category) ?? "var(--text-muted)"}`}
                      ></i>
                    {/if}{expense.merchant ||
                      expenseCategoryLabel[expense.category]}</strong
                  >
                  <small
                    ><span class="mono-inline">{expense.occurred_on}</span> · {expenseCategoryLabel[
                      expense.category
                    ]}</small
                  >
                </span>
                <b
                  >{formatMoney(
                    expense.amount_minor,
                    expense.currency,
                    expense.currency_exponent,
                  )}</b
                >
              </button>
            </li>
          {/each}
        </ul>
        {#if visibleCount < expenses.length}
          <button
            type="button"
            class="show-more"
            onclick={() => (visibleCount += VISIBLE_ROWS)}
          >
            Show next {Math.min(VISIBLE_ROWS, expenses.length - visibleCount)}
            records
          </button>
        {/if}
      {:else}
        <p class="empty">No canonical expenses match these filters.</p>
      {/if}
    </section>

    <section class="panel detail-panel" aria-labelledby="expense-detail-title">
      <ExpenseLedgerDetail {selected} {detailLoading} {onRemove} {formatMoney} />
    </section>
  </div>
</PanelFrame>

<style>
  .ledger-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(18rem, 0.85fr);
    gap: 0;
    border-top: 1px solid var(--border);
  }
  .panel {
    min-width: 0;
    padding: 1rem 0;
    background: transparent;
  }
  .list-panel {
    padding-right: 1rem;
  }
  .detail-panel {
    padding-left: 1rem;
    border-left: 1px solid var(--border);
  }
  .panel-head {
    display: flex;
    justify-content: space-between;
    align-items: start;
    gap: 1rem;
  }
  .ledger-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  h3,
  p,
  ul {
    margin: 0;
  }
  h3 {
    font-size: var(--type-title-small);
    letter-spacing: -0.04em;
  }
  .eyebrow {
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .count,
  .empty {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  .count {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .expense-list {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-4) 0 0;
    list-style: none;
  }
  .expense-row {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    min-height: var(--control-height);
    padding: var(--space-3);
    border: 1px solid transparent;
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .expense-row:hover,
  .expense-row.chosen {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .expense-row:focus-visible,
  .export:focus-visible,
  .show-more:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .expense-row span {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }
  .expense-row strong {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .category-mark {
    flex: 0 0 auto;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
  }
  :global(.category-icon) {
    flex: 0 0 auto;
  }
  .expense-row small {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  .mono-inline {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .expense-row b {
    white-space: nowrap;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .export,
  .show-more {
    min-height: var(--control-height);
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 4px);
    background: var(--surface-2);
    color: var(--text-muted);
    font: inherit;
    font-size: var(--type-caption);
    cursor: pointer;
  }
  .export {
    padding: var(--space-1) var(--space-2);
  }
  .show-more {
    width: 100%;
    margin-top: var(--space-3);
    padding: var(--space-2);
  }
  .export:hover,
  .show-more:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  @media (max-width: 768px) {
    .ledger-grid {
      grid-template-columns: 1fr;
    }
    .list-panel {
      padding-right: 0;
    }
    .detail-panel {
      padding-left: 0;
      border-top: 1px solid var(--border);
      border-left: 0;
    }
  }
</style>
