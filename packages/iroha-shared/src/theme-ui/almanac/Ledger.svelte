<script lang="ts">
  // The Almanac media ledger: the day's exact media sessions as ruled rows —
  // a wall-clock time, the title in the theme serif (CJK titles wrap and
  // never overflow), and the event's own wording under it. Only what the
  // records carry; the dated provider updates stay with MediaUpdateList.
  import type { MediaHomeEvent } from "../../domain/media-types";
  import { mediaEventVerb, secondaryOriginalTitle } from "../../domain/media";
  import { clockTime } from "./today";

  let {
    events,
    onOpenMedia,
  }: {
    events: MediaHomeEvent[];
    onOpenMedia: (id: string) => void;
  } = $props();
</script>

<ul class="ledger">
  {#each events as event (event.id)}
    <li>
      <span class="at">{clockTime(event.occurred_at)}</span>
      <span class="entry">
        <button
          type="button"
          class="title"
          onclick={() => onOpenMedia(event.media_id)}
        >
          {event.title}{#if secondaryOriginalTitle(event.title, event.original_title)}<small
              class="orig"
            >
              {secondaryOriginalTitle(event.title, event.original_title)}
            </small>{/if}
        </button>
        <span class="wording">{mediaEventVerb(event)}</span>
      </span>
    </li>
  {/each}
</ul>

<style>
  .ledger {
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .ledger li {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 var(--space-3);
    padding: var(--space-2) 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    min-width: 0;
  }
  .at {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
    font-variant-numeric: tabular-nums;
    padding-block-start: 0.15rem;
  }
  .entry {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }
  .title {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-family: var(--almanac-font-serif);
    font-size: 1rem;
    font-weight: 700;
    line-height: 1.3;
    text-align: left;
    cursor: pointer;
    /* A CJK title wraps instead of overflowing, at every width. */
    overflow-wrap: anywhere;
  }
  .title:hover {
    color: var(--almanac-accent);
  }
  .title:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .orig {
    display: block;
    font-weight: 400;
    font-size: 0.85rem;
    color: var(--almanac-ink-muted);
  }
  .wording {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
</style>
