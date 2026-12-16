<script lang="ts">
  // One Archify-style interactive diagram (slice 74): a desktop board of
  // boxes routed with right-angle edges inside dashed trust boundaries, a
  // mobile stack drawn from the same spec, and the intent-trace rules the
  // brief pins — hover previews a node's neighborhood, click (or Enter or
  // Space) locks it, Escape or "Clear selection" resets, and the Semantic
  // Passport below the board speaks the selected node's contract. Every
  // colour rides an Almanac token, so light and dark parity come from the
  // theme, and the board is flat and square like the broadsheet. The
  // interaction state lives in pipeline-diagram-state.svelte.ts; this view
  // renders it and mounts the reduced-motion probe.
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "../components/reveal-charts";
  import {
    DIAGRAM_TONES,
    boundaryRect,
    drawnEdgeGeometry,
    type DiagramSpec,
  } from "./how-it-works";
  import { LENSES, MOTION, PipelineDiagramState } from "./pipeline-diagram-state.svelte";

  let { spec }: { spec: DiagramSpec } = $props();

  const uid = $props.id();
  const state = new PipelineDiagramState(spec);
  const drawnEdges = $derived(drawnEdgeGeometry(spec));

  onMount(() => {
    state.reduced = prefersReducedMotion();
    if (state.reduced) state.live = false;
  });
</script>

<svelte:window onkeydown={(event) => state.onWindowKey(event)} />

