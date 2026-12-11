<script lang="ts">
  import { ArrowRight, BookOpen } from "@lucide/svelte";
  import { useTheme } from "@iroha/shared/theme-ui/context.svelte";

  import { principles } from "./manual-content";
  import ManualPageMap from "./ManualPageMap.svelte";

  const theme = useTheme();
</script>

<svelte:head><title>iroha · Manual</title></svelte:head>

<section class="manual-page" data-theme={theme.definition().identity.id}>
  <header class="manual-hero">
    <div>
      <p class="eyebrow"><BookOpen size={14} /> Iroha manual</p>
      <h1>How to read your world.</h1>
      <p class="hero-copy">
        Iroha is a personal data cockpit. It keeps the canonical record in one
        place, then gives each question a visual language, a period, and a path
        back to exact evidence.
      </p>
    </div>
    <div class="hero-mark" aria-hidden="true">
      <span>01</span><strong>read</strong><small>
        the shape, then the record
      </small>
    </div>
  </header>

  <section class="principle-grid" aria-label="Iroha principles">
    {#each principles as principle}
      <article class="principle-card">
        <span class="index">0{principles.indexOf(principle) + 1}</span>
        <h2>{principle[0]}</h2>
        <p>{principle[1]}</p>
      </article>
    {/each}
  </section>

  <section
    class="manual-section composition"
    aria-labelledby="composition-title"
  >
    <header class="section-heading">
      <div>
        <p class="eyebrow">The reading order</p>
        <h2 id="composition-title">One record, four views.</h2>
      </div>
      <p>
        The same canonical data may be collected from Apple Health, Garmin, a
        file import, or an API call. The source changes; the cockpit contract
        does not.
      </p>
    </header>
    <div class="reading-flow" aria-label="Iroha data representation flow">
      <article>
        <span>01</span><strong>Source</strong>
        <p>Imported evidence and its original provider.</p>
      </article>
      <span class="flow-arrow" aria-hidden="true"><ArrowRight /></span>
      <article>
        <span>02</span><strong>Record</strong>
        <p>Canonical date, units, category, and provenance.</p>
      </article>
      <span class="flow-arrow" aria-hidden="true"><ArrowRight /></span>
      <article>
        <span>03</span><strong>Chart</strong>
        <p>Aggregation and comparison answer the page question.</p>
      </article>
      <span class="flow-arrow" aria-hidden="true"><ArrowRight /></span>
      <article>
        <span>04</span><strong>Evidence</strong>
        <p>Click the line, date, or row for the exact detail.</p>
      </article>
    </div>
  </section>

  <ManualPageMap />

  <section class="manual-section" aria-labelledby="interaction-title">
    <header class="section-heading">
      <div>
        <p class="eyebrow">Interaction contract</p>
        <h2 id="interaction-title">The cockpit should feel predictable.</h2>
      </div>
    </header>
    <div class="contract-grid">
      <article>
        <strong>Click the visual row</strong>
        <p>
          Lines, dates, bars, and ledger rows open their detail. A separate
          “detail” button is unnecessary chrome.
        </p>
      </article>
      <article>
        <strong>Use ← →</strong>
        <p>
          Move to the previous or next canonical day or month without reopening
          the picker.
        </p>
      </article>
      <article>
        <strong>Read the URL</strong>
        <p>
          Period and filter state are canonical query parameters, so refresh and
          sharing preserve the view.
        </p>
      </article>
      <article>
        <strong>Trust the badge</strong>
        <p>
          Provider brands are mapped from source identifiers; the raw source
          remains available as provenance.
        </p>
      </article>
    </div>
  </section>

  <footer class="manual-footer">
    <span>
      Canonical dates use <code>yyyy-MM</code> for periods and
      <code>yyyy-MM-dd</code> for days.
    </span>
  </footer>
</section>

<style>
  .manual-page {
    display: grid;
    gap: 2rem;
    padding-bottom: 3rem;
  }

  .manual-hero,
  .section-heading,
  .manual-footer {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 2rem;
  }

  .manual-hero {
    padding: 1rem 0 0;
  }

  .manual-hero h1,
  .section-heading h2 {
    margin: 0;
    letter-spacing: -0.045em;
  }

  .manual-hero h1 {
    max-width: 38rem;
    font-size: clamp(2.5rem, 7vw, 5.8rem);
    line-height: 0.98;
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

  .hero-copy,
  .section-heading > p {
    max-width: 40rem;
    margin: 0.9rem 0 0;
    color: var(--text-muted);
    font-size: 1rem;
    line-height: 1.7;
  }

  .hero-mark {
    display: grid;
    min-width: 11rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: 1rem;
    background: linear-gradient(
      135deg,
      var(--surface),
      color-mix(in srgb, var(--accent) 10%, var(--surface))
    );
    color: var(--text-muted);
    text-align: right;
  }

  .hero-mark span {
    color: var(--accent);
    font-size: 0.7rem;
    letter-spacing: 0.1em;
  }

  .hero-mark strong {
    color: var(--text);
    font-size: 2rem;
    letter-spacing: -0.06em;
  }

  .hero-mark small {
    font-size: 0.7rem;
  }

  .principle-grid,
  .contract-grid {
    display: grid;
    gap: 0.8rem;
  }

  .principle-grid {
    grid-template-columns: repeat(4, 1fr);
  }

  .principle-card,
  .contract-grid article,
  .reading-flow article {
    border: 1px solid var(--border);
    border-radius: 0.85rem;
    background: color-mix(in srgb, var(--surface) 92%, var(--accent) 8%);
  }

  .principle-card {
    padding: 1rem;
  }
  .principle-card .index {
    color: var(--accent);
    font: 700 0.72rem/1 monospace;
  }
  .principle-card h2 {
    margin: 1.4rem 0 0.45rem;
    font-size: 1rem;
  }
  .principle-card p,
  .contract-grid p,
  .reading-flow p {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.84rem;
    line-height: 1.55;
  }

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

  .reading-flow {
    display: grid;
    grid-template-columns: 1fr auto 1fr auto 1fr auto 1fr;
    align-items: center;
    gap: 0.65rem;
  }

  .reading-flow article {
    min-height: 8rem;
    padding: 1rem;
  }
  .reading-flow article > span {
    color: var(--accent);
    font: 700 0.72rem/1 monospace;
  }
  .reading-flow strong {
    display: block;
    margin: 1.1rem 0 0.35rem;
    font-size: 1.05rem;
  }
  .flow-arrow {
    color: var(--accent);
  }

  .contract-grid {
    grid-template-columns: repeat(4, 1fr);
  }
  .contract-grid article {
    padding: 1rem;
  }
  .contract-grid strong {
    display: block;
    margin-bottom: 0.5rem;
    font-size: 0.95rem;
  }

  .manual-footer {
    align-items: center;
    padding: 1rem 0 0;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 0.78rem;
  }
  code {
    padding: 0.1rem 0.3rem;
    border-radius: 0.25rem;
    background: var(--surface-strong);
    color: var(--text);
    font-family: monospace;
  }

  @media (max-width: 1024px) {
    .principle-grid,
    .contract-grid {
      grid-template-columns: repeat(2, 1fr);
    }
    .reading-flow {
      grid-template-columns: repeat(2, 1fr);
    }
    .flow-arrow {
      display: none;
    }
  }

  @media (max-width: 640px) {
    .manual-hero,
    .section-heading,
    .manual-footer {
      display: grid;
    }
    .hero-mark {
      justify-self: start;
      text-align: left;
    }
    .principle-grid,
    .contract-grid,
    .reading-flow {
      grid-template-columns: 1fr;
    }
  }
</style>
