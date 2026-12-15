<script lang="ts">
  // The activity detail's laps section, Almanac's version of the split
  // Grapher's composition makes: the per-lap chart and the exact splits
  // table under one ruled label. The provenance line and the splits table
  // are the shared ones both languages render (components/lapsPanelMeta and
  // ActivityLapsTable), so neither language grows a second table that can
  // drift. Split from ActivityDetail by responsibility so neither file
  // carries the other's size budget.
  import type { Lap } from "../../domain/activity";
  import LapChart from "../components/LapChart.svelte";
  import ActivityLapsTable from "../components/ActivityLapsTable.svelte";
  import { lapsPanelMeta } from "../components/activity-detail-figures";
  import RuledSection from "./RuledSection.svelte";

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

<RuledSection label="Lap chart">
  <p class="panel-meta">{lapsPanelMeta(lapsDerived, indoor)}</p>
  <LapChart {laps} {swimming} />
  <ActivityLapsTable {laps} />
</RuledSection>

<style>
  /* The muted provenance line under the ruled label. */
  .panel-meta {
    margin: calc(-1 * var(--space-1)) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
</style>
