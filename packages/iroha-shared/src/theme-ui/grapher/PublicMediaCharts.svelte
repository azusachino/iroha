<script lang="ts">
  // The public showcase's four media charts, one composition per family tab.
  // It takes typed wire data and never imports an app's API or routes; the
  // panel above it owns fetching and passes one year's entries plus the meta
  // index through.
  import BarChart from "../components/BarChart.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import type { PublicMediaEntry } from "../../domain/public-media";
  import {
    mediaFormatSplit,
    mediaScoreBars,
    monthlyMediaCompletions,
    yearlyMediaTotals,
  } from "../components/public-media-charts";

  let {
    family,
    familyLabel,
    entries,
    years,
    scoreBuckets,
    scoreUnrated,
    selectedYear,
  }: {
    /** The meta family key: "anime", "games" or "manga". */
    family: string;
    /** The tab's display name, for headings and notes. */
    familyLabel: string;
    /** The selected year's records; empty means the year has none. */
    entries: PublicMediaEntry[];
    /** The meta year index, for the year-over-year totals. */
    years: { year: number }[];
    scoreBuckets?: Record<string, Record<string, number[]>>;
    scoreUnrated?: Record<string, Record<string, number>>;
    selectedYear: string;
  } = $props();

  // The score chart may compare the selected year with the whole archive when
  // the meta publishes both; otherwise it shows only the selected year.
  let scoreAll = $state(false);

  // Months, score buckets and years are ordinal: one uniform accent, never a
  // per-bar palette that would read order as category. Formats are nominal
  // and keep BarChart's own per-bar palette.
  const uniformColors = (count: number) => Array.from({ length: count }, () => "var(--accent)");

  const monthly = $derived(monthlyMediaCompletions(entries, selectedYear));
  const formats = $derived(mediaFormatSplit(entries));
  const yearly = $derived(yearlyMediaTotals(years, family));
  const familyScores = $derived(scoreBuckets?.[family]);
  const scoreKey = $derived(scoreAll ? "all" : selectedYear);
  const scoreBars = $derived(
    entries.length === 0 ? null : mediaScoreBars(familyScores?.[scoreKey]),
  );
  const scoreUnratedCount = $derived(
    entries.length === 0 ? null : scoreUnrated?.[family]?.[scoreKey],
  );
  // The "All years" option exists only when the meta publishes that bucket,
  // so the toggle can never select a view the data cannot fill.
  const hasAllScores = $derived(
    familyScores?.all !== undefined || scoreUnrated?.[family]?.all !== undefined,
  );
  const emptyNote = $derived(
    `No ${familyLabel.toLowerCase()} records for ${selectedYear} to chart.`,
  );
</script>

<div class="media-charts">
  <section class="chart" aria-label={`${familyLabel} completions by month`}>
    <h3>Completions by month</h3>
    {#if entries.length === 0}
      <EmptyNote text={emptyNote} />
    {:else}
      <BarChart
        categories={monthly.points.map(({ label }) => label)}
        primary={{
          name: `${familyLabel} completions`,
          values: monthly.points.map(({ count }) => count),
          color: "var(--accent)",
          colors: uniformColors(monthly.points.length),
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Month"
        height={200}
      />
      {#if monthly.yearOnly > 0}
        <p class="chart-note">
          {monthly.yearOnly}
          {monthly.yearOnly === 1 ? "completion" : "completions"} in
          {selectedYear}
          {monthly.yearOnly === 1 ? "is" : "are"} dated by year only, so the
          bars cannot place {monthly.yearOnly === 1 ? "it" : "them"}.
        </p>
      {/if}
    {/if}
  </section>

  <section class="chart" aria-label={`${familyLabel} score distribution`}>
    <div class="chart-heading">
      <h3>Scores</h3>
      {#if scoreBars && hasAllScores}
        <label class="score-select">
          <span>Scope</span>
          <select
            aria-label="Score chart scope"
            value={scoreAll ? "all" : selectedYear}
            onchange={(event) =>
              (scoreAll = event.currentTarget.value === "all")}
          >
            <option value={selectedYear}>In {selectedYear}</option>
            <option value="all">All years</option>
          </select>
        </label>
      {/if}
    </div>
    {#if entries.length === 0}
      <EmptyNote text={emptyNote} />
    {:else if !scoreBars}
      <EmptyNote text="Scores are not published for this archive yet." />
    {:else}
      <BarChart
        categories={scoreBars.map(({ label }) => label)}
        primary={{
          // BarChart captions read "<name> by <category>", so the series is
          // named for the value column only; "titles by score", never
          // "scores by score".
          name: `${familyLabel} titles`,
          values: scoreBars.map(({ count }) => count),
          color: "var(--accent)",
          colors: uniformColors(scoreBars.length),
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Score"
        height={200}
      />
      {#if scoreUnratedCount}
        <p class="chart-note">
          {scoreUnratedCount}
          {scoreUnratedCount === 1 ? "title has" : "titles have"} no score.
        </p>
      {/if}
    {/if}
  </section>

  <section class="chart" aria-label={`${familyLabel} formats`}>
    <h3>Formats</h3>
    {#if entries.length === 0}
      <EmptyNote text={emptyNote} />
    {:else}
      <BarChart
        categories={formats.map(({ label }) => label)}
        primary={{
          // Same caption rule: "titles by format", never "titles by format
          // by format".
          name: `${familyLabel} titles`,
          values: formats.map(({ count }) => count),
          color: "var(--accent)",
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Format"
        orientation="horizontal"
        height={Math.max(160, 40 + formats.length * 34)}
      />
    {/if}
  </section>

  <section class="chart" aria-label={`${familyLabel} titles by year`}>
    <h3>Titles by year</h3>
    {#if yearly.length === 0}
      <EmptyNote
        text={`No ${familyLabel.toLowerCase()} years are published yet.`}
      />
    {:else}
      <BarChart
        categories={yearly.map(({ year }) => year)}
        primary={{
          name: `${familyLabel} titles filed`,
          values: yearly.map(({ count }) => count),
          color: "var(--accent)",
          colors: uniformColors(yearly.length),
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Year"
        height={200}
      />
      <p class="chart-note">
        Titles filed under each year in the archive's index, whatever their
        status or date basis.
      </p>
    {/if}
  </section>
</div>

<style>
  .media-charts {
    display: grid;
    gap: 1.25rem;
    min-width: 0;
  }
  .chart {
    min-width: 0;
  }
  .chart h3 {
    margin: 0 0 0.4rem;
    font-size: 0.9rem;
    letter-spacing: -0.01em;
  }
  .chart-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 1rem;
  }
  .score-select {
    display: grid;
    gap: 0.25rem;
    color: var(--text-muted);
    font-size: 0.72rem;
  }
  .score-select select {
    max-width: 100%;
    min-height: 44px;
    padding: 0.35rem 1.75rem 0.35rem 0.55rem;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    font: inherit;
    font-size: 0.82rem;
  }
  .score-select select:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  .chart-note {
    margin: 0.35rem 0 0;
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
</style>
