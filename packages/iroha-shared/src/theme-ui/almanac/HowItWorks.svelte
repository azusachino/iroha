<script lang="ts">
  // The Almanac showcase's "How it works" tab (issue #292): the pipeline the
  // archive is made of, carried by the two Archify-style visual diagrams —
  // the end-to-end pipeline and the source-priority dataflow render through
  // the shared PipelineDiagram, and the privacy ledger states what the gate
  // keeps, trims and strips. The owner's trim pass (2026-12-16) removed the
  // five-stage prose wall and its staged reveal: the diagrams and their
  // passports tell the story, so the tab opens on the boards, not a wall of
  // words. The stage data stays in how-it-works.ts for its unit tests.
  import PipelineDiagram from "./PipelineDiagram.svelte";
  import RuledSection from "./RuledSection.svelte";
  import {
    HOW_IT_WORKS_TAB,
    pipelineSpec,
    prioritySpec,
    privacyDispositions,
  } from "./how-it-works";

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
</script>

<div
  class="how"
  role="tabpanel"
  id={panelId}
  aria-labelledby={`archive-tab-${HOW_IT_WORKS_TAB.id}`}
  tabindex="0"
>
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

  @media (min-width: 640px) {
    .ledger {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
