<script lang="ts">
  // The Overview's activity calendar in Almanac: the shared
  // `ActivityHeatmap` in a ruled section with its active-day count. The
  // heatmap component stays shared — this wrapper only dresses it onto the
  // paper through the almanac tokens: square cells, the empty level as the
  // ink-washed rule tone — past 3:1 against the paper in both modes, the
  // slice-63 fix round's finding — and the accent ramp over it with no
  // glow, so the calendar reads on cream and charcoal in both modes.
  import type { ActivityActiveDay } from "../../domain/activity";
  import ActivityHeatmap from "../components/ActivityHeatmap.svelte";
  import { formatMetricValue } from "../../format/format";
  import RuledSection from "./RuledSection.svelte";

  let {
    days,
    endDay,
    activeDayCount,
  }: {
    days: ActivityActiveDay[];
    endDay: string;
    activeDayCount: number;
  } = $props();
</script>

<div class="almanac-calendar">
  <RuledSection label="Activity calendar">
    <div class="section-head">
      <span class="section-meta">
        {formatMetricValue(activeDayCount, "count")} active {activeDayCount === 1 ? "day" : "days"}
      </span>
    </div>
    <ActivityHeatmap {days} {endDay} title="Activity calendar" embedded />
  </RuledSection>
</div>

<style>
  /* The wrapper stays out of the host grid's layout and anchors the cell
     ramp: every level mixes over one base tone, ink-washed past 3:1
     against the paper in both modes. */
  .almanac-calendar {
    display: contents;
    --almanac-cell-base: color-mix(
      in srgb,
      var(--almanac-ink-muted) 70%,
      var(--almanac-rule-soft)
    );
  }

  .section-head {
    display: flex;
    justify-content: flex-end;
    min-height: var(--control-target-min);
    align-items: center;
  }

  .section-meta {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--almanac-ink-muted);
  }

  /* The shared heatmap dressed onto the paper: every background rule
     carries its own level so it replaces the shared surface-2 mixes
     exactly, at higher specificity than the component's own. */
  .almanac-calendar :global(.activity-heatmap .cell) {
    border-radius: 0;
  }

  .almanac-calendar :global(.activity-heatmap .cell[data-level="0"]) {
    background: var(--almanac-cell-base);
  }

  .almanac-calendar :global(.activity-heatmap .cell[data-level="1"]) {
    background: color-mix(
      in srgb,
      var(--almanac-accent) 35%,
      var(--almanac-cell-base)
    );
  }

  .almanac-calendar :global(.activity-heatmap .cell[data-level="2"]) {
    background: color-mix(
      in srgb,
      var(--almanac-accent) 58%,
      var(--almanac-cell-base)
    );
  }

  .almanac-calendar :global(.activity-heatmap .cell[data-level="3"]) {
    background: color-mix(
      in srgb,
      var(--almanac-accent) 82%,
      var(--almanac-cell-base)
    );
  }

  .almanac-calendar :global(.activity-heatmap .cell[data-level="4"]) {
    background: var(--almanac-accent);
    box-shadow: none;
  }

  .almanac-calendar :global(.activity-heatmap .weekday-labels),
  .almanac-calendar :global(.activity-heatmap .legend) {
    color: var(--almanac-ink-muted);
  }
</style>
