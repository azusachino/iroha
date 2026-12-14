<script lang="ts">
  import type { Lap } from "../../domain/activity";
  import MetricTable from "../../components/MetricTable.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import LapChart from "../components/LapChart.svelte";
  import {
    formatDistance,
    formatDuration,
    formatHr,
    formatPace,
  } from "../../format/format";

  // The activity detail's laps centrepiece: the per-lap chart and the exact
  // splits table, split from ActivityDetail by responsibility so neither
  // file carries the other's size budget.
  let {
    laps,
    lapsDerived,
    indoor,
    swimming,
  }: {
    laps: Lap[];
    lapsDerived: boolean;
    indoor: boolean;
    swimming: boolean;
  } = $props();
</script>

<PanelFrame title="Lap chart">
  {#snippet meta()}
    <span>
      {lapsDerived
        ? indoor
          ? "Sample-derived intervals"
          : "Route-derived intervals"
        : "Measured intervals"}
    </span>
  {/snippet}
  <LapChart {laps} {swimming} />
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
</PanelFrame>

<style>
  /* A size container, so a phone-width card can trade the table's breathing
     room for fit: the five lap columns are compact enough to show whole at
     390px instead of scrolling behind a cut edge the reader has no reason
     to suspect exists. Above 24rem the table keeps its comfortable padding
     and spans the panel. */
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
