<script lang="ts">
  // The Almanac section tabs: small uppercase spaced labels over a hairline
  // rule, the selected one in the accent with an accent underline (prototype's
  // `.tabs`). The tab machinery is the archive's own: the ids, the
  // aria-controls/aria-labelledby wiring the panels resolve, the roving
  // tabindex and the arrow-key handler all arrive from the caller, so a tab
  // switch behaves identically under every design language.
  let {
    tabs,
    selected,
    onSelectTab,
    onTabKeydown,
  }: {
    tabs: { id: string; label: string }[];
    selected: string;
    onSelectTab: (id: string) => void;
    onTabKeydown: (event: KeyboardEvent) => void;
  } = $props();
</script>

<div class="tabs" role="tablist" aria-label="Archive sections">
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      role="tab"
      id={`archive-tab-${tab.id}`}
      aria-selected={selected === tab.id}
      aria-controls={`archive-panel-${tab.id}`}
      tabindex={selected === tab.id ? 0 : -1}
      onclick={() => onSelectTab(tab.id)}
      onkeydown={onTabKeydown}
    >
      {tab.label}
    </button>
  {/each}
</div>

<style>
  .tabs {
    display: flex;
    gap: var(--space-5);
    border-block-end: 1px solid var(--almanac-rule);
    /* One row that scrolls in its own box when the labels need more room
       than the column has: the page never overflows at 390px. */
    overflow-x: auto;
  }
  .tabs button {
    position: relative;
    flex: none;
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
  .tabs button[aria-selected="true"] {
    color: var(--almanac-accent);
    font-weight: 700;
  }
  /* The accent underline rides on a pseudo-element so switching tabs never
     shifts the row, and it survives forced colors where a shadow would not. */
  .tabs button[aria-selected="true"]::after {
    content: "";
    position: absolute;
    inset: auto 0 0;
    border-block-end: 3px solid var(--almanac-accent);
  }
  .tabs button:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 2px;
  }
</style>
