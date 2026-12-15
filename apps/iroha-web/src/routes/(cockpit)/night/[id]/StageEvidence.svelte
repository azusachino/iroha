<script lang="ts">
  import { formatDate, formatDuration } from "$lib/format";
  import { sleepStageColor } from "@iroha/shared/domain/sleep-stages";

  import type { StageRow, StageTotal } from "./stage-rows";

  let {
    rows,
    totals,
    observedSeconds,
  }: {
    rows: StageRow[];
    totals: StageTotal[];
    observedSeconds: number;
  } = $props();
</script>

<section class="tile evidence-card" aria-labelledby="stage-evidence-title">
  <div class="section-heading">
    <div>
      <p class="eyebrow">Stage evidence</p>
      <h2 id="stage-evidence-title">Every recorded interval</h2>
    </div>
    <span class="section-note">
      {rows.length} intervals · {formatDuration(observedSeconds)} observed
    </span>
  </div>

  {#if totals.length}
    <div class="stage-summary" aria-label="Stage totals">
      {#each totals as item (item.stage)}
        <div>
          <span>{item.stage}</span>
          <strong>{formatDuration(item.duration)}</strong>
          <small>{Math.round(item.share)}% of observed stages</small>
        </div>
      {/each}
    </div>
  {/if}

  {#if rows.length}
    <div class="segment-table">
      <table>
        <caption> Canonical sleep stage intervals in source order </caption>
        <thead>
          <tr>
            <th>#</th>
            <th>Stage</th>
            <th>Started</th>
            <th>Ended</th>
            <th>Duration</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.number)}
            <tr>
              <td>{row.number}</td>
              <td>
                <span
                  class="stage-dot"
                  style={`background: ${sleepStageColor(row.rawStage)}`}
                ></span>
                {row.stage}
              </td>
              <td>{formatDate(row.startedAt)}</td>
              <td>{formatDate(row.endedAt)}</td>
              <td>{formatDuration(row.duration)}</td>
              <td>
                {observedSeconds > 0
                  ? `${Math.round((row.duration / observedSeconds) * 100)}%`
                  : "—"}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="evidence-note">
      Intervals are the canonical stage records returned by Iroha. The stacked
      chart summarizes them; this table preserves their order and exact
      canonical timestamps.
    </p>
  {:else}
    <p class="muted">This session has no stage samples.</p>
  {/if}
</section>

<style>
  .evidence-card {
    padding: clamp(1.15rem, 3vw, 2rem);
  }
  .section-heading {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: start;
    margin-bottom: 1rem;
  }
  .section-heading h2 {
    font-size: 1.2rem;
  }
  .stage-summary {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 0.6rem;
    margin-bottom: 1.15rem;
  }
  .stage-summary div {
    display: grid;
    gap: 0.25rem;
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 3px);
    background: color-mix(in srgb, var(--surface-2) 70%, transparent);
  }
  /* Almanac: the totals read as ruled boxes on the paper — no glass
     surface, which Grapher's surface mix would leave on the broadsheet. */
  :global([data-language="almanac"]) .stage-summary div {
    border-color: var(--almanac-rule-soft);
    border-radius: 0;
    background: var(--almanac-paper);
  }
  .stage-summary span,
  .stage-summary small {
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .stage-summary strong {
    font-size: 1.05rem;
    font-variant-numeric: tabular-nums;
  }
  .segment-table {
    overflow-x: auto;
  }
  table {
    width: 100%;
    min-width: 48rem;
    border-collapse: collapse;
    font-size: 0.78rem;
  }
  caption {
    margin-bottom: 0.6rem;
    color: var(--text-muted);
    font-size: 0.72rem;
    text-align: left;
  }
  th,
  td {
    border-top: 1px solid var(--border);
    padding: 0.65rem 0.45rem;
    text-align: left;
    white-space: nowrap;
  }
  th {
    color: var(--text-muted);
    font-size: 0.66rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  td {
    font-variant-numeric: tabular-nums;
  }
  td:nth-child(2) {
    font-weight: 700;
  }
  .stage-dot {
    display: inline-block;
    width: 0.55rem;
    height: 0.55rem;
    margin-right: 0.35rem;
    border-radius: 50%;
    background: var(--text-muted);
  }
  .evidence-note {
    margin: 0.85rem 0 0;
    color: var(--text-muted);
    font-size: 0.78rem;
    line-height: 1.5;
  }
</style>
