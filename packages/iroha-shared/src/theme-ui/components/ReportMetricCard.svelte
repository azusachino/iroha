<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    label,
    title,
    summary,
    tone = "default",
    children,
  }: {
    label: string;
    title: string;
    summary?: string;
    tone?: "default" | "feature" | "quiet";
    children: Snippet;
  } = $props();
</script>

<article
  class:feature={tone === "feature"}
  class:quiet={tone === "quiet"}
  class="report-metric-card"
  aria-label={title}
>
  <header class="panel-frame-header">
    <h3 class="panel-frame-title">{title}</h3>
    <div class="panel-frame-meta">
      <span>{label}{summary ? ` · ${summary}` : ""}</span>
    </div>
  </header>
  <div class="metric-body">
    {@render children()}
  </div>
</article>

<style>
  .report-metric-card {
    display: grid;
    min-width: 0;
    gap: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: var(--pad-card);
    background: var(--tile-surface, var(--surface));
    box-shadow: var(--tile-shadow), var(--tile-rim);
  }

  .report-metric-card.feature {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--border));
  }

  .report-metric-card.quiet {
    background: color-mix(in srgb, var(--surface) 88%, var(--surface-2));
  }

  .panel-frame-header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
  }

  .panel-frame-title {
    margin: 0;
    font-size: var(--type-title-small);
    font-weight: 700;
    line-height: 1.25;
  }

  .panel-frame-meta {
    margin-left: auto;
    color: var(--text-muted);
    font-size: var(--type-caption);
  }

  .metric-body {
    min-width: 0;
  }
</style>
