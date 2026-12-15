<script lang="ts">
  // Almanac's reading trend: the books-finished-by-year chart under a
  // small-caps ruled label, with the year select and — when the archive
  // spans a decade or more — the decade window select. The chart is the
  // shared BarChart in a horizontally scrolled window; choosing a year asks
  // the archive for that year, exactly as Grapher's trend does, and the
  // reader's window survives the quiet refetch because the panel is not
  // replaced.
  import BarChart from "../components/BarChart.svelte";

  let {
    yearly,
    trend,
    trendRange,
    selectedYear,
    decades,
    onChooseYear,
    onChooseTrendRange,
  }: {
    yearly: [string, number][];
    trend: { year: string; count: number }[];
    trendRange: string;
    selectedYear: string;
    decades: number[];
    onChooseYear: (year: string) => void;
    onChooseTrendRange: (range: string) => void;
  } = $props();

  let trendScroller: HTMLDivElement | undefined = $state();

  $effect(() => {
    const scroller = trendScroller;
    const index = trend.findIndex(({ year }) => year === selectedYear);
    const length = trend.length;
    if (!scroller || index < 0) return;
    const frame = requestAnimationFrame(() => {
      const chart = scroller.querySelector<HTMLElement>(".bar-chart");
      if (!chart) return;
      const point =
        48 + ((chart.clientWidth - 64) * index) / Math.max(1, length - 1);
      if (
        point < scroller.scrollLeft + 40 ||
        point > scroller.scrollLeft + scroller.clientWidth - 40
      ) {
        scroller.scrollLeft = Math.max(0, point - scroller.clientWidth / 2);
      }
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<section class="books-trend" aria-label="Books finished by year">
  <div class="trend-heading">
    <h3>Books finished by year</h3>
    <label class="trend-select"
      >Year
      <select
        aria-label="Reading year"
        value={selectedYear}
        onchange={(event) => onChooseYear(event.currentTarget.value)}
      >
        {#each yearly as [year, count] (year)}
          <option value={year}
            >{year} · {count} {count === 1 ? "book" : "books"}</option
          >
        {/each}
      </select>
    </label>
  </div>
  {#if yearly.length}
    {#if Number(yearly[0][0]) - Number(yearly[yearly.length - 1][0]) >= 10}
      <div class="range-heading">
        <p>
          Recorded completions by year. Years with no recorded completions
          are shown as zero.
        </p>
        <label class="trend-select"
          >Trend range
          <select
            aria-label="Trend range"
            value={trendRange}
            onchange={(event) => onChooseTrendRange(event.currentTarget.value)}
          >
            <option value="recent">Recent 10 years</option>
            {#each decades as decade (decade)}
              <option value={String(decade)}
                >{String(decade).padStart(4, "0")}–{String(
                  decade + 9,
                ).padStart(4, "0")}</option
              >
            {/each}
          </select>
        </label>
      </div>
    {/if}
    <div
      class="trend-scroll"
      bind:this={trendScroller}
      role="region"
      aria-label="Yearly trend chart, scroll horizontally to see all years"
      tabindex="0"
    >
      <div style={`--trend-width: ${Math.max(420, trend.length * 55)}px`}>
        <BarChart
          categories={trend.map(({ year }) => year)}
          primary={{
            name: "Books finished",
            values: trend.map(({ count }) => count),
            color: "var(--accent)",
            axis: { unit: "books", minimumInterval: 1 },
          }}
          primaryType="line"
          showDataTable={false}
          activeIndex={trend.findIndex(({ year }) => year === selectedYear)}
          categoryLabel="Year"
          height={230}
        />
      </div>
    </div>
    <details class="trend-data">
      <summary>View chart data</summary>
      <table>
        <caption>Books finished by year</caption>
        <thead
          ><tr
            ><th scope="col">Year</th><th scope="col">Books finished</th></tr
          ></thead
        >
        <tbody>
          {#each trend as { year, count } (year)}
            <tr><th scope="row">{year}</th><td>{count}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  {/if}
</section>

<style>
  .books-trend {
    min-inline-size: 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block-start: var(--space-3);
  }
  .trend-heading,
  .range-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .trend-heading h3 {
    margin: 0 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .range-heading p {
    margin: 0 0 var(--space-2);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    line-height: 1.4;
  }
  .trend-select {
    display: grid;
    gap: var(--space-1);
    max-inline-size: 16rem;
    flex-shrink: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .trend-select select {
    max-inline-size: 100%;
    min-block-size: 44px;
    padding: var(--space-1) 1.75rem var(--space-1) 0.55rem;
    font-family: var(--font-sans);
    font-size: 0.82rem;
    letter-spacing: normal;
    text-transform: none;
    color: var(--almanac-ink);
    background: var(--almanac-paper);
    border: 1px solid var(--almanac-rule-soft);
    border-radius: 0px;
  }
  .trend-select select:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 2px;
  }
  .trend-scroll {
    max-inline-size: 100%;
    overflow-x: auto;
    padding: var(--space-1) 0;
  }
  .trend-scroll :global(.bar-chart) {
    min-width: var(--trend-width);
  }
  .trend-scroll:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 2px;
  }
  .trend-data {
    margin-block-start: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }
  .trend-data summary {
    inline-size: fit-content;
    cursor: pointer;
  }
  .trend-data summary:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 2px;
  }
  .trend-data table {
    inline-size: 100%;
    margin-block-start: var(--space-1);
    border-collapse: collapse;
    color: var(--almanac-ink);
    font-variant-numeric: tabular-nums;
  }
  .trend-data th,
  .trend-data td {
    padding: 0.35rem 0.5rem;
    border-block-end: 1px solid var(--almanac-rule-soft);
    text-align: right;
  }
  .trend-data th:first-child {
    text-align: left;
  }
  .trend-data thead th {
    color: var(--almanac-ink-muted);
    font-weight: 650;
  }
  @media (max-width: 640px) {
    .trend-heading,
    .range-heading {
      align-items: stretch;
      flex-direction: column;
    }
    .trend-select {
      max-inline-size: none;
    }
  }
</style>
