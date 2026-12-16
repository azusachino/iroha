<script lang="ts">
  // The Almanac showcase's "How it works" tab (issue #292): the pipeline the
  // archive is made of. Slice 74 keeps the five ruled stages as the ordered
  // list (the screen reader's reading order; the drawn connectors stay
  // decorative) and adds the Archify-style visual diagrams beside them: the
  // end-to-end pipeline and the source-priority dataflow render through the
  // shared PipelineDiagram, and the privacy ledger states what the gate
  // keeps, trims and strips. The stages reveal in sequence the first time
  // the view opens or scrolls into view, through the same reveal helpers
  // the showcase's reveal charts use; a reduced-motion reader gets the
  // final state at once, and the CSS keeps it static by default (motion is
  // opt-in under prefers-reduced-motion: no-preference).
  import { onMount } from "svelte";
  import PipelineDiagram from "./PipelineDiagram.svelte";
  import RuledSection from "./RuledSection.svelte";
  import {
    HOW_IT_WORKS_TAB,
    howItWorksStages,
    pipelineSpec,
    prioritySpec,
    privacyDispositions,
  } from "./how-it-works";
  import {
    observeReveal,
    prefersReducedMotion,
    startsInView,
  } from "../components/reveal-charts";

  const stages = howItWorksStages();
  const pipeline = pipelineSpec();
  const priority = prioritySpec();
  const ledger = privacyDispositions();
  const ledgerSides = [
    {
      kind: "kept" as const,
      head: "Kept",
      entries: ledger.filter((entry) => entry.kind === "kept"),
    },
    {
      kind: "stripped" as const,
      head: "Trimmed / stripped",
      entries: ledger.filter((entry) => entry.kind === "stripped"),
    },
  ];
  const panelId = `archive-panel-${HOW_IT_WORKS_TAB.id}`;

  // The one-shot reveal: false holds every stage hidden until the list first
  // intersects the viewport; a reduced-motion reader never waits.
  let revealed = $state(false);
  let list: HTMLOListElement;

  onMount(() => {
    if (prefersReducedMotion() || startsInView(list)) {
      revealed = true;
      return;
    }
    return observeReveal(list, () => {
      revealed = true;
    });
  });
</script>

<div
  class="how"
  role="tabpanel"
  id={panelId}
  aria-labelledby={`archive-tab-${HOW_IT_WORKS_TAB.id}`}
  tabindex="0"
