<script lang="ts">
  import { page } from "$app/state";
  import { browser } from "$app/env";
  import {
    getSleep,
    getSleepSegments,
    type SleepSegment,
    type SleepSession,
  } from "$lib/api";
  import SleepTimelineChart from "@iroha/shared/theme-ui/components/SleepTimelineChart.svelte";
  import RouteIntro from "$lib/components/RouteIntro.svelte";
  import LoadingBoundary from "$lib/components/LoadingBoundary.svelte";
  import { formatDate, formatDateOnly, formatDuration } from "$lib/format";
  import SourceBadge from "@iroha/shared/components/SourceBadge.svelte";
  import { createAsyncResource } from "$lib/asyncResource.svelte";
  import StageEvidence from "./StageEvidence.svelte";
  import {
    observedSecondsFor,
    stageRowsFor,
    stageTotalsFor,
  } from "./stage-rows";

  import RetryNotice from "@iroha/shared/theme-ui/components/RetryNotice.svelte";
  import { untrack } from "svelte";
  const id = $derived(page.params.id ?? "");
  const detailResource = createAsyncResource<{
    id: string;
    value: SleepSession;
  }>();
  const segmentsResource = createAsyncResource<{
    id: string;
    value: SleepSegment[];
  }>();
  const session = $derived(
    detailResource.data?.id === id ? detailResource.data.value : null,
  );
  const stagesReady = $derived(segmentsResource.data?.id === id);
  const segments = $derived(stagesReady ? segmentsResource.data!.value : []);
  let sessionPanel = $state<HTMLElement>();
  let stagesPanel = $state<HTMLElement>();
  async function loadSession(selected = id) {
    await detailResource.run(async () => ({
      id: selected,
      value: await getSleep(selected),
    }));
  }
  async function loadStages(selected = id) {
    await segmentsResource.run(async () => ({
      id: selected,
      value: await getSleepSegments(selected),
    }));
  }

  const stageRows = $derived(stageRowsFor(segments));
  const observedSeconds = $derived(observedSecondsFor(stageRows));
  const stageTotals = $derived(stageTotalsFor(stageRows, observedSeconds));

  $effect(() => {
    const selected = id;
    if (!selected) return;
    untrack(() => {
      void loadSession(selected);
      void loadStages(selected);
    });
  });
  function goBack(e: MouseEvent) {
    if (browser && window.history.length > 1) {
      e.preventDefault();
      window.history.back();
    }
  }
</script>

<svelte:head>
  <title
    >{session
      ? `iroha · Night · ${formatDateOnly(session.wake_date)}`
      : "iroha · Night detail"}</title
  >
</svelte:head>

<section
  class="sleep-detail-shell"
  aria-label="Sleep session read state"
  tabindex="-1"
  bind:this={sessionPanel}
