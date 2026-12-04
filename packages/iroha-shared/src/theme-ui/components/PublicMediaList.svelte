<script lang="ts">
  import PanelFrame from "../../components/PanelFrame.svelte";
  import type { PublicMediaRow } from "../../domain/public-media";

  let { label, rows }: { label: string; rows: PublicMediaRow[] } = $props();
</script>

<PanelFrame {label}>
  <ul class="media-list">
    {#each rows as row (row.id)}
      <li class="media-row">
        <div class="media-main">
          {#if row.originalTitle}
            <span class="media-title">{row.originalTitle}</span>
            <span class="media-resolved">{row.title}</span>
          {:else}
            <span class="media-title">{row.title}</span>
          {/if}
          <span class="media-meta"
            >{[row.format, row.status, row.progress]
              .filter(Boolean)
              .join(" · ")}</span
          >
        </div>
        {#if row.date}
          <span class="media-date"
            >{row.dateLabel} <time datetime={row.date}>{row.date}</time></span
          >
        {/if}
      </li>
    {/each}
  </ul>
</PanelFrame>

<style>
  .media-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .media-row {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.35rem 1rem;
    align-items: baseline;
    padding: 0.8rem 0;
    border-bottom: 1px solid var(--border);
  }
  .media-row:last-child {
    border-bottom: 0;
  }
  .media-main {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .media-title {
    display: block;
    font-weight: 600;
    line-height: 1.35;
  }
  .media-resolved {
    display: block;
    font-size: 0.82rem;
    line-height: 1.35;
    color: var(--text-muted);
  }
  .media-meta,
  .media-date {
    color: var(--text-muted);
    font-size: 0.8rem;
  }
  .media-meta {
    display: block;
    margin-top: 0.18rem;
  }
  .media-date {
    flex-shrink: 0;
    font-size: 0.75rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
</style>
