<script lang="ts">
  import type { MediaThemeProps } from "../../domain/media";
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
    family: MediaThemeProps["family"];
    status: MediaThemeProps["status"];
    completedYear: string;
    yearOptions: MediaThemeProps["yearOptions"];
    refreshing?: boolean;
    onFamily: (value: string) => void;
    onStatus: (value: string) => void;
    onYear: (value: string) => void;
    onRefresh?: () => void | Promise<void>;
  } = $props();

  let selectedYear = $state("");
  let yearSelect = $state<HTMLSelectElement>();
  $effect(() => {
    selectedYear = completedYear;
    if (yearSelect && yearSelect.value !== completedYear) {
      yearSelect.value = completedYear;
    }
  });

  const families = [
    { value: "", label: "All" },
    { value: "anime", label: "Anime" },
    { value: "manga_book", label: "Manga & light novels" },
    { value: "book", label: "Books" },
    { value: "game", label: "Games" },
  ];
</script>

<header class="domain-header" role="region" aria-label="Library header">
  <div class="header-copy">
    <h1 id="grapher-media-title">Library</h1>
    <p>Watch, reading, and game history</p>
  </div>
</header>
<nav class="tabs" aria-label="Media family">
  {#each families as option (option.value)}<button
      class:active={family === option.value}
      aria-pressed={family === option.value}
      type="button"
      onclick={() => onFamily(option.value)}>{option.label}</button
    >{/each}
</nav>
<div class="filters">
  <label
    >Status<select
      value={status}
      onchange={(event) =>
        onStatus((event.currentTarget as HTMLSelectElement).value)}
      ><option value="">All statuses</option><option value="in_progress"
        >In progress</option
      ><option value="completed">Completed</option><option value="planned"
        >Planned</option
      ><option value="abandoned">Abandoned</option></select
    ></label
  >
  <label
    >Completed year<select
      bind:this={yearSelect}
      bind:value={selectedYear}
      onchange={(event) =>
        onYear((event.currentTarget as HTMLSelectElement).value)}
      ><option value="">Lifetime</option
      >{#each yearOptions as option (option.year)}<option value={option.year}
          >{option.year}</option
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
  h1,
  p {
    margin: 0;
  }
  h1 {
    font-family: var(--font-sans);
    font-size: var(--grapher-utility-title-size);
    letter-spacing: -0.05em;
    line-height: 1;
  }
  .domain-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding-bottom: 1.25rem;
    border-bottom: 1px solid var(--border);
    font-family: var(--font-sans);
  }
  .header-copy h1 {
    margin: 0;
    font-family: var(--font-serif);
    font-weight: 500;
    font-size: var(--type-display);
    line-height: 1.2;
    letter-spacing: -0.02em;
  }
  .header-copy p {
    margin: 0.25rem 0 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--text-muted);
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.7rem;
  }
  button {
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 0.45rem 0.7rem;
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: 0.7rem;
    cursor: pointer;
  }
  button.active,
  button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.8rem;
  }
  .refresh-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.1rem;
    height: 2.1rem;
    padding: 0;
    border-radius: 50%;
  }
  .refresh-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  :global(.refresh-btn .spin) {
    animation: media-spin 0.8s linear infinite;
  }
  @keyframes media-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
  label {
    display: grid;
    gap: 0.3rem;
    color: var(--text-muted);
    font-size: 0.64rem;
    text-transform: uppercase;
  }
  select {
    min-width: 9rem;
    border-radius: var(--radius, 14px);
    font: inherit;
    font-size: 0.75rem;
  }
</style>
