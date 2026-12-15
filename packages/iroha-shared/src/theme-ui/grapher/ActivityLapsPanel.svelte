<script lang="ts">
  // The activity detail's laps centrepiece: the per-lap chart and the exact
  // splits table, split from ActivityDetail by responsibility so neither
  // file carries the other's size budget. The provenance line and the
  // splits table are the shared ones both languages render
  // (components/lapsPanelMeta and ActivityLapsTable), so neither language
  // grows a second table that can drift.
  import type { Lap } from "../../domain/activity";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import LapChart from "../components/LapChart.svelte";
  import ActivityLapsTable from "../components/ActivityLapsTable.svelte";
  import { lapsPanelMeta } from "../components/activity-detail-figures";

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
    <span>{lapsPanelMeta(lapsDerived, indoor)}</span>
  {/snippet}
  <LapChart {laps} {swimming} />
  <ActivityLapsTable {laps} />
</PanelFrame>
