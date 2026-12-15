<script lang="ts">
  // Almanac's Overview: the prototype's broadsheet applied to the cockpit
  // dashboard — a masthead nameplate, the period band as ruled serif
  // figures (`DashboardBand.svelte`), the activity calendar
  // (`DashboardCalendar.svelte`, the shared heatmap dressed onto the
  // paper), then the monthly distance chart, the sport rows, the recent
  // movement table and the route footprint as ruled sections on the
  // paper. It implements the same DashboardThemeProps contract as
  // Grapher's composition and reuses every shared piece — one
  // `dashboardView` call (Grapher's exact numbers), the shared chart,
  // the shared metric table and the almanac primitives — never
  // re-deriving data or copying Grapher's markup.
  import type { DashboardThemeProps } from "../../view-contracts/dashboard-view";
  import BarChart from "../components/BarChart.svelte";
  import MetricTable from "../../components/MetricTable.svelte";
  import Masthead from "./Masthead.svelte";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";
  import DashboardBand from "./DashboardBand.svelte";
  import DashboardCalendar from "./DashboardCalendar.svelte";
  import DashboardSportList from "./DashboardSportList.svelte";
  import DashboardRecentMovement from "./DashboardRecentMovement.svelte";
  import {
    formatDistance,
    formatHumanDuration,
    formatMetricValue,
  } from "../../format/format";
  import { formatMonth } from "../../format/month";
  import {
    DASHBOARD_PERIODS as periods,
    dashboardView,
    type DashboardPeriod,
  } from "../grapher/dashboard-view";

  let {
    summary,
    activeDays,
    heatmapEndDay,
    activities,
    routes,
    streak,
    loading,
    error,
    onRetry,
    onOpenActivity,
    onOpenSport,
    sleepSummary,
    sleepLoading,
    sleepError,
    mediaAggregates,
    mediaLoading,
    mediaError,
    theme,
    children,
  }: DashboardThemeProps = $props();

  let period = $state<DashboardPeriod>(12);

  // One canonical view model, shared with Grapher's page.
  const view = $derived(
    dashboardView({
      period,
      summary,
      activeDays,
      heatmapEndDay,
      streak,
      sleepSummary,
      sleepLoading,
      sleepError,
      mediaAggregates,
      mediaLoading,
      mediaError,
      routes,
    }),
  );

  // The period band's figures: the primary period distance with its
  // activity-and-duration line, then one figure per secondary reading
  // (movement, sleep, library) — the same values and wording Grapher's
  // focal band shows.
  const figures = $derived.by(() => [
    {
      key: "primary",
      label: "Period distance",
      value: view.primaryDistanceValue,
      context:
        view.periodActivityCount > 0
          ? `${formatMetricValue(view.periodActivityCount, "count")} ${view.periodActivityCount === 1 ? "activity" : "activities"} · ${formatHumanDuration(view.periodDurationS)}`
          : "No recorded movement in this window",
    },
    ...view.secondaryItems.map((item, index) => ({
      key: `secondary-${index}`,
      label: item.label,
      value: item.value,
      context: item.detail,
    })),
  ]);

  // The band's explore links keep Grapher's names and destinations.
  const exploreItems = $derived(
    view.secondaryItems
      .filter((item) => item.href != null && item.linkLabel != null)
      .map((item) => ({
        href: item.href as string,
        linkLabel: item.linkLabel as string,
      })),
  );
</script>

<section
  class="almanac-dashboard"
  data-composition="almanac-dashboard"
  data-theme={theme}
  aria-label="Overview"
