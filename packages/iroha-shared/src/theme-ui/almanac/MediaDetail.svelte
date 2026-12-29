<script lang="ts">
  // Almanac's media record detail: the work as an almanac entry — the cover
  // beside the serif title, with where the record stands under it, then what
  // the work is, how it was read day by day, and the people and titles
  // around it as ruled sections. It implements the same
  // MediaDetailThemeProps view contract as Grapher's MediaDetail and takes
  // its wording from the shared media-detail-view helpers, so the two
  // languages state the same facts.
  import type { MediaDetailThemeProps } from "../../domain/media";
  import EmptyNote from "../../components/EmptyNote.svelte";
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
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";

  let { detail, progress, hasKnownTotal, theme }: MediaDetailThemeProps =
    $props();
  const headingId = $props.id();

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
  class="almanac-media-detail"
  data-composition="almanac-media-detail"
  data-theme={theme}
  aria-labelledby={headingId}
>
  <header class="detail-head">
    {#if detail.item.cover_image_url}<img
        class="cover"
        src={detail.item.cover_image_url}
        alt=""
        referrerpolicy="no-referrer"
      />{/if}
    <div class="head-copy">
      <p class="kicker">Library / item record</p>
      <h1 id={headingId}>{detail.item.title}</h1>
      {#if originalTitle}
        <p class="original-title" lang={detail.work.original_language || undefined}>
          {originalTitle}
        </p>
      {/if}
      <p class="dateline">{mediaDetailFacts(detail)}</p>
      <section class="standing" aria-label="Progress through the record">
        <p class="count">{mediaDetailCount(detail)}</p>
        {#if dates}<p class="dateline">{dates}</p>{/if}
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
              <span class="progress-pct">{Math.round(progress)}%</span>
            </div>
          {:else}
            <p class="dateline">Total not reported</p>
          {/if}
        {/if}
      </section>
    </div>
    {#if detail.item.rating != null}
      <p class="rating">
        <span class="rating-value">{detail.item.rating.toFixed(1)}</span>
        <small>/10</small>
      </p>
    {/if}
  </header>
  <Rule variant="double" />

  <div class="record-grid" class:with-aside={credits.length || related.length}>
    <div class="column">
      {#if description}
        <RuledSection label="About">
          <p class="description">{description}</p>
        </RuledSection>
      {/if}
      {#if percents.length > 1}
        <RuledSection label="Progress history">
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
        </RuledSection>
      {/if}
      <RuledSection label="History">
        {#if history.length}
          <p class="panel-meta">{mediaHistorySources(detail)}</p>
          <ol class="history">
            {#each history.slice(0, MEDIA_HISTORY_DAYS) as day (day.date)}
              <li><time>{day.date}</time><span>{day.summary}</span></li>
            {/each}
          </ol>
          {#if history.length > MEDIA_HISTORY_DAYS}
            <p class="panel-meta more">
              Latest {MEDIA_HISTORY_DAYS} of {history.length} days
            </p>
          {/if}
        {:else}
          <EmptyNote text="No dated history recorded." />
        {/if}
      </RuledSection>
    </div>
    {#if credits.length || related.length}
      <div class="column">
        {#if related.length}
          <RuledSection label="Related titles">
            <ul>
              {#each related as title (title.id)}
                <li>
                  <a href={title.href}>{title.title}</a>
                  <small>{title.detail}</small>
                </li>
              {/each}
            </ul>
          </RuledSection>
        {/if}
        {#if credits.length}
          <RuledSection label="Credits">
            <ul>
              {#each credits as credit (credit)}<li>{credit}</li>{/each}
            </ul>
          </RuledSection>
        {/if}
      </div>
    {/if}
  </div>
</article>

<style>
  .almanac-media-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap-section, var(--space-4));
    min-width: 0;
    color: var(--almanac-ink);
    font-family: var(--almanac-font-serif);
  }
  .almanac-media-detail > * {
    min-width: 0;
  }
  h1,
  p {
    margin: 0;
  }
  .detail-head {
    display: flex;
    gap: var(--space-4);
    align-items: flex-start;
    min-width: 0;
  }
  .head-copy {
    flex: 1;
    min-width: 0;
  }
  .cover {
    flex: 0 0 auto;
    width: 9rem;
    max-height: 13rem;
    object-fit: cover;
    border: 1px solid var(--almanac-rule-soft);
  }
  .kicker {
    margin-bottom: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }
  h1 {
    max-width: 40ch;
    font-size: var(--almanac-type-headline);
    font-weight: 700;
    line-height: 1.15;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  .original-title {
    margin-top: var(--space-1);
    font-size: var(--almanac-type-subhead);
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
  }
  .dateline {
    margin-top: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-label);
    font-variant-numeric: tabular-nums;
  }
  .standing {
    margin-top: var(--space-3);
  }
  .count {
    font-size: var(--almanac-type-subhead);
    font-weight: 700;
  }
  .progress-line {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    max-width: 24rem;
    margin-top: var(--space-2);
  }
  /* The hairline progress rule: Grapher's thick bar drawn the broadsheet's
     way — a thin track over the soft rule, the accent filling it. */
  .progress {
    flex: 1;
    height: 3px;
    background: var(--almanac-rule-soft);
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--almanac-accent);
  }
  .progress-pct {
    color: var(--almanac-accent);
    font-family: var(--font-sans);
    font-size: var(--type-label);
    font-variant-numeric: tabular-nums;
  }
  /* The rating reads as a large serif figure on the paper, not a glass tile. */
  .rating {
    display: flex;
    align-items: baseline;
    gap: 0.2em;
    color: var(--almanac-accent);
    font-size: 2.75rem;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
  }
  .rating-value {
    font-variant-numeric: tabular-nums;
  }
  .rating small {
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: 0.75rem;
    font-weight: 400;
  }
  .record-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gap-section, var(--space-4));
  }
  .record-grid.with-aside {
    grid-template-columns: minmax(0, 2fr) minmax(16rem, 1fr);
  }
  .column {
    display: grid;
    align-content: start;
    gap: var(--gap-section, var(--space-4));
    min-width: 0;
  }
  .description {
    max-width: 68ch;
    line-height: 1.6;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .panel-meta {
    margin: calc(-1 * var(--space-1)) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .panel-meta.more {
    margin-top: var(--space-2);
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-top: 1px solid var(--almanac-rule-soft);
    padding: var(--space-2) 0;
    font-size: var(--type-label);
    overflow-wrap: anywhere;
  }
  .history li {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr);
    gap: var(--space-3);
  }
  time {
    color: var(--almanac-ink-muted);
    font-variant-numeric: tabular-nums;
  }
  li a {
    display: flex;
    align-items: center;
    min-height: var(--control-target-min);
    color: var(--almanac-ink);
    font-weight: 700;
    text-decoration: none;
  }
  li a:hover {
    color: var(--almanac-accent);
  }
  li a:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }
  li small {
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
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
    .detail-head {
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
