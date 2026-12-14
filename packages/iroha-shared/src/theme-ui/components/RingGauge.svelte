<script lang="ts">
  import type { ActivityRing } from "../../view-contracts/daily-view";
  import { formatDateShort } from "../../format/format";
  import { ringShape, type RingMode } from "./RingGauge";
  // Apple-style concentric activity rings. Form = progress-to-goal, so the
  // honest mark is a radial gauge. Arcs use the validated MARK-tier trio
  // (Move=magenta, Exercise=amber, Stand=teal, CVD-safe); the neon glow is
  // chrome only and every arc carries a numeric label (legend), so meaning
  // never rests on hue. pathLength=100 lets us set the sweep as a plain %.
  export type Ring = ActivityRing;

  let { rings, size = 132 }: { rings: Ring[]; size?: number } = $props();

  const center = $derived(size / 2);
  const stroke = 11;
  const gap = 4;

  function display(value: number): string {
    return Number.isFinite(value) ? Math.round(value).toLocaleString() : "—";
  }

  // detail states how the value was judged, in words: a goal, a carried goal
  // with the day it was recorded, or a trailing median because no goal was
  // ever recorded. Never an error tone -- a missing goal is a missing setting,
  // not a failed day.
  function detail(ring: Ring, mode: RingMode): string {
    if (mode === "goal") {
      const suffix = ring.goalAsOf
        ? ` · goal from ${formatDateShort(ring.goalAsOf)}`
        : "";
      return `/${display(ring.goal)} ${ring.unit}${suffix}`;
    }
    if (mode === "baseline") {
      return `${ring.unit} · no goal recorded · vs your 28-day median ${display(ring.baseline ?? 0)} ${ring.unit}`;
    }
    return `${ring.unit} · no goal recorded · no recent history`;
  }

  // Outermost ring first; each inner ring steps in by stroke+gap.
  const geom = $derived(
    rings.map((ring, index) => ({
      ring,
      radius: center - stroke / 2 - index * (stroke + gap),
      shape: ringShape(ring),
    })),
  );
</script>

<div class="ring-gauge" style={`--gsize:${size}px`}>
  <svg
    viewBox={`0 0 ${size} ${size}`}
    width={size}
    height={size}
    role="img"
    aria-label="Activity rings"
  >
    {#each geom as g}
      <circle
        class="track"
        cx={center}
        cy={center}
        r={g.radius}
        stroke-width={stroke}
      />
    {/each}
    {#each geom as g}
      {#if g.shape.mode !== "none" && g.shape.pct > 0}
        <circle
          class="arc"
          class:closed={g.shape.closed}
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
    {#each geom as g}
      <li>
        <span class="dot" style={`background:${g.ring.color}`}></span>
        <span class="lbl">{g.ring.label}</span>
        <span class="val">
          {display(g.ring.value)}<span class="goal">
            {detail(g.ring, g.shape.mode)}
          </span>
          {#if g.shape.closed}<span class="check" aria-label="goal met">✓</span
            >{/if}
        </span>
      </li>
    {/each}
  </ul>
</div>

<style>
  .ring-gauge {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.1rem;
    min-width: 0;
  }
  svg {
    flex: 0 0 auto;
  }
  .track {
    fill: none;
    stroke: color-mix(in srgb, var(--text-muted) 22%, transparent);
  }
  .arc {
    fill: none;
    transition: stroke-dasharray var(--motion-data-update);
  }
  /* A value-only arc: dimmer and segmented, so the distinction survives a
     greyscale print and a colour-vision difference, not just a hue. */
  .arc.baseline {
    opacity: 0.55;
  }
  @media (forced-colors: active) {
    /* Author colours are replaced in forced colours; the dash pattern is the
       only thing left to tell a baseline arc from a goal arc. */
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
  .legend {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
    min-width: 0;
    flex: 1 1 8rem;
  }
  .legend li {
    display: grid;
    grid-template-columns: auto auto 1fr;
    align-items: baseline;
    gap: 0.4rem 0.5rem;
    min-width: 0;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    align-self: center;
  }
  .lbl {
    font-size: 0.82rem;
    color: var(--text-muted);
  }
  .val {
    font-size: 0.92rem;
    font-weight: 650;
    color: var(--text);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .goal {
    font-weight: 400;
    color: var(--text-muted);
  }
  .check {
    color: var(--accent);
    font-weight: 700;
    margin-left: 0.15rem;
  }
  @media (max-width: 640px) {
    .legend {
      flex-basis: 100%;
    }
    .val {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
</style>