>
  <Masthead
    kicker="The Iroha Daily"
    title="Overview"
    dateline="Canonical movement, sleep, and library"
  />

  {#if loading && !summary}
    <p class="status" role="status">Loading your long view…</p>
  {:else if error}
    <section class="status error" role="alert">
      <p>{error}</p>
      <button type="button" onclick={onRetry}>Retry overview</button>
    </section>
  {:else if !summary}
    <p class="status">No canonical overview is available yet.</p>
  {:else}
    {#if loading}
      <p class="updating" role="status">Updating overview…</p>
    {/if}

    <div class="head-link-row">
      <a class="head-link" href="/motion"
        >Open movement archive <span aria-hidden="true">→</span></a
      >
    </div>

    <Rule variant="double" />

    <DashboardBand
      label={view.periodLabel}
      {figures}
      {exploreItems}
      emptyNotes={view.emptyNotes}
      {periods}
      {period}
      onPeriod={(months) => (period = months)}
    />

    <DashboardCalendar days={activeDays} endDay={heatmapEndDay} />

    <div class="panels">
      <RuledSection label="Monthly distance">
        <div class="section-head">
          {#if view.comparison && view.activeMonths.length >= 2}
            <span class="section-meta comparison">
              {view.comparison.difference > 0
                ? "▲"
                : view.comparison.difference < 0
                  ? "▼"
                  : "→"}
              {formatDistance(Math.abs(view.comparison.difference))}
              vs {formatMonth(view.comparison.previous.key)}
            </span>
          {/if}
        </div>
        {#if view.activeMonths.length >= 2}
          <div class="trend-chart">
            <BarChart
              categories={view.monthly.map((bucket) =>
                formatMonth(bucket.key),
              )}
              primary={{
                name: "Distance",
                values: view.monthly.map((bucket) => bucket.distance_m / 1000),
                color: "var(--accent)",
                axis: { unit: "km" },
                formatter: (value) => formatDistance(value * 1000),
              }}
              primaryType="line"
              height={270}
            />
          </div>
        {:else if view.activeMonths.length === 1}
          <p class="note">
            Single active month: {formatMonth(
              view.activeMonths[0].key,
            )} with {formatDistance(view.activeMonths[0].distance_m)}.
          </p>
        {:else}
          <p class="note">No recorded distance in this window.</p>
        {/if}
      </RuledSection>

      <RuledSection label="By activity">
        <div class="section-head">
          <a class="head-link" href="/motion"
            >All records <span aria-hidden="true">→</span></a
          >
        </div>
        <DashboardSportList sports={view.sports} {onOpenSport} />
      </RuledSection>
    </div>

    <RuledSection label="Recent movement">
      <div class="section-head">
        <a class="head-link" href="/motion"
          >Browse archive <span aria-hidden="true">→</span></a
        >
      </div>
      <DashboardRecentMovement {activities} {onOpenActivity} />
    </RuledSection>

    {#if routes && routes.features.length > 0}
      <RuledSection label="Route footprint">
        <div class="section-head">
          <span class="section-meta">{routes.features.length} traces</span>
        </div>
        <div class="route-map">
          {@render children?.()}
        </div>
      </RuledSection>
    {/if}
  {/if}

  <footer>Source: canonical activity summary.</footer>
</section>

<style>
  .almanac-dashboard {
    display: grid;
    gap: var(--gap-section);
    min-width: 0;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
  }

  .almanac-dashboard > * {
    min-width: 0;
  }

  p {
    margin: 0;
  }

  /* The archive link and the panel links: small caps over the paper. */
  .head-link-row {
    display: flex;
    justify-content: flex-end;
  }

  .head-link {
    display: inline-flex;
    align-items: center;
    min-height: var(--control-target-min);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    text-decoration: none;
    color: var(--almanac-accent);
  }

  .head-link:hover {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  .head-link:focus-visible,
  .status button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  /* The ruled sections' meta lines sit right-aligned over their content. */
  .section-head {
    display: flex;
    justify-content: flex-end;
    min-height: var(--control-target-min);
    align-items: center;
  }

  .section-meta {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--almanac-ink-muted);
  }

  .comparison {
    color: var(--almanac-accent);
  }

  .note {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  /* Monthly distance and By activity share a two-column ruled row that
     folds below the cockpit's canonical width, like Today's columns. */
  .panels {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    margin-block-start: var(--space-4);
    min-width: 0;
  }

  .panels > :global(.ruled-section) {
    min-inline-size: 0;
  }

  .trend-chart {
    min-width: 0;
  }

  /* The route map keeps Grapher's height conventions on the paper. */
  .route-map {
    min-width: 0;
  }

  .route-map :global(.map) {
    height: 20rem;
  }

  /* The read states keep Grapher's wording on a hairline-ruled block. */
  .status {
    display: grid;
    justify-items: start;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--almanac-rule-soft);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-label);
  }

  .status button {
    min-height: var(--control-target-min);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--almanac-rule-soft);
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    cursor: pointer;
  }

  .status button:hover {
    border-color: var(--almanac-accent);
    color: var(--almanac-accent);
  }

  .status.error {
    color: var(--danger);
  }

  .updating {
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  footer {
    border-block-start: 1px solid var(--almanac-rule-soft);
    padding-block-start: var(--space-3);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  @media (min-width: 1024px) {
    .panels {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .panels > :global(.ruled-section) {
      padding: 0 var(--space-4);
      border-inline-start: 1px solid var(--almanac-rule-soft);
    }
    .panels > :global(.ruled-section:first-child) {
      padding-inline-start: 0;
      border-inline-start: 0;
    }
    .panels > :global(.ruled-section:last-child) {
      padding-inline-end: 0;
    }
  }

  @media (max-width: 640px) {
    .route-map :global(.map) {
      height: 16rem;
    }
  }
</style>
