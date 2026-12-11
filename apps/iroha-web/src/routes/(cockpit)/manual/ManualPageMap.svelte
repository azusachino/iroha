<script lang="ts">
  import { ArrowRight } from "@lucide/svelte";

  import { pageGuides } from "./manual-content";
</script>

<section class="manual-section" aria-labelledby="pages-title">
  <header class="section-heading">
    <div>
      <p class="eyebrow">Page map</p>
      <h2 id="pages-title">Every page has one job.</h2>
    </div>
    <p>
      Use the chart to orient yourself, then open the record when you need to
      verify it.
    </p>
  </header>
  <div class="page-grid">
    {#each pageGuides as pageGuide}
      <a class="page-card" href={pageGuide.href}>
        <div class="page-card-head">
          <span>{pageGuide.name}</span><ArrowRight size={15} />
        </div>
        <h3>{pageGuide.question}</h3>
        <p class="page-chart">{pageGuide.chart}</p>
        <p>{pageGuide.detail}</p>
        <small><b>Default scope</b> {pageGuide.period}</small>
      </a>
    {/each}
  </div>
</section>

<style>
  .manual-section {
    display: grid;
    gap: 1rem;
  }
  .section-heading {
    align-items: end;
  }
  .section-heading h2 {
    font-size: clamp(1.6rem, 3vw, 2.4rem);
  }
  .section-heading > p {
    max-width: 32rem;
    margin: 0;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0 0 0.55rem;
    color: var(--accent);
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }
  .page-grid {
    display: grid;
    gap: 0.8rem;
    grid-template-columns: repeat(3, 1fr);
  }
  .page-card {
    border: 1px solid var(--border);
    border-radius: 0.85rem;
    background: color-mix(in srgb, var(--surface) 92%, var(--accent) 8%);
    display: grid;
    gap: 0.65rem;
    padding: 1rem;
    color: inherit;
    text-decoration: none;
    transition:
      transform 160ms ease,
      border-color 160ms ease;
  }
  .page-card p {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.84rem;
    line-height: 1.55;
  }
  .page-card:hover,
  .page-card:focus-visible {
    border-color: var(--accent);
    transform: translateY(-2px);
  }
  .page-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--accent);
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .page-card h3 {
    margin: 0.35rem 0 0;
    font-size: 1.1rem;
    letter-spacing: -0.02em;
  }
  .page-card .page-chart {
    color: var(--text);
  }
  .page-card small {
    margin-top: 0.55rem;
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .page-card small b {
    color: var(--accent);
    font-weight: 750;
  }

  @media (max-width: 1024px) {
    .page-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @media (max-width: 640px) {
    .section-heading {
      display: grid;
    }
    .page-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