>
  <RuledSection label={HOW_IT_WORKS_TAB.label}>
    <p class="lede">The road a record travels from device to page.</p>
    <ol class="stages" bind:this={list} data-revealed={revealed}>
      {#each stages as stage, index (stage.id)}
        <li class="stage" style={`--step:${index}`}>
          <span class="stage-no" aria-hidden="true">
            {String(index + 1).padStart(2, "0")}
          </span>
          <h3 class="stage-label">{stage.label}</h3>
          <p class="stage-sentence">{stage.sentence}</p>
        </li>
      {/each}
    </ol>
  </RuledSection>

  <RuledSection label="The pipeline, node by node">
    <PipelineDiagram spec={pipeline} />
  </RuledSection>

  <RuledSection label="Source priority & the privacy gate">
    <PipelineDiagram spec={priority} />
    <dl class="ledger" aria-label="What the privacy gate keeps and strips">
      {#each ledgerSides as side (side.kind)}
        <div class="ledger-side" data-kind={side.kind}>
          <dt class="ledger-head">{side.head}</dt>
          {#each side.entries as entry (entry.label)}
            <dd class="ledger-entry">
              <span class="ledger-label">{entry.label}</span>
              <span class="ledger-note">{entry.note}</span>
            </dd>
          {/each}
        </div>
      {/each}
    </dl>
  </RuledSection>
</div>

<style>
  .how {
    display: grid;
    min-inline-size: 0;
    gap: var(--space-6);
  }
  .lede {
    margin: 0 0 var(--space-4);
    font-family: var(--almanac-font-serif);
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--almanac-ink-muted);
    font-style: italic;
    max-inline-size: 42rem;
  }
  .stages {
    /* Left-to-right over the archive measure, stacked at the phone width;
       the connectors are drawn between the columns/rows, never as content. */
    --stage-gap: 2.5rem;
    --stage-row-gap: 2.25rem;
    display: grid;
    grid-template-columns: 1fr;
    row-gap: var(--stage-row-gap);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .stage {
    position: relative;
    min-inline-size: 0;
  }
  .stage-no {
    display: block;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    color: var(--almanac-accent);
  }
  .stage-label {
    margin: var(--space-1) 0 var(--space-2);
    font-family: var(--almanac-font-serif);
    font-size: 1.125rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
  }
  .stage-sentence {
    margin: 0;
    font-family: var(--almanac-font-serif);
    font-size: 0.9375rem;
    line-height: 1.55;
    color: var(--almanac-ink-muted);
    overflow-wrap: anywhere;
  }
  .ledger {
    margin: var(--space-4) 0 0;
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-4);
    min-inline-size: 0;
  }
  .ledger-side {
    min-inline-size: 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block-start: var(--space-2);
    display: grid;
    gap: var(--space-2);
    align-content: start;
  }
  .ledger-head {
    font-family: var(--font-mono);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .ledger-side[data-kind="kept"] .ledger-label::before {
    background: var(--mark-teal);
  }
  .ledger-side[data-kind="stripped"] .ledger-label::before {
    background: var(--almanac-accent);
  }
  .ledger-entry {
    margin: 0;
    display: grid;
    gap: 0.1rem;
  }
  .ledger-label {
    font-family: var(--almanac-font-serif);
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--almanac-ink);
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    overflow-wrap: anywhere;
  }
  .ledger-label::before {
    content: "";
    inline-size: 8px;
    block-size: 8px;
    flex: none;
  }
  .ledger-note {
    font-family: var(--almanac-font-serif);
    font-size: 0.875rem;
    line-height: 1.5;
    color: var(--almanac-ink-muted);
    overflow-wrap: anywhere;
  }

  /* The connector arrows: a hairline shaft and a chevron head riding the
     rule tokens, one per stage but the last. Decorative, so pseudo-elements
     only — the ordered list stays the single copy of the content. */
  .stage:not(:last-child)::before,
  .stage:not(:last-child)::after {
    content: "";
    position: absolute;
    pointer-events: none;
  }

  @media (min-width: 720px) {
    .stages {
      grid-template-columns: repeat(5, minmax(0, 1fr));
      column-gap: var(--stage-gap);
      row-gap: 0;
    }
    .stage:not(:last-child)::before {
      top: 0.55rem;
      inset-inline-start: calc(100% + 4px);
      inline-size: calc(var(--stage-gap) - 12px);
      block-size: 1px;
      background: var(--almanac-rule-soft);
    }
    .stage:not(:last-child)::after {
      top: calc(0.55rem - 3.5px);
      inset-inline-start: calc(100% + var(--stage-gap) - 10px);
      inline-size: 6px;
      block-size: 6px;
      border-block-start: 1px solid var(--almanac-rule-soft);
      border-inline-end: 1px solid var(--almanac-rule-soft);
      transform: rotate(45deg);
    }
  }
  @media (max-width: 719.98px) {
    .stage:not(:last-child)::before {
      top: calc(100% + 4px);
      inset-inline-start: calc(50% - 0.5px);
      inline-size: 1px;
      block-size: calc(var(--stage-row-gap) - 12px);
      background: var(--almanac-rule-soft);
    }
    .stage:not(:last-child)::after {
      top: calc(100% + var(--stage-row-gap) - 10px);
      inset-inline-start: calc(50% - 3.5px);
      inline-size: 6px;
      block-size: 6px;
      border-block-end: 1px solid var(--almanac-rule-soft);
      border-inline-end: 1px solid var(--almanac-rule-soft);
      transform: rotate(45deg);
    }
  }

  @media (min-width: 640px) {
    .ledger {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  /* Motion is opt-in: static by default, and the staged reveal runs only
     when a reader has not asked for reduced motion. The final state is
     always the attribute-on state, so nothing is ever left hidden. */
  @media (prefers-reduced-motion: no-preference) {
    .stages:not([data-revealed="true"]) .stage {
      opacity: 0;
      translate: 0 0.75rem;
    }
    .stage {
      transition:
        opacity 480ms cubic-bezier(0.2, 0.6, 0.2, 1),
        translate 480ms cubic-bezier(0.2, 0.6, 0.2, 1);
      transition-delay: calc(var(--step) * 140ms);
    }
  }
</style>
