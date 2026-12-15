<script lang="ts">
  // Almanac's media record detail: the work as an almanac entry — a
  // small-caps kicker over the serif title with the original title and the
  // type/status line under it, the rating as a large serif figure, the
  // cover, the progress as a ruled section with a hairline bar, the shared
  // progress-history chart and provider update list on the paper, and the
  // event log and provenance as ruled lists. It implements the same
  // MediaDetailThemeProps view contract as Grapher's MediaDetail
  // composition — identical props, the same sections and headings, the same
  // event wording — and reuses the shared helpers (mediaEventWording,
  // secondaryOriginalTitle, mediaProvenanceRows) and the shared charts; it
  // derives nothing the page has not already decided.
  import type { MediaDetailThemeProps } from "../../domain/media";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import BarChart from "../components/BarChart.svelte";
  import MediaUpdateList from "../components/MediaUpdateList.svelte";
  import { mediaProvenanceRows } from "../components/media-summary";
  import { mediaEventWording, secondaryOriginalTitle } from "../../domain/media";
  import Rule from "./Rule.svelte";
  import RuledSection from "./RuledSection.svelte";

  let { detail, progress, hasKnownTotal, theme }: MediaDetailThemeProps =
    $props();
  const headingId = $props.id();

  const progressEvents = $derived(
    detail.events.filter((event) => event.progress_percent != null),
  );
  const provenanceRows = $derived(mediaProvenanceRows(detail));
</script>

<article
  class="almanac-media-detail"
  data-composition="almanac-media-detail"
  data-theme={theme}
  aria-labelledby={headingId}
>
  <header class="detail-head">
    <div class="head-copy">
      <p class="kicker">Library / item record</p>
      <h1 id={headingId}>{detail.item.title}</h1>
      {#if secondaryOriginalTitle(detail.item.title, detail.item.original_title)}
        <p class="original-title">
          {secondaryOriginalTitle(detail.item.title, detail.item.original_title)}
        </p>
      {/if}
      <p class="dateline">
        {detail.item.media_type.replaceAll("_", " ")} · {detail.item.status ||
          "untracked"}
      </p>
    </div>
    {#if detail.item.rating != null}
      <p class="rating">
        <span class="rating-value">{detail.item.rating.toFixed(1)}</span>
        <small>/10</small>
      </p>
    {/if}
  </header>
  <Rule variant="double" />

  {#if detail.item.cover_image_url}<img
      class="cover"
      src={detail.item.cover_image_url}
      alt=""
      referrerpolicy="no-referrer"
    />{/if}

  <RuledSection label="Progress through the record">
    <div class="progress-meta">
      {#if hasKnownTotal}
        <strong class="progress-pct">{Math.round(progress)}%</strong>
      {:else}
        <span class="progress-unknown">Total not reported</span>
      {/if}
    </div>
    {#if hasKnownTotal}
      <div
        class="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        aria-label="Progress through the record"
      >
        <span style={`width:${Math.min(Math.max(progress, 0), 100)}%`}></span>
      </div>
    {/if}
    <p class="muted">
      {detail.progress?.position ?? 0}{detail.progress?.total != null
        ? ` / ${detail.progress.total}`
        : ""}
      {detail.progress?.unit || ""}
    </p>
  </RuledSection>

  {#if progressEvents.length}
    <RuledSection label="Progress history">
      <BarChart
        categories={progressEvents.map(
          (event, index) =>
            event.event_at?.slice(0, 10) || `Event ${index + 1}`,
        )}
        primary={{
          name: "Complete",
          values: progressEvents.map((event) => event.progress_percent ?? 0),
          color: "var(--accent)",
          formatter: (value) => `${Math.round(value)}%`,
        }}
        primaryType="line"
        height={260}
      />
    </RuledSection>
  {/if}

  <div class="record-grid">
    <RuledSection label="Event log">
      <p class="panel-meta">{detail.events.length} exact events</p>
      {#if detail.events.length}
        <ol>
          {#each detail.events.slice(0, 20) as event (event.id)}
            <li>
              <time>{event.event_at?.slice(0, 10) || "Undated"}</time><span
                >{mediaEventWording(event)}</span
              >
            </li>
          {/each}
        </ol>
      {:else}
        <EmptyNote text="No exact events recorded." />
      {/if}
    </RuledSection>
    {#if detail.updates.length}
      <RuledSection label="Provider record">
        <p class="panel-meta">{detail.updates.length} dated updates</p>
        <MediaUpdateList updates={detail.updates} />
      </RuledSection>
    {/if}
    <RuledSection label="Held in context">
      <p class="panel-meta">Provenance</p>
      <dl>
        {#each provenanceRows as row (row.label)}
          <div>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        {/each}
      </dl>
    </RuledSection>
  </div>
</article>

<style>
  .almanac-media-detail {
    /* The composition paints the paper for everything inside it: the shared
       progress-history chart and provider update list read the generic
       tokens, so they resolve to paper, hairlines and ink, flat, with no
       card shadow. Under Grapher this block never renders. */
    --surface: var(--almanac-paper);
    --surface-2: color-mix(
      in srgb,
      var(--almanac-rule-soft) 40%,
      var(--almanac-paper)
    );
    --surface-3: color-mix(
      in srgb,
      var(--almanac-rule-soft) 55%,
      var(--almanac-paper)
    );
    --border: var(--almanac-rule-soft);
    --text: var(--almanac-ink);
    --text-muted: var(--almanac-ink-muted);
    --bg: var(--almanac-paper);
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
  .kicker {
    margin-bottom: var(--space-1);
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }
  h1 {
    max-width: 22ch;
    font-size: var(--almanac-type-headline);
    font-weight: 700;
    line-height: 1.15;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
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
  .detail-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    align-items: end;
    min-width: 0;
  }
  .head-copy {
    min-width: 0;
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
  .cover {
    width: 9rem;
    max-height: 13rem;
    object-fit: cover;
    border: 1px solid var(--almanac-rule-soft);
  }
  .progress-meta {
    display: flex;
    align-items: baseline;
  }
  .progress-pct {
    color: var(--almanac-accent);
    font-size: var(--almanac-type-subhead);
    font-variant-numeric: tabular-nums;
  }
  .progress-unknown {
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-label);
  }
  /* The hairline progress rule: Grapher's thick bar drawn the broadsheet's
     way — a thin track over the soft rule, the accent filling it. */
  .progress {
    height: 3px;
    margin: var(--space-2) 0;
    background: var(--almanac-rule-soft);
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--almanac-accent);
  }
  .muted {
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
  }
  .panel-meta {
    margin: calc(-1 * var(--space-1)) 0 var(--space-2);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }
  .record-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(16rem, 0.8fr);
    gap: var(--space-4);
  }
  .record-grid > :global(.ruled-section:last-child) {
    grid-column: 1 / -1;
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr);
    gap: 0.8rem;
    border-top: 1px solid var(--almanac-rule-soft);
    padding: 0.7rem 0;
    font-size: 0.72rem;
  }
  li time {
    color: var(--almanac-ink-muted);
    font-variant-numeric: tabular-nums;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.8rem;
    margin: 0;
  }
  dt {
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  dd {
    margin: 0.25rem 0 0;
    font-size: 0.85rem;
  }
  @media (max-width: 768px) {
    .detail-head,
    .record-grid {
      display: grid;
    }
    .record-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .record-grid > :global(.ruled-section:last-child) {
      grid-column: auto;
    }
    li {
      grid-template-columns: 5.5rem minmax(0, 1fr);
    }
  }
</style>
