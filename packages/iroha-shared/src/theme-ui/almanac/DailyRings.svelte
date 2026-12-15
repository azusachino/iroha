<script lang="ts">
  // Almanac Daily's rings block: the latest day's rings as concentric arcs
  // in ink and the ring mark colours — the ring look the Almanac Today
  // sheet introduced — with the ruled legend beside them. The geometry is
  // the shared ring shaping, and the legend restates the shared gauge's
  // provenance wording through the shared helpers, so the wording lives in
  // one place; only this ruled presentation is Almanac's.
  import type { ActivityRing } from "../../view-contracts/daily-view";
  import { ringShape } from "../components/RingGauge";
  import { ringLegend } from "./daily";

  const RINGS_SIZE = 132;
  const RINGS_STROKE = 10;
  const RINGS_GAP = 4;
  const RINGS_CENTER = RINGS_SIZE / 2;

  let { rings }: { rings: ActivityRing[] } = $props();

  // The rings, shaped once for both the arcs and the legend lines.
  // Outermost ring first, like the shared gauge draws them.
  const ringGeom = $derived(
    rings.map((ring, index) => {
      const shape = ringShape(ring);
      return {
        ring,
        shape,
        legend: ringLegend(ring, shape),
        radius:
          RINGS_CENTER -
          RINGS_STROKE / 2 -
          (RINGS_STROKE + RINGS_GAP) * index,
      };
    }),
  );
</script>

<div class="rings">
  <svg
    viewBox={`0 0 ${RINGS_SIZE} ${RINGS_SIZE}`}
    width={RINGS_SIZE}
    height={RINGS_SIZE}
    role="img"
    aria-label="Activity rings"
  >
    {#each ringGeom as g}
      <circle
        class="track"
        cx={RINGS_CENTER}
        cy={RINGS_CENTER}
        r={g.radius}
        stroke-width={RINGS_STROKE}
      />
    {/each}
    {#each ringGeom as g}
      {#if g.shape.mode !== "none" && g.shape.pct > 0}
        <circle
          class="arc"
          class:baseline={g.shape.mode === "baseline"}
          class:closed={g.shape.closed}
          cx={RINGS_CENTER}
          cy={RINGS_CENTER}
          r={g.radius}
          stroke-width={RINGS_STROKE}
          stroke={g.ring.color}
          pathLength="100"
          stroke-dasharray={g.shape.dash ?? `${g.shape.pct} 100`}
          stroke-linecap={g.shape.mode === "baseline" ? "butt" : "round"}
          transform={`rotate(-90 ${RINGS_CENTER} ${RINGS_CENTER})`}
        />
      {/if}
    {/each}
  </svg>
  <ul class="ring-legend">
    {#each ringGeom as g (g.ring.label)}
      <li>
        <span class="ring-key">{g.ring.label}</span>
        <span class="ring-value">
          {g.legend.value}<span class="ring-ref">
            {g.legend.reference}</span
          >
        </span>
        {#if g.legend.met}<span class="ring-met">goal met</span>{/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  /* The rings: concentric arcs on hairline ink tracks, the legend beside
     them as small-caps keys over serif tabular values. */
  .rings {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-5);
    min-width: 0;
  }
  .rings svg {
    flex: 0 0 auto;
  }
  .track {
    fill: none;
    stroke: var(--almanac-rule-soft);
  }
  .arc {
    fill: none;
    transition: stroke-dasharray var(--motion-data-update);
  }
  /* A value-only arc is dimmer and segmented (the shaping supplies the dash
     list), so the distinction survives greyscale and colour-vision
     differences — the same reading Grapher's gauge gives it. */
  .arc.baseline {
    opacity: 0.55;
  }
  @media (forced-colors: active) {
    .arc.baseline {
      opacity: 1;
      stroke-dasharray: 3 3;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .arc {
      transition: none;
    }
  }
  .ring-legend {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
    min-width: 0;
    flex: 1 1 12rem;
  }
  .ring-legend li {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    min-width: 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block: var(--space-1);
  }
  .ring-legend li:first-child {
    border-block-start: 0;
  }
  .ring-key {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .ring-value {
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-subhead);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink);
  }
  .ring-ref {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    color: var(--almanac-ink-muted);
  }
  .ring-met {
    margin-inline-start: auto;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-accent);
  }

  @media (max-width: 640px) {
    .ring-value {
      font-size: var(--type-body);
    }
    .ring-met {
      margin-inline-start: 0;
    }
  }
</style>
