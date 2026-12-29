<script lang="ts">
  // Almanac's library controls: the family tabs as small-caps entries over
  // the strong rule, the status and year filters as hairline selects under
  // small-caps labels, and the refresh control. Extracted from Media.svelte
  // (the 400-line gate) as its own responsibility; it renders the same
  // options under the same accessible names as Grapher's MediaHeader, read
  // from the shared vocabularies so neither language grows its own copy.
  import {
    MEDIA_FAMILY_FILTERS,
    MEDIA_STATUS_OPTIONS,
  } from "../components/media-summary";
  import { RefreshCw } from "@lucide/svelte";

  let {
    family,
    status,
    completedYear,
    yearOptions,
    refreshing = false,
    onFamily,
    onStatus,
    onYear,
    onRefresh,
  }: {
    family: string;
    status: string;
    completedYear: string;
    yearOptions: { year: number; count: number }[];
    refreshing?: boolean;
    onFamily: (value: string) => void;
    onStatus: (value: string) => void;
    onYear: (value: string) => void;
    onRefresh?: () => void | Promise<void>;
  } = $props();
</script>

<nav class="families" aria-label="Media family">
  {#each MEDIA_FAMILY_FILTERS as option (option.value)}
    <button
      type="button"
      class:active={family === option.value}
      aria-pressed={family === option.value}
      onclick={() => onFamily(option.value)}>{option.label}</button
    >
  {/each}
</nav>
<div class="filters">
  <label
    >Status<select
      value={status}
      onchange={(event) =>
        onStatus((event.currentTarget as HTMLSelectElement).value)}
      >{#each MEDIA_STATUS_OPTIONS as option (option.value
        )}<option value={option.value}>{option.label}</option>{/each}</select
    ></label
  >
  <label
    >Completed year<select
      value={completedYear}
      onchange={(event) =>
        onYear((event.currentTarget as HTMLSelectElement).value)}
      ><option value="">Lifetime</option
      >{#each yearOptions as option (option.year)}<option
          value={String(option.year)}>{option.year}</option
        >{/each}</select
    ></label
  >
  {#if onRefresh}
    <button
      type="button"
      class="refresh-btn"
      aria-label="Refresh library"
      onclick={() => void onRefresh()}
      disabled={refreshing}
    >
      <RefreshCw size={13} class={refreshing ? "spin" : ""} />
    </button>
  {/if}
</div>

<style>
  /* The family tabs: small-caps entries, the active one in the accent. */
  .families {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    border-block-end: 1px solid var(--almanac-rule);
  }
  .families button {
    padding: var(--space-2) 0;
    border: 0;
    background: none;
    cursor: pointer;
    font-family: var(--font-sans);
    font-size: 0.8125rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--almanac-ink-muted);
  }
  .families button.active,
  .families button:hover {
    color: var(--almanac-accent);
    font-weight: 700;
  }
  .families button:focus-visible,
  .filters button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  /* The filters: hairline controls under small-caps labels. */
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .filters label {
    display: grid;
    gap: 0.3rem;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: 0.64rem;
    text-transform: uppercase;
    letter-spacing: 0.1em;
  }
  .filters select {
    min-width: 9rem;
    border: 1px solid var(--almanac-rule-soft);
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    border-radius: 0;
    font: inherit;
    font-size: 0.75rem;
  }
  .refresh-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.1rem;
    height: 2.1rem;
    padding: 0;
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 50%;
    background: none;
    color: var(--almanac-ink-muted);
    cursor: pointer;
  }
  .refresh-btn:hover {
    color: var(--almanac-accent);
    border-color: var(--almanac-accent);
  }
  .refresh-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  :global(.refresh-btn .spin) {
    animation: almanac-media-spin 0.8s linear infinite;
  }
  @keyframes almanac-media-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
</style>
