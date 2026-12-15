<script lang="ts">
  // The Almanac media ledger: the day's exact media sessions as ruled rows —
  // a wall-clock time, the title in the theme serif (CJK titles wrap and
  // never overflow), and the event's own wording under it — then the day's
  // dated provider updates as ruled rows on the same tokens, worded through
  // the shared media-update helpers rather than a second copy.
  import type { MediaChange, MediaHomeEvent } from "../../domain/media-types";
  import {
    mediaEventVerb,
    secondaryOriginalTitle,
  } from "../../domain/media";
  import {
    mediaUpdateBasisLabel,
    mediaUpdateDateLabel,
    mediaUpdateLabel,
  } from "../components/media-update";
  import { clockTime } from "./today";

  let {
    events,
    updates = [],
    onOpenMedia,
  }: {
    events: MediaHomeEvent[];
    updates?: MediaChange[];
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
{#if updates.length}
  <h3 class="updates-label">Dated provider updates</h3>
  <ul class="almanac-updates">
    {#each updates as update (update.id)}
      <li>
        <span class="at">{mediaUpdateDateLabel(update)}</span>
        <span class="entry">
          <button
            type="button"
            class="title"
            onclick={() => onOpenMedia(update.media_id)}
          >
            {update.title}{#if secondaryOriginalTitle(update.title, update.original_title)}<small
                class="orig"
              >
                {secondaryOriginalTitle(update.title, update.original_title)}
              </small>{/if}
          </button>
          <span class="wording">
            {[mediaUpdateLabel(update), mediaUpdateBasisLabel(update)]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .ledger {
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .ledger li,
  .almanac-updates li {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 var(--space-3);
    padding: var(--space-2) 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    min-width: 0;
  }
  .almanac-updates {
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .updates-label {
    margin: var(--space-3) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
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
