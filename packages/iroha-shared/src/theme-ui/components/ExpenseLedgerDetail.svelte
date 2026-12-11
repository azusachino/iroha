<script lang="ts">
  import type { Expense } from "../../domain/expense";
  import { expenseCategoryLabel } from "../../view-contracts/expense-view";
  import { formatDate } from "../../format/format";

  let {
    selected,
    detailLoading,
    onRemove,
    formatMoney,
  }: {
    selected: Expense | null;
    detailLoading: boolean;
    onRemove: (expense: Expense) => void;
    formatMoney: (
      amountMinor: number,
      currency: string,
      exponent: number,
    ) => string;
  } = $props();
</script>

{#if detailLoading}
  <p class="muted">Loading record…</p>
{:else if selected}
  <header class="panel-head">
    <div>
      <p class="eyebrow">Selected record</p>
      <h3 id="expense-detail-title">
        {selected.merchant || expenseCategoryLabel[selected.category]}
      </h3>
    </div>
    <button class="danger" type="button" onclick={() => onRemove(selected!)}>
      <svg
        class="action-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7l1-3h4l1 3" />
      </svg>
      Delete
    </button>
  </header>

  <dl class="detail-list">
    <div>
      <dt>Amount</dt>
      <dd class="mono">
        {formatMoney(
          selected.amount_minor,
          selected.currency,
          selected.currency_exponent,
        )}
      </dd>
    </div>
    <div>
      <dt>Raw amount</dt>
      <dd class="mono">{selected.amount_minor} minor {selected.currency}</dd>
    </div>
    <div>
      <dt>Date</dt>
      <dd class="mono">{selected.occurred_on}</dd>
    </div>
    <div>
      <dt>Category</dt>
      <dd>{expenseCategoryLabel[selected.category]}</dd>
    </div>
    <div>
      <dt>Note</dt>
      <dd>{selected.note || "—"}</dd>
    </div>
    <div>
      <dt>Source</dt>
      <dd>{selected.source.kind} · {selected.source.ref}</dd>
    </div>
    <div>
      <dt>Record ID</dt>
      <dd class="mono">{selected.id}</dd>
    </div>
  </dl>
  {#if selected.items.length}
    <div class="item-detail">
      <h4>Items</h4>
      <ul>
        {#each selected.items as item}
          <li>
            <span>{item.name}</span>
            {#if item.amount_minor != null}<span class="mono"
                >{item.amount_minor} minor</span
              >{/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
  <p class="timestamps">
    Created {formatDate(selected.created_at)} · Updated {formatDate(
      selected.updated_at,
    )}
  </p>
{:else}
  <div class="empty-detail">
    <svg
      class="empty-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 9h10M7 13h6" />
    </svg>
    <p>Select an expense to inspect its canonical fields.</p>
  </div>
{/if}

<style>
  .panel-head {
    display: flex;
    justify-content: space-between;
    align-items: start;
    gap: 1rem;
  }
  h3,
  p,
  ul,
  dl {
    margin: 0;
  }
  h3,
  h4 {
    font-size: var(--type-title-small);
    letter-spacing: -0.04em;
  }
  h4 {
    margin: 0;
    font-size: var(--type-label);
  }
  .eyebrow {
    color: var(--accent);
    font-size: var(--type-caption);
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .muted,
  .timestamps {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  .item-detail ul {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-4) 0 0;
    list-style: none;
  }
  .danger {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--control-height);
    border: 1px solid var(--danger);
    padding: var(--space-2) var(--space-3);
    background: transparent;
    color: var(--danger);
    font: inherit;
    cursor: pointer;
  }
  .danger:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .action-icon {
    width: 0.9rem;
    height: 0.9rem;
  }
  .detail-list {
    display: grid;
    gap: var(--space-3);
    padding-top: 1.25rem;
  }
  .detail-list div,
  .item-detail li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: var(--space-2);
  }
  dt {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  dd {
    font-variant-numeric: tabular-nums;
    margin: 0;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .mono {
    font-family: var(--font-mono);
    font-size: var(--type-caption);
    font-variant-numeric: tabular-nums;
  }
  .item-detail {
    display: grid;
    gap: var(--space-3);
    padding-top: 1.25rem;
  }
  .item-detail ul {
    padding-top: 0;
  }
  .timestamps {
    padding-top: 1.25rem;
  }
  .empty-detail {
    display: grid;
    justify-items: center;
    gap: var(--space-3);
    padding: calc(var(--space-8) * 2) var(--space-4);
    color: var(--text-muted);
    text-align: center;
  }
  .empty-icon {
    width: 1.5rem;
    height: 1.5rem;
  }
</style>
