<script lang="ts">
  // Almanac's media charts composition: a ruled stat row of large serif
  // figures over the same four measures Grapher's panel shows, set in the
  // broadsheet's tokens with ruled section labels in small caps. Owner
  // brief, 2026-12-15: the showcase draws no bar charts — the time series
  // are reveal-on-scroll area charts and the breakdowns are a proportional
  // ring (formats, parts of a whole within six labels) and an ordinal dot
  // row (scores, whose 1–10 scale a ring would read as segments of a
  // whole). Both are the shared RevealAreaChart/RevealBreakdownChart over
  // the shared derivations (public-media-charts.ts); only the composition
  // is Almanac's own, so a chart change lands here and Grapher's stays
  // untouched.
  import RevealAreaChart from "../components/RevealAreaChart.svelte";
  import RevealBreakdownChart from "../components/RevealBreakdownChart.svelte";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import StatRow from "./StatRow.svelte";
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

  // Months, score buckets and years are ordinal: the charts hold one uniform
  // accent, never a per-category palette that would read order as category.
  // Formats are nominal and take the shared nominal palette.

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
  // never disagree. The row itself is the shared `StatRow`/`StatFigure`
  // piece, the same one the run tab's figures render through.
  const stats = $derived(mediaFamilyStats(entries, years, family));
  const statFigures = $derived([
    { key: "titles", label: "Titles", value: String(stats.titles) },
    { key: "completed", label: "Finished", value: String(stats.completed) },
    {
      key: "in-progress",
      label: "In progress",
      value: String(stats.inProgress),
    },
    { key: "filed", label: "All years", value: String(stats.filed) },
  ]);
</script>

<StatRow ariaLabel={`${familyLabel} in numbers`} figures={statFigures} />

<div class="media-charts">
  <section class="media-chart" aria-label={`${familyLabel} completions by month`}>
    <h3>Completions by month</h3>
    {#if entries.length === 0}
      <EmptyNote text={emptyNote} />
    {:else}
      <RevealAreaChart
        categories={monthly.points.map(({ label }) => label)}
        series={{
          name: `${familyLabel} completions`,
          values: monthly.points.map(({ count }) => count),
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Month"
        height={200}
        labelFontToken="--almanac-font-serif"
      />
      {#if monthly.yearOnly > 0}
        <p class="chart-note">
          {monthly.yearOnly}
          {monthly.yearOnly === 1 ? "completion" : "completions"} in
          {selectedYear}
          {monthly.yearOnly === 1 ? "is" : "are"} dated by year only, so the
          chart cannot place {monthly.yearOnly === 1 ? "it" : "them"}.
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
      <RevealBreakdownChart
        categories={scoreBars.map(({ label }) => label)}
        series={{
          // Captions read "<name> by <category>", so the series is named for
          // the value column only; "titles by score", never "scores by score".
          name: `${familyLabel} titles`,
          values: scoreBars.map(({ count }) => count),
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Score"
        form="dot"
        height={200}
        labelFontToken="--almanac-font-serif"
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
      <RevealBreakdownChart
        categories={formats.map(({ label }) => label)}
        series={{
          // Same caption rule: "titles by format", never "titles by format
          // by format".
          name: `${familyLabel} titles`,
          values: formats.map(({ count }) => count),
        }}
        categoryLabel="Format"
        categorical
        labelFontToken="--almanac-font-serif"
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
      <RevealAreaChart
        categories={yearly.map(({ year }) => year)}
        series={{
          name: `${familyLabel} titles filed`,
          values: yearly.map(({ count }) => count),
          axis: { unit: "titles", minimumInterval: 1 },
        }}
        categoryLabel="Year"
        height={200}
        labelFontToken="--almanac-font-serif"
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
</style>
