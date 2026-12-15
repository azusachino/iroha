<script lang="ts">
  // Almanac's media charts composition: a ruled stat row of large serif
  // figures over the same four charts Grapher's panel shows, set in the
  // broadsheet's tokens with ruled section labels in small caps. It is built
  // from the shared derivations (public-media-charts.ts) and the shared
  // BarChart; only the composition is Almanac's own, so a chart change lands
  // here and Grapher's stays untouched.
  import BarChart from "../components/BarChart.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import type { PublicMediaEntry } from "../../domain/public-media";
  import {
    mediaFamilyStats,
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
  const uniformColors = (count: number) =>
    Array.from({ length: count }, () => "var(--accent)");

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
    familyScores?.all !== undefined ||
      scoreUnrated?.[family]?.all !== undefined,
  );
  const emptyNote = $derived(
    `No ${familyLabel.toLowerCase()} records for ${selectedYear} to chart.`,
  );

  // The stat row reads the same wire data the charts do: the selected year's
  // entries and the meta index, so its counts and the charts' tables can
  // never disagree.
  const stats = $derived(mediaFamilyStats(entries, years, family));
  const statTiles = $derived([
    { key: "titles", label: "Titles", count: stats.titles },
    { key: "completed", label: "Finished", count: stats.completed },
    { key: "in-progress", label: "In progress", count: stats.inProgress },
    { key: "filed", label: "All years", count: stats.filed },
  ]);
</script>

<section class="stat-row" aria-label={`${familyLabel} in numbers`}>
  {#each statTiles as tile (tile.key)}
    <p class="stat">
      <span class="stat-key">{tile.label}</span>
      <span class="stat-value">{tile.count}</span>
    </p>
  {/each}
</section>

<div class="media-charts">
  <section class="media-chart" aria-label={`${familyLabel} completions by month`}>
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

  <section class="media-chart" aria-label={`${familyLabel} score distribution`}>
    <div class="media-chart-heading">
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

  <section class="media-chart" aria-label={`${familyLabel} formats`}>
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

  <section class="media-chart" aria-label={`${familyLabel} titles by year`}>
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
  /* The stat row: four ruled columns, a small-caps key over a large serif
     figure (prototype's .tiles). The hairline dividers are the columns'
     own borders, so the row wraps to two by two at the phone width without
     a stray edge. */
  .stat-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .stat {
    margin: 0;
    min-inline-size: 0;
    padding: var(--space-2) var(--space-4);
    border-inline-start: 1px solid var(--almanac-rule-soft);
  }
  .stat:first-child {
    border-inline-start: 0;
    padding-inline-start: 0;
  }
  .stat-key {
    display: block;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .stat-value {
    display: block;
    margin-block-start: var(--space-1);
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-display);
    font-weight: 700;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    color: var(--almanac-ink);
  }
  .media-charts {
    display: grid;
    gap: var(--space-4);
    min-inline-size: 0;
  }
  /* Each chart sits under its own hairline rule with a small-caps label,
     the prototype's ruled section heading (prototype's .k over .wide). */
  .media-chart {
    min-inline-size: 0;
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block-start: var(--space-3);
  }
  .media-chart h3 {
    margin: 0 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .media-chart-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .score-select {
    display: grid;
    gap: var(--space-1);
    max-inline-size: 14rem;
    margin-inline-start: auto;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .score-select select {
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
  .score-select select:focus-visible {
    outline: 2px solid var(--color-focus, var(--accent));
    outline-offset: 2px;
  }
  .chart-note {
    margin: var(--space-1) 0 0;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }
  @media (max-width: 640px) {
    .stat-row {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      row-gap: var(--space-2);
    }
    .stat {
      padding: var(--space-2) var(--space-3);
    }
    /* The third tile opens the second row, so it drops the divider its
       first-row sibling drew. */
    .stat:nth-child(3) {
      border-inline-start: 0;
      padding-inline-start: 0;
    }
    .stat-value {
      font-size: var(--almanac-type-headline);
    }
  }
</style>
