<script lang="ts">
  // The activity detail's exact splits table, shared by Grapher's and
  // Almanac's lap panels: one definition of the columns, the cell values
  // and the phone-width compaction, so the two languages never grow second
  // tables that drift. The wrapper is a size container so a phone-width
  // card can trade the table's breathing room for fit: the five lap
  // columns are compact enough to show whole at 390px instead of scrolling
  // behind a cut edge the reader has no reason to suspect exists. Above
  // 24rem the table keeps its comfortable padding and spans the panel.
  import type { Lap } from "../../domain/activity";
  import MetricTable from "../../components/MetricTable.svelte";
  import {
    formatDistance,
    formatDuration,
    formatHr,
    formatPace,
  } from "../../format/format";

  let { laps }: { laps: Lap[] } = $props();
</script>

<div class="laps-table">
  <MetricTable
    ariaLabel="Activity laps"
    caption="Recorded lap splits"
    nowrap
    numericAlign
    dense
  >
    <thead>
      <tr>
        <th>Lap</th>
        <th>Distance</th>
        <th>Duration</th>
        <th>Pace</th>
        <th>Avg HR</th>
      </tr>
    </thead>
    <tbody>
      {#each laps as lap (lap.id)}
        <tr>
          <td>{lap.lap_no}</td>
          <td>{formatDistance(lap.distance_m)}</td>
          <td>{formatDuration(lap.duration_s)}</td>
          <td>{formatPace(lap.avg_pace_s_per_km)}</td>
          <td>{formatHr(lap.avg_hr)}</td>
        </tr>
      {/each}
    </tbody>
  </MetricTable>
</div>

<style>
  .laps-table {
    container-type: inline-size;
  }

  @container (max-width: 24rem) {
    .laps-table :global(table) {
      min-width: 0;
    }
    .laps-table :global(table :is(th, td)) {
      padding-left: var(--space-1);
      padding-right: var(--space-1);
    }
  }
</style>
