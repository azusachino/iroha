<script lang="ts">
  // The Almanac ring gauge: the day's three activity rings drawn as
  // concentric arcs on the broadsheet's tokens — a soft-rule track, each arc
  // in its ring's own mark colour — with the value / goal numbers readable
  // beside it in the legend. The 2026-12-15 amendment to ADR-0014 reverses
  // D3, so the ruled figures' progress rules give way to the gauge; the
  // goal/baseline shaping is the shared `ringShape` (components/RingGauge),
  // never re-derived here.
  import type { ActivityRing } from "../../view-contracts/daily-view";
  import { ringShape } from "../components/RingGauge";
  import { figureGoal, figureNote, figureNumber } from "./today";

  let { rings, size = 148 }: { rings: ActivityRing[]; size?: number } =
    $props();

  const center = $derived(size / 2);
  const stroke = 10;
  const gap = 3;

  // Outermost ring first; each inner ring steps in by stroke+gap. The
  // wording (goal, median note) is the same pure wording the ruled figures
  // used, so the legend and the old figures cannot disagree.
  const geom = $derived(
    rings.map((ring, index) => {
      const shape = ringShape(ring);
      return {
        ring,
        radius: center - stroke / 2 - index * (stroke + gap),
        shape,
        value: figureNumber(ring.value),
        goal: figureGoal(ring, shape.mode),
        note: figureNote(shape.mode, Math.round(shape.pct)),
      };
    }),
  );
</script>

<div class="rings">
  <svg
    viewBox={`0 0 ${size} ${size}`}
    width={size}
    height={size}
    role="img"
    aria-label="Activity rings"
  >
    {#each geom as g (g.ring.label)}
      <circle
        class="track"
        cx={center}
        cy={center}
        r={g.radius}
        stroke-width={stroke}
      />
    {/each}
    {#each geom as g (g.ring.label)}
      {#if g.shape.mode !== "none" && g.shape.pct > 0}
        <circle
          class="arc"
          class:baseline={g.shape.mode === "baseline"}
          cx={center}
          cy={center}
          r={g.radius}
          stroke-width={stroke}
          stroke={g.ring.color}
          pathLength="100"
          stroke-dasharray={g.shape.dash ?? `${g.shape.pct} 100`}
          stroke-linecap={g.shape.mode === "baseline" ? "butt" : "round"}
          transform={`rotate(-90 ${center} ${center})`}
        />
      {/if}
    {/each}
  </svg>
  <ul class="legend">
    {#each geom as g (g.ring.label)}
      <li>
        <span class="row">
          <i
            class="dot"
            style={`background:${g.ring.color}`}
            aria-hidden="true"
          ></i>
          <span class="lbl">{g.ring.label}</span>
          <span class="val">
            <span class="num">{g.value}</span>{#if g.goal}<span class="goal"> {g.goal}</span>{/if}
          </span>
        </span>
        {#if g.note}<span class="note">{g.note}</span>{/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .rings {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-5);
    margin: var(--space-2) 0 var(--space-3);
    min-width: 0;
  }
  svg {
    flex: 0 0 auto;
  }
  .track {
    fill: none;
    stroke: var(--almanac-rule-soft);
  }
  .arc {
    fill: none;
  }
  /* A value-only arc is dimmer and segmented (the dash list comes from the
     shared shaping), so the distinction survives a greyscale print and a
     colour-vision difference, not just a hue. */
  .arc.baseline {
    opacity: 0.55;
  }
  @media (forced-colors: active) {
    /* Author colours are replaced in forced colours; the dash pattern is
       the only thing left to tell a baseline arc from a goal arc. */
    .arc.baseline {
      opacity: 1;
      stroke-dasharray: 3 3;
    }
  }
  .legend {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
    min-width: 0;
    flex: 1 1 9rem;
  }
  .legend li {
    display: grid;
    gap: 0.05rem;
    min-width: 0;
  }
  .row {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    min-width: 0;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    align-self: center;
    flex: 0 0 auto;
  }
  .lbl {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .val {
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-subhead);
    font-weight: 700;
    color: var(--almanac-ink);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .goal {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    color: var(--almanac-ink-muted);
    white-space: nowrap;
  }
  .note {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
    overflow-wrap: anywhere;
  }
  @media (max-width: 768px) {
    .val {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
</style>
