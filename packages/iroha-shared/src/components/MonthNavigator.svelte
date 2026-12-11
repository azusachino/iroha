<script lang="ts">
  import { tick } from "svelte";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { formatMonth, shiftMonth } from "../format/month";
  import MonthPicker from "./MonthPicker.svelte";
  import type { DesignLanguage } from "../theme/themes";

  let {
    month,
    onMonth,
    disabled = false,
    appearance = "grapher",
  }: {
    month: string;
    onMonth: (value: string) => void;
    disabled?: boolean;
    appearance?: DesignLanguage;
  } = $props();

  let open = $state(false);
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;

  function openPicker() {
    if (disabled) return;
    open = true;
  }

  async function closePicker(restoreFocus = true) {
    open = false;
    if (restoreFocus) {
      await tick();
      trigger?.focus();
    }
  }

  function choose(value: string) {
    void closePicker();
    onMonth(value);
  }

  function handleWindowClick(event: MouseEvent) {
    if (open && root && !root.contains(event.target as Node))
      void closePicker(false);
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      if (open) void closePicker();
      return;
    }
    if (open) return;
    handleNavigatorKeydown(event);
  }

  function handleNavigatorKeydown(event: KeyboardEvent) {
    if (!root?.contains(document.activeElement)) return;
    const target = event.target as HTMLElement | null;
    if (target?.matches("input, textarea, select, [contenteditable='true']")) {
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      choose(shiftMonth(month, event.key === "ArrowLeft" ? -1 : 1));
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<div
  class="month-navigator"
  data-appearance={appearance}
  bind:this={root}
  aria-label="Month selector"
>
  <button
    class="step"
    type="button"
    aria-label="Previous month"
    {disabled}
    onclick={() => choose(shiftMonth(month, -1))}
  >
    <ChevronLeft size={18} />
  </button>
  <button
    class="month-trigger"
    bind:this={trigger}
    type="button"
    aria-expanded={open}
    aria-haspopup="dialog"
    {disabled}
    onclick={(event) => {
      event.stopPropagation();
      openPicker();
    }}
  >
    <span>Month</span>
    <strong>{formatMonth(month)}</strong>
    <i class="chevron" aria-hidden="true"></i>
  </button>
  <button
    class="step"
    type="button"
    aria-label="Next month"
    {disabled}
    onclick={() => choose(shiftMonth(month, 1))}
  >
    <ChevronRight size={18} />
  </button>

  {#if open}
    <MonthPicker {month} onChoose={choose} />
  {/if}
</div>

<style>
  .month-navigator {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.25rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface-2);
    box-shadow: var(--tile-shadow);
  }

  .month-navigator[data-appearance="grapher"] {
    border-radius: 2px;
    border-bottom: 3px solid var(--accent);
    box-shadow: none;
    font-variant-numeric: tabular-nums;
  }

  button {
    font: inherit;
  }

  .step {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2.25rem;
    border: 0;
    border-radius: calc(var(--radius) - 5px);
    background: transparent;
    color: var(--text-muted);
    padding: 0;
    line-height: 1;
    cursor: pointer;
  }

  .step:hover,
  .step:focus-visible {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
  }

  .month-trigger {
    display: grid;
    min-width: 10rem;
    gap: 0.05rem;
    padding: 0.3rem 0.7rem;
    border: 0;
    border-radius: calc(var(--radius) - 5px);
    background: transparent;
    color: var(--text);
    cursor: pointer;
    text-align: center;
  }

  .month-trigger:hover,
  .month-trigger:focus-visible {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }

  .month-trigger span {
    color: var(--text-muted);
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .month-trigger strong {
    font-size: 0.88rem;
  }

  .chevron {
    width: 0.46rem;
    height: 0.46rem;
    justify-self: center;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    color: var(--accent);
    transform: rotate(45deg) translateY(-1px);
    transition: transform 160ms ease;
  }
  .month-trigger[aria-expanded="true"] .chevron {
    transform: rotate(225deg) translate(-1px, -1px);
  }

  button:disabled {
    cursor: default;
    opacity: 0.45;
  }
</style>