>
  {#if detailResource.error}<RetryNotice
      message={`Could not load sleep session: ${detailResource.error}`}
      retryLabel="Retry sleep session"
      onRetry={() => loadSession()}
      focusTarget={sessionPanel}
    />{/if}
  <div class="detail-nav">
    <a href="/night" onclick={goBack} class="back-link">← Back to Night</a>
  </div>
  <RouteIntro
    eyebrow="Night / detail"
    title={session ? formatDateOnly(session.wake_date) : "Night detail"}
    description="A close look at this recorded sleep session, its stage architecture, and every observed interval."
  />

  {#if session || detailResource.loading}
    <LoadingBoundary resource={detailResource} label="Loading Night detail…">
      {#snippet children()}
        {#if session}
          <section class="detail-grid">
            <article class="tile hero-card">
              <p
                class="eyebrow session-kind"
                class:nap={!session.is_main_sleep}
              >
                {session.is_main_sleep ? "Main sleep" : "Nap"}
              </p>
              <h2>{formatDuration(session.asleep_s)} <span>asleep</span></h2>
              <p class="muted">
                {formatDuration(session.time_in_bed_s)} in bed · {Math.round(
                  session.efficiency * 100,
                )}% efficiency
              </p>
              <div class="metric-grid">
                <div>
                  <span>Started</span><strong>
                    {formatDate(session.started_at)}
                  </strong>
                </div>
                <div>
                  <span>Ended</span><strong>
                    {formatDate(session.ended_at)}
                  </strong>
                </div>
                <div>
                  <span>Deep + REM</span><strong>
                    {formatDuration(session.deep_s + session.rem_s)}
                  </strong>
                </div>
                <div>
                  <span>Source</span><strong>
                    <SourceBadge source={session.source} />
                  </strong>
                </div>
              </div>
            </article>

            <article
              class="tile architecture-card"
              aria-label="Sleep stages read state"
              tabindex="-1"
              bind:this={stagesPanel}
            >
              {#if segmentsResource.error}<RetryNotice
                  message={`Could not load sleep stages: ${segmentsResource.error}`}
                  retryLabel="Retry sleep stages"
                  onRetry={() => loadStages()}
                  focusTarget={stagesPanel}
                />{/if}
              {#if segmentsResource.loading}<p role="status">
                  Loading sleep stages…
                </p>{/if}
              <div class="section-heading">
                <div>
                  <p class="eyebrow">Stage timeline</p>
                  <h2>Sleep architecture</h2>
                </div>
                <span class="section-note">
                  {stagesReady ? segments.length : "—"} segments
                </span>
              </div>
              {#if segments.length > 0}
                <p class="chart-note">
                  One bar, stacked proportionally by how long each stage lasted
                  across the whole session — hover a segment for its exact
                  duration, or read the totals below.
                </p>
                <SleepTimelineChart
                  {segments}
                  sessionKind={session.is_main_sleep ? "main" : "nap"}
                />
              {:else if stagesReady && !segmentsResource.loading && !segmentsResource.error}
                <p class="muted">This session has no stage samples.</p>
              {/if}
            </article>
          </section>

          {#if stagesReady}<StageEvidence
              rows={stageRows}
              totals={stageTotals}
              {observedSeconds}
            />{/if}
        {/if}
      {/snippet}
    </LoadingBoundary>
  {:else if detailResource.error}
    <section class="status tile">
      <p class="error">Night could not be loaded: {detailResource.error}</p>
    </section>
  {/if}
</section>

<style>
  .detail-nav {
    margin-bottom: -0.5rem;
  }
  .back-link {
    display: inline-flex;
    align-items: center;
    color: var(--text-muted);
    font-size: 0.85rem;
    font-weight: 600;
    text-decoration: none;
    transition: color 0.15s ease;
  }
  .back-link:hover {
    color: var(--accent);
  }
  .sleep-detail-shell {
    display: grid;
    gap: 1.25rem;
  }
  .detail-grid {
    display: grid;
    grid-template-columns: minmax(16rem, 0.8fr) minmax(0, 1.2fr);
    gap: 1rem;
  }
  .hero-card,
  .architecture-card {
    padding: clamp(1.15rem, 3vw, 2rem);
  }
  h2 {
    margin: 0.25rem 0 0.5rem;
  }
  h2 span {
    color: var(--text-muted);
    font-size: 0.5em;
    font-weight: 500;
  }
  .metric-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin-top: 1.5rem;
  }
  .metric-grid div {
    display: grid;
    gap: 0.2rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--border);
  }
  .metric-grid span {
    color: var(--text-muted);
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  .metric-grid strong {
    font-size: 0.95rem;
  }
  .metric-grid :global(.source-badge) {
    font-size: 0.75rem;
  }
  .section-heading {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    align-items: start;
    margin-bottom: 1rem;
  }
  .section-heading h2 {
    font-size: 1.2rem;
  }
  .chart-note {
    margin: 0 0 0.9rem;
    color: var(--text-muted);
    font-size: 0.82rem;
    line-height: 1.5;
  }
  .session-kind {
    width: fit-content;
    padding: 0.25rem 0.5rem;
    border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--border));
    border-radius: 999px;
  }
  .session-kind.nap {
    color: #8b6fd1;
    border-color: color-mix(in srgb, #8b6fd1 48%, var(--border));
  }
  /* The Almanac language reads this page's generic pair in the shell's own
     voice: tiles, metric boxes and notes rim in the hairline rule and read
     the muted ink instead of the Grapher navy/slate the app defaults
     carry. The mapping lives on this page root, not the document root — a
     root-level remap recolours the public archive's fallback marks too. */
  :global([data-language="almanac"]) .sleep-detail-shell {
    --border: var(--almanac-rule-soft);
    --text-muted: var(--almanac-ink-muted);
  }
  /* Almanac reads the badge in the language's own accent pair: Grapher's
     hardcoded violet is a Grapher-only colour the paper never carries, and
     the slate accent-2 is what the shared sleep summaries paint naps with. */
  :global([data-language="almanac"]) .session-kind.nap {
    color: var(--accent-2);
    border-color: color-mix(in srgb, var(--accent-2) 48%, var(--border));
  }
  @media (max-width: 768px) {
    .detail-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 640px) {
    .metric-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