<div class="diagram">
  <div class="toolbar" role="toolbar" aria-label="Diagram controls">
    <span class="toolbar-label">Lens</span>
    {#each LENSES as option (option.id)}
      <button type="button" class="chip" aria-pressed={state.lens === option.id} onclick={() => (state.lens = option.id)}>
        {option.label}
      </button>
    {/each}
    <span class="motion-controls">
      <span class="toolbar-label">Motion</span>
      {#each MOTION as option (option.label)}
        <button type="button" class="chip" aria-pressed={state.live === option.live} disabled={state.reduced}
          title={state.reduced && option.live ? "Live motion is disabled under prefers-reduced-motion" : undefined}
          onclick={() => (state.live = option.live)}
        >
          {option.label}
        </button>
      {/each}
    </span>
  </div>

  <figure class="board-figure">
    <svg
      class="board"
      class:live={state.live}
      viewBox="0 0 {spec.width} {spec.height}"
      role="group"
      aria-label={spec.ariaLabel}
    >
      <defs>
        <marker id="{uid}-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto">
          <path d="M0 0 L8 4 L0 8 Z" fill="var(--almanac-ink-muted)" />
        </marker>
        <pattern id="{uid}-grid" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M28 0 H0 V28" fill="none" stroke="var(--chart-grid)" stroke-width="1" />
        </pattern>
      </defs>
      <rect width={spec.width} height={spec.height} fill="url(#{uid}-grid)" />
      {#each spec.headers ?? [] as header (header.text)}
        <text class="board-header" x={header.x} y={header.y}>{header.text}</text>
      {/each}
      {#each spec.boundaries as boundary (boundary.id)}
        {@const rect = boundaryRect(spec, boundary)}
        <rect class="boundary" x={rect.x} y={rect.y} width={rect.w} height={rect.h} />
        <text class="boundary-label" x={rect.x + 12} y={rect.y + 16}>{boundary.label}</text>
      {/each}
      {#each drawnEdges as item (item.edge.id)}
        <path class="edge" class:dim={state.edgeDim(item.edge)} class:dashed={item.edge.dashed} d={item.path}
          marker-end={state.edgeDim(item.edge) ? null : `url(#${uid}-arrow)`} />
      {/each}
      {#each spec.nodes as node (node.id)}
        <g class="node" class:dim={state.nodeDim(node.id)} class:active={state.activeId === node.id} role="button" tabindex="0"
          aria-pressed={state.activeId === node.id} aria-label={`${node.label}. ${node.summary}`}
          style={`--tone:${DIAGRAM_TONES[node.tone]}`} onclick={() => state.toggle(node.id)}
          onpointerenter={() => (state.previewId = node.id)} onpointerleave={() => (state.previewId = null)}
          onfocus={() => (state.previewId = node.id)} onblur={() => (state.previewId = null)}
          onkeydown={(event) => state.onNodeKey(event, node.id)}
        >
          <rect class="node-box" x={node.x} y={node.y} width={node.w} height={node.h} />
          <rect class="node-accent" x={node.x} y={node.y} width={node.w} height={3} />
          <text class="node-tag" x={node.x + 10} y={node.y + 16}>{node.tag}</text>
          <text class="node-label" x={node.x + 10} y={node.y + 33}>{node.label}</text>
          <text class="node-sub" x={node.x + 10} y={node.y + 45}>{node.sublabel}</text>
        </g>
      {/each}
      {#each drawnEdges as item (item.edge.id)}
        {#if item.pill}
          <g class="pill" class:dim={state.edgeDim(item.edge)}>
            <rect x={item.pill.x} y={item.pill.y} width={item.pill.w} height={item.pill.h} />
            <text x={item.pill.x + item.pill.w / 2} y={item.pill.y + item.pill.h / 2 + 3.5}>{item.edge.label}</text>
          </g>
        {/if}
      {/each}
    </svg>
    <figcaption class="hint">
      <span class="hint-desktop">Hover or focus a node to trace its connections; click or press Enter to lock it. Escape clears the selection.</span>
      <span class="hint-mobile">Tap a step to inspect it.</span>
    </figcaption>
  </figure>

  <!-- The phone stack: same spec, vertical flow, no drawn board. -->
  <div class="stack" aria-label={spec.ariaLabel}>
    {#each state.stackGroups as group (group.stage)}
      <p class="stack-lane">{group.lane}</p>
      {#each group.nodes as node (node.id)}
        <button type="button" class="stack-node" class:active={state.activeId === node.id} class:dim={state.nodeDim(node.id)}
          aria-pressed={state.activeId === node.id} style={`--tone:${DIAGRAM_TONES[node.tone]}`}
          onclick={() => state.toggle(node.id)}
        >
          <span class="stack-tag">{node.tag}</span>
          <span class="stack-label">{node.label}</span>
          <span class="stack-sub">{node.sublabel}</span>
        </button>
      {/each}
    {/each}
  </div>

  <div class="passport" aria-live="polite">
    {#if state.selected}
      <div class="passport-head">
        <span class="passport-tag">{state.selected.tag}</span>
        <h4 class="passport-label">{state.selected.label}</h4>
        {#if state.selected.contract}
          <span class="passport-contract">{state.selected.contract}</span>
        {/if}
        <button type="button" class="chip" onclick={() => state.clear()}>Clear selection</button>
      </div>
      <p class="passport-summary">{state.selected.summary}</p>
      {#if state.selected.rules.length}
        <dl class="passport-rules">
          {#each state.selected.rules as rule (rule)}
            <dt>Rule</dt>
            <dd>{rule}</dd>
          {/each}
        </dl>
      {/if}
      {#if state.neighborhood && state.neighborhood.upstream.length}
        <div class="chips">
          <span class="chips-label">Receives from →</span>
          {#each state.neighborhood.upstream as node (node.id)}
            <button type="button" class="chip" onclick={() => (state.lockedId = node.id)}>{node.label}</button>
          {/each}
        </div>
      {/if}
      {#if state.neighborhood && state.neighborhood.downstream.length}
        <div class="chips">
          <span class="chips-label">Feeds into →</span>
          {#each state.neighborhood.downstream as node (node.id)}
            <button type="button" class="chip" onclick={() => (state.lockedId = node.id)}>{node.label}</button>
          {/each}
        </div>
      {/if}
    {:else}
      <p class="passport-empty">Select a node to read its contract.</p>
    {/if}
  </div>
</div>

<style>
  .diagram { display: grid; min-inline-size: 0; gap: var(--space-3); }
  .toolbar, .chips { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .toolbar-label, .chips-label {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }

  .chip {
    font-size: 0.6875rem;
    padding: 0.2rem 0.6rem;
    background: var(--almanac-paper);
    color: var(--almanac-ink-muted);
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 0;
    cursor: pointer;
  }
  .chip:hover { color: var(--almanac-ink); border-color: var(--almanac-ink-muted); }
  .chip[aria-pressed="true"] { color: var(--almanac-paper); background: var(--almanac-ink); border-color: var(--almanac-ink); }
  .chip:disabled { opacity: 0.45; cursor: not-allowed; }
  .board-figure { margin: 0; min-inline-size: 0; }
  .board { display: none; inline-size: 100%; block-size: auto; }
  .chip, .board-header, .boundary-label, .node-tag, .node-sub, .pill text, .stack-lane, .stack-tag, .stack-sub, .passport-tag, .passport-contract, .passport-rules dt {
    font-family: var(--font-mono);
  }
  .board-header { font-size: 11px; letter-spacing: 0.22em; text-anchor: middle; fill: var(--almanac-ink-muted); }
  .boundary { fill: none; stroke: var(--almanac-rule-soft); stroke-dasharray: 5 4; }
  .boundary-label { font-size: 10px; letter-spacing: 0.16em; fill: var(--almanac-ink-muted); }
  .edge {
    fill: none;
    stroke: var(--almanac-ink-muted);
    stroke-width: 1.2;
    opacity: 0.75;
    transition: opacity var(--motion-quick-state);
  }
  .edge.dashed { stroke-dasharray: 5 4; }
  .pill rect { fill: var(--almanac-paper); stroke: var(--almanac-rule-soft); }
  .pill text { font-size: 9.5px; text-anchor: middle; fill: var(--almanac-ink-muted); }
  .node { cursor: pointer; transition: opacity var(--motion-quick-state); }
  .node-box {
    fill: var(--almanac-paper);
    stroke: var(--almanac-rule-soft);
    transition: stroke var(--motion-quick-state);
  }
  .node-accent { fill: var(--tone); }
  .node-label, .stack-label, .passport-label, .passport-summary, .passport-rules dd, .hint, .passport-empty {
    font-family: var(--almanac-font-serif);
  }
  .node-tag { font-size: 8.5px; letter-spacing: 0.14em; fill: var(--almanac-ink-muted); }
  .node-label { font-size: 13px; font-weight: 600; fill: var(--almanac-ink); }
  .node-sub { font-size: 9px; fill: var(--almanac-ink-muted); }
  .node:hover .node-box, .node:focus-visible .node-box { stroke: var(--almanac-accent); }
  .node:focus-visible { outline: none; }
  .node.active .node-box { stroke: var(--almanac-accent); stroke-width: 1.6; }
  .dim { opacity: 0.22; }
  .hint { margin: var(--space-1) 0 0; font-style: italic; font-size: 0.8125rem; color: var(--almanac-ink-muted); }
  /* The Motion toggle and the hover/focus hint describe the drawn board,
     which only exists at 760px and up; below that the stack shows instead,
     so the toolbar keeps only controls that work and the hint says what a
     tap does. `display: contents` keeps the toolbar's flex layout flat. */
  .motion-controls { display: contents; }
  .hint-mobile { display: none; }
  .stack { display: grid; gap: var(--space-2); min-inline-size: 0; }
  .stack-lane {
    margin: var(--space-2) 0 0;
    font-size: 0.6875rem;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-accent);
  }
  .stack-node {
    position: relative;
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: var(--space-2);
    align-items: baseline;
    text-align: start;
    padding: 0.55rem 0.7rem 0.55rem 0.85rem;
    background: var(--almanac-paper);
    border: 1px solid var(--almanac-rule-soft);
    border-left: 3px solid var(--tone);
    border-radius: 0;
    cursor: pointer;
    font: inherit;
  }
  .stack-node:not(:last-child)::after {
    content: "";
    position: absolute;
    top: calc(100% - 3px);
    left: 50%;
    inline-size: 7px;
    block-size: 7px;
    border-block-end: 1px solid var(--almanac-rule-soft);
    border-inline-end: 1px solid var(--almanac-rule-soft);
    transform: rotate(45deg);
  }
  .stack-node:not(:last-of-type) { margin-block-end: var(--space-4); }
  .stack-tag { font-size: 0.625rem; letter-spacing: 0.14em; color: var(--almanac-ink-muted); }
  .stack-label { font-size: 1rem; font-weight: 600; color: var(--almanac-ink); }
  .stack-sub { grid-column: 2; font-size: 0.6875rem; color: var(--almanac-ink-muted); }
  .stack-node[aria-pressed="true"] { border-color: var(--almanac-accent); }
  .passport {
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block-start: var(--space-3);
    display: grid;
    gap: var(--space-2);
    min-inline-size: 0;
  }
  .passport-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .passport-tag {
    font-size: 0.625rem;
    letter-spacing: 0.14em;
    padding: 0.1rem 0.4rem;
    border: 1px solid var(--almanac-rule-soft);
    color: var(--almanac-ink-muted);
  }
  .passport-label { margin: 0; font-size: 1.0625rem; font-weight: 600; color: var(--almanac-ink); }
  .passport-contract {
    font-size: 0.625rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    padding: 0.15rem 0.45rem;
    color: var(--almanac-accent);
    border: 1px solid var(--almanac-accent);
  }
  .passport-summary { margin: 0; max-inline-size: 46rem; font-size: 0.9375rem; line-height: 1.55; color: var(--almanac-ink-muted); }
  .passport-rules {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: var(--space-3);
    row-gap: var(--space-1);
    max-inline-size: 46rem;
  }
  .passport-rules dt { font-size: 0.625rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--almanac-accent); padding-block-start: 0.2rem; }
  .passport-rules dd { margin: 0; font-size: 0.875rem; line-height: 1.45; color: var(--almanac-ink); overflow-wrap: anywhere; }
  .passport-empty { margin: 0; font-style: italic; font-size: 0.875rem; color: var(--almanac-ink-muted); }

  @media (min-width: 760px) {
    .board { display: block; }
    .stack { display: none; }
  }
  @media (max-width: 759.98px) {
    .motion-controls { display: none; }
    .hint-desktop { display: none; }
    .hint-mobile { display: inline; }
  }
  /* Live flow animates only when the reader asked for motion AND chose the
     Live toggle; reduced motion keeps the board still at the CSS layer. */
  @media (prefers-reduced-motion: no-preference) {
    .board.live .edge:not(.dashed) { stroke-dasharray: 6 4; animation: pd-flow 1.2s linear infinite; }
    @keyframes pd-flow { to { stroke-dashoffset: -10; } }
  }
</style>
