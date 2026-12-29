<script lang="ts">
  import type { MediaDetailThemeProps } from "../../domain/media";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import BarChart from "../components/BarChart.svelte";
  import {
    MEDIA_HISTORY_DAYS,
    mediaDetailCount,
    mediaDetailCredits,
    mediaDetailDates,
    mediaDetailFacts,
    mediaHistory,
    mediaHistorySources,
    mediaPercentSeries,
    mediaRelatedTitles,
  } from "../components/media-detail-view";
  import { cleanDescription, secondaryOriginalTitle } from "../../domain/media";

  let { detail, progress, hasKnownTotal, theme }: MediaDetailThemeProps = $props();
  const originalTitle = $derived(
    secondaryOriginalTitle(detail.item.title, detail.item.original_title),
  );
  const dates = $derived(mediaDetailDates(detail));
  const description = $derived(cleanDescription(detail.work.description));
  const credits = $derived(mediaDetailCredits(detail));
  const related = $derived(mediaRelatedTitles(detail));
  const percents = $derived(mediaPercentSeries(detail));
  const history = $derived(mediaHistory(detail));
  // A finished record says so in words; a full bar would only repeat it.
  const finished = $derived(
    (detail.progress?.status ?? detail.item.status) === "completed",
  );
</script>

<article
  class="grapher-media-detail"
  data-theme={theme}
  aria-labelledby="grapher-media-detail-title"
>
  <header class="detail-header">
    {#if detail.item.cover_image_url}<img
        class="cover"
        src={detail.item.cover_image_url}
        alt=""
        referrerpolicy="no-referrer"
      />{/if}
    <div class="head-copy">
      <p class="kicker">Library / item record</p>
      <h1 id="grapher-media-detail-title">{detail.item.title}</h1>
      {#if originalTitle}
        <p class="original-title" lang={detail.work.original_language || undefined}>
          {originalTitle}
        </p>
      {/if}
      <p class="muted">{mediaDetailFacts(detail)}</p>
      <section class="standing" aria-label="Progress through the record">
        <p class="count">{mediaDetailCount(detail)}</p>
        {#if dates}<p class="muted">{dates}</p>{/if}
        {#if detail.progress && !finished}
          {#if hasKnownTotal}
            <div class="progress-line">
              <div
                class="progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
                aria-label="Progress through the record"
              >
                <span style={`width:${Math.min(Math.max(progress, 0), 100)}%`}
                ></span>
              </div>
              <strong class="progress-pct">{Math.round(progress)}%</strong>
            </div>
          {:else}
            <p class="muted">Total not reported</p>
          {/if}
        {/if}
      </section>
    </div>
    {#if detail.item.rating != null}<strong class="rating"
        >{detail.item.rating.toFixed(1)}<small>/10</small></strong
      >{/if}
  </header>
  <div class="record-grid" class:with-aside={credits.length || related.length}>
    <div class="column">
      {#if description}
        <PanelFrame title="About">
          <p class="description">{description}</p>
        </PanelFrame>
      {/if}
      {#if percents.length > 1}
        <PanelFrame title="Progress history">
          <BarChart
            categories={percents.map((point) => point.date)}
            primary={{
              name: "Complete",
              values: percents.map((point) => point.percent),
              color: "var(--accent)",
              formatter: (value) => `${Math.round(value)}%`,
            }}
            primaryType="line"
            height={260}
          />
        </PanelFrame>
      {/if}
      <PanelFrame title="History">
        {#snippet meta()}
          <span>{mediaHistorySources(detail)}</span>
        {/snippet}
        {#if history.length}
          <ol class="history">
            {#each history.slice(0, MEDIA_HISTORY_DAYS) as day (day.date)}
              <li><time>{day.date}</time><span>{day.summary}</span></li>
            {/each}
          </ol>
          {#if history.length > MEDIA_HISTORY_DAYS}
            <p class="muted">
              Latest {MEDIA_HISTORY_DAYS} of {history.length} days
            </p>
          {/if}
        {:else}<EmptyNote text="No dated history recorded." />{/if}
      </PanelFrame>
    </div>
    {#if credits.length || related.length}
      <div class="column">
        {#if related.length}
          <PanelFrame title="Related titles">
            <ul>
              {#each related as title (title.id)}
                <li>
                  <a href={title.href}>{title.title}</a>
                  <small>{title.detail}</small>
                </li>
              {/each}
            </ul>
          </PanelFrame>
        {/if}
        {#if credits.length}
          <PanelFrame title="Credits">
            <ul>
              {#each credits as credit (credit)}<li>{credit}</li>{/each}
            </ul>
          </PanelFrame>
        {/if}
      </div>
    {/if}
  </div>
</article>

<style>
  .grapher-media-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    font-family: var(--font-sans);
  }
  h1,
  p {
    margin: 0;
  }
  h1 {
    max-width: 32ch;
    font-family: var(--font-sans);
    font-size: clamp(1.8rem, 3.2vw, 3.2rem);
    letter-spacing: -0.05em;
    line-height: 0.95;
    overflow-wrap: anywhere;
  }
  .kicker {
    margin-bottom: 0.45rem;
    color: var(--accent);
    font-size: 0.64rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .detail-header {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
    border-bottom: 1px solid var(--border);
    padding-bottom: 1.5rem;
  }
  .head-copy {
    flex: 1;
    min-width: 0;
  }
  .original-title {
    margin-top: var(--space-2);
    overflow-wrap: anywhere;
  }
  .muted,
  li small {
    color: var(--text-muted);
    font-size: var(--type-caption);
  }
  .muted {
    margin-top: var(--space-1);
  }
  .standing {
    margin-top: var(--space-3);
  }
  .count {
    font-size: var(--type-title-small);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .rating {
    display: flex;
    align-items: baseline;
    gap: 0.2em;
    color: var(--accent);
    font-family: var(--font-sans);
    font-size: 3.5rem;
    letter-spacing: -0.04em;
    line-height: 1;
    white-space: nowrap;
  }
  .rating small {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0;
  }
  .cover {
    flex: 0 0 auto;
    width: 9rem;
    max-height: 13rem;
    object-fit: cover;
    border: 1px solid var(--border);
  }
  .progress-line {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    max-width: 24rem;
    margin-top: var(--space-2);
  }
  .progress {
    flex: 1;
    height: 0.5rem;
    background: var(--surface-3);
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .progress-pct {
    color: var(--accent);
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .record-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
  }
  .record-grid.with-aside {
    grid-template-columns: minmax(0, 2fr) minmax(16rem, 1fr);
  }
  .column {
    display: grid;
    align-content: start;
    gap: 1rem;
    min-width: 0;
  }
  .description {
    max-width: 68ch;
    line-height: 1.6;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-top: 1px solid var(--border);
    padding: var(--space-2) 0;
    font-size: var(--type-label);
    overflow-wrap: anywhere;
  }
  .history li {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr);
    gap: 0.8rem;
  }
  time {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  li a {
    display: flex;
    align-items: center;
    min-height: var(--control-target-min);
    color: var(--text);
    font-weight: 700;
    text-decoration: none;
  }
  li a:hover {
    color: var(--accent);
  }
  li a:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  @media (max-width: 768px) {
    .record-grid.with-aside {
      grid-template-columns: minmax(0, 1fr);
    }
    .history li {
      grid-template-columns: 5.5rem minmax(0, 1fr);
    }
  }
  @media (max-width: 640px) {
    .detail-header {
      flex-wrap: wrap;
    }
    .cover {
      width: 6rem;
    }
    .head-copy {
      flex-basis: 12rem;
    }
  }
</style>
