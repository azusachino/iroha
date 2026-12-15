<script lang="ts">
  // The trend chart's props contract and its scroll-to-selected-year effect
  // are shared reading behaviour (components/public-reading.ts and
  // public-reading-state.svelte.ts); this look owns only its markup and CSS.
  import BarChart from "../components/BarChart.svelte";
  import type { PublicReadingTrendProps } from "../components/public-reading";
  import { createTrendScroller } from "../components/public-reading-state.svelte";

  let props: PublicReadingTrendProps = $props();

  const trendScroller = createTrendScroller(() => props);
</script>

<div class="year-heading">
  <div>
    <p class="eyebrow">EXPLORE THE YEARS</p>
    <h4>Reading through time</h4>
  </div>
  <label class="year-select"
    >Year
    <select
      aria-label="Reading year"
      value={props.selectedYear}
      onchange={(event) => props.onChooseYear(event.currentTarget.value)}
    >
      {#each props.yearly as [year, count] (year)}
        <option value={year}
          >{year} · {count} {count === 1 ? "book" : "books"}</option
        >
      {/each}
    </select>
  </label>
</div>

{#if props.yearly.length}
  <div class="trend-heading">
    <div>
      <h4>Books finished by year</h4>
      <p>
        Recorded completions by year. Years with no recorded completions are
        shown as zero. Choose a year above to see its books; scroll the chart to
        see more years.
      </p>
      <p>
        Highest yearly total: {Math.max(
          ...props.trend.map(({ count }) => count),
        )}.
      </p>
    </div>
    {#if Number(props.yearly[0][0]) -
      Number(props.yearly[props.yearly.length - 1][0]) >=
      10}
      <label class="year-select"
        >Trend range
        <select
          aria-label="Trend range"
          value={props.trendRange}
          onchange={(event) => props.onChooseTrendRange(event.currentTarget.value)}
        >
          <option value="recent">Recent 10 years</option>
          {#each props.decades as decade (decade)}
            <option value={String(decade)}
              >{String(decade).padStart(4, "0")}–{String(decade + 9).padStart(
                4,
                "0",
              )}</option
            >
          {/each}
        </select>
      </label>
    {/if}
  </div>
  <div
    class="trend-scroll"
    bind:this={trendScroller.element}
    role="region"
    aria-label="Yearly trend chart, scroll horizontally to see all years"
    tabindex="0"
  >
    <div style={`--trend-width: ${Math.max(420, props.trend.length * 55)}px`}>
      <BarChart
        categories={props.trend.map(({ year }) => year)}
        primary={{
          name: "Books finished",
          values: props.trend.map(({ count }) => count),
          color: "var(--accent)",
          axis: { unit: "books", minimumInterval: 1 },
        }}
        primaryType="line"
        showDataTable={false}
        activeIndex={props.trend.findIndex(
          ({ year }) => year === props.selectedYear,
        )}
        height={230}
      />
    </div>
  </div>
  <details class="trend-data">
    <summary>View chart data</summary>
    <table>
      <caption>Books finished by category</caption>
      <thead
        ><tr
          ><th scope="col">Year</th><th scope="col">Books finished</th></tr
        ></thead
      >
      <tbody>
        {#each props.trend as { year, count } (year)}
          <tr><th scope="row">{year}</th><td>{count}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>
{/if}

<style>
  .year-heading {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
    margin-top: 0.75rem;
  }
  .eyebrow {
    margin: 0 0 0.5rem;
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  h4,
  p {
    margin: 0;
  }
  h4 {
    font-size: 1.08rem;
    letter-spacing: -0.02em;
  }
  .year-select {
    display: grid;
    gap: 0.3rem;
    color: var(--text-muted);
    font-size: 0.75rem;
  }
  select {
    max-width: 100%;
    min-height: 44px;
    padding: 0.45rem 2rem 0.45rem 0.65rem;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    font: inherit;
    font-size: 0.85rem;
  }
  select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .trend-heading {
    display: flex;
    justify-content: space-between;
    align-items: end;
    gap: 1rem;
    margin-top: 1.5rem;
  }
  .trend-heading p {
    margin-top: 0.3rem;
    color: var(--text-muted);
    font-size: 0.8rem;
    line-height: 1.4;
  }
  .trend-scroll {
    max-width: 100%;
    overflow-x: auto;
    padding: 0.5rem 0;
  }
  .trend-scroll :global(.bar-chart) {
    min-width: var(--trend-width);
  }
  .trend-scroll:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .trend-data {
    margin-top: 0.5rem;
    color: var(--text-muted);
    font-size: var(--type-label);
  }
  .trend-data summary {
    width: fit-content;
    cursor: pointer;
  }
  .trend-data table {
    width: 100%;
    margin-top: 0.5rem;
    border-collapse: collapse;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .trend-data th,
  .trend-data td {
    padding: 0.35rem 0.5rem;
    border-bottom: 1px solid var(--border);
    text-align: right;
  }
  .trend-data th:first-child {
    text-align: left;
  }
  .trend-data thead th {
    color: var(--text-muted);
    font-weight: 650;
  }
  @media (max-width: 640px) {
    .trend-heading {
      align-items: stretch;
      flex-direction: column;
    }
    .year-heading {
      align-items: start;
      flex-direction: column;
    }
    .year-select {
      width: 100%;
    }
  }
</style>
