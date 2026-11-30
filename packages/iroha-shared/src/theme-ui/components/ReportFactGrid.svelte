<script lang="ts">
  import EmptyNote from "../../components/EmptyNote.svelte";
  import { disambiguateLabels } from "../../domain/report";

  export type ReportFact = {
    label: string;
    value: string;
    detail?: string;
  };

  let { facts }: { facts: ReportFact[] } = $props();

  function isEmptyFact(fact: ReportFact): boolean {
    const normalized = fact.value.trim().toLowerCase();
    return (
      normalized === "" ||
      normalized === "0" ||
      normalized === "—" ||
      normalized.startsWith("unavailable") ||
      normalized === "no records"
    );
  }

  // Report data controls the labels, so repeated labels (e.g. one metric
  // under two unit spellings) must not crash the each-block.
  const keyedFacts = $derived(
    disambiguateLabels(facts.filter((fact) => !isEmptyFact(fact))),
  );
  const emptyFacts = $derived(facts.filter((fact) => isEmptyFact(fact)));
</script>

{#if keyedFacts.length}
  <dl class="report-facts">
    {#each keyedFacts as fact (fact.key)}
      <div>
        <dt>{fact.label}</dt>
        <dd>{fact.value}</dd>
        {#if fact.detail}<small>{fact.detail}</small>{/if}
      </div>
    {/each}
  </dl>
{/if}
{#if emptyFacts.length}
  <EmptyNote
    text={`Unavailable or empty: ${emptyFacts.map((fact) => fact.label).join(", ")}`}
  />
{/if}

<style>
  .report-facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.65rem;
    margin: 0;
  }

  .report-facts div {
    display: grid;
    align-content: start;
    gap: 0.2rem;
    min-width: 0;
  }

  dt,
  small {
    color: var(--text-muted);
    font-size: 0.7rem;
  }

  dd {
    margin: 0;
    color: var(--text);
    font-size: clamp(1.05rem, 3vw, 1.5rem);
    font-weight: 750;
    line-height: 1.05;
  }

  small {
    line-height: 1.3;
  }

  @media (max-width: 640px) {
    .report-facts {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
