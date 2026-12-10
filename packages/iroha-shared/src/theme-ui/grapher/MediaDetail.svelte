<script lang="ts">
  import type { MediaDetailThemeProps } from "../../domain/media";
  import EmptyNote from "../../components/EmptyNote.svelte";
  import PanelFrame from "../../components/PanelFrame.svelte";
  import BarChart from "../components/BarChart.svelte";
  import MediaUpdateList from "../components/MediaUpdateList.svelte";
  import { mediaEventLabel, secondaryOriginalTitle } from "../../domain/media";

  let { detail, progress, hasKnownTotal, theme }: MediaDetailThemeProps = $props();
  const progressEvents = $derived(
    detail.events.filter((event) => event.progress_percent != null),
  );
  const provenanceRows = $derived(
    [
      { label: "People", value: String(detail.creators.length) },
      { label: "Relations", value: String(detail.relations.length) },
      { label: "Events", value: String(detail.events.length) },
      { label: "Provider updates", value: String(detail.updates.length) },
    ].filter((row) => row.value !== "0"),
  );
</script>

<article
  class="grapher-media-detail"
  data-theme={theme}
  aria-labelledby="grapher-media-detail-title"
>
  <header class="detail-header">
    <div>
      <p class="kicker">Library / item record</p>
      <h1 id="grapher-media-detail-title">{detail.item.title}</h1>
      {#if secondaryOriginalTitle(detail.item.title, detail.item.original_title)}
        <p class="original-title">
          {secondaryOriginalTitle(detail.item.title, detail.item.original_title)}
        </p>
      {/if}
      <p>
        {detail.item.media_type.replaceAll("_", " ")} · {detail.item.status ||
          "untracked"}
      </p>
    </div>
    {#if detail.item.rating != null}<strong class="rating"
        >{detail.item.rating.toFixed(1)}<small>/10</small></strong
      >{/if}
  </header>
  {#if detail.item.cover_image_url}<img
      class="cover"
      src={detail.item.cover_image_url}
      alt=""
      referrerpolicy="no-referrer"
    />{/if}
  <PanelFrame title="Progress through the record">
    {#snippet meta()}
      {#if hasKnownTotal}
        <strong class="progress-pct">{Math.round(progress)}%</strong>
      {:else}
        <span>Total not reported</span>
      {/if}
    {/snippet}
    {#if hasKnownTotal}
      <div class="progress">
        <span style={`width:${Math.min(Math.max(progress, 0), 100)}%`}></span>
      </div>
    {/if}
    <p class="muted">
      {detail.progress?.position ?? 0}{detail.progress?.total != null
        ? ` / ${detail.progress.total}`
        : ""}
      {detail.progress?.unit || ""}
    </p>
  </PanelFrame>
  {#if progressEvents.length}
    <PanelFrame title="Progress history">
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
    </PanelFrame>
  {/if}
  <div class="record-grid">
    <PanelFrame title="Event log">
      {#snippet meta()}
        <span>{detail.events.length} exact events</span>
      {/snippet}
      {#if detail.events.length}<ol>
          {#each detail.events.slice(0, 20) as event (event.id)}<li>
              <time>{event.event_at?.slice(0, 10) || "Undated"}</time><span
                >{mediaEventLabel(event.event_type)}</span
              >{#if event.progress_percent != null}<strong
                  >{Math.round(event.progress_percent)}%</strong
                >{/if}
            </li>{/each}
        </ol>{:else}<EmptyNote text="No exact events recorded." />{/if}
    </PanelFrame>
    {#if detail.updates.length}
      <PanelFrame title="Provider record">
        {#snippet meta()}
          <span>{detail.updates.length} dated updates</span>
        {/snippet}
        <MediaUpdateList updates={detail.updates} />
      </PanelFrame>
    {/if}
    <PanelFrame title="Held in context">
      {#snippet meta()}
        <span>Provenance</span>
      {/snippet}
      <dl>
        {#each provenanceRows as row (row.label)}
          <div>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        {/each}
        <div>
          <dt>Work kind</dt>
          <dd>{detail.work.work_kind}</dd>
        </div>
      </dl>
    </PanelFrame>
  </div>
</article>

<style>
  .grapher-media-detail {
    display: grid;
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
    justify-content: space-between;
    gap: 1rem;
    align-items: end;
    border-bottom: 1px solid var(--border);
    padding-bottom: 1.5rem;
  }
  .detail-header p:last-child,
  .muted,
  dt {
    color: var(--text-muted);
    font-size: 0.7rem;
  }
  .rating {
    display: flex;
    align-items: baseline;
    gap: 0.2em;
    color: var(--accent);
    font-family: var(--font-sans);
    font-size: 3.5rem;
    letter-spacing: -0.04em;
    white-space: nowrap;
  }
  .rating small {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    letter-spacing: 0;
  }
  .cover {
    width: 9rem;
    max-height: 13rem;
    object-fit: cover;
    border: 1px solid var(--border);
  }
  .progress-pct {
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
  }
  .progress {
    height: 0.75rem;
    margin: 1.5rem 0 0.65rem;
    background: var(--surface-3);
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .record-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(16rem, 0.8fr);
    gap: 1rem;
  }
  .record-grid > * {
    min-width: 0;
  }
  ol {
    margin: 0.8rem 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr) auto;
    gap: 0.8rem;
    border-top: 1px solid var(--border);
    padding: 0.7rem 0;
    font-size: 0.72rem;
  }
  li time {
    color: var(--text-muted);
  }
  li strong {
    color: var(--accent);
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.8rem;
    margin: 1rem 0 0;
  }
  dd {
    margin: 0.25rem 0 0;
    font-size: 0.85rem;
  }
  @media (max-width: 768px) {
    .detail-header,
    .record-grid {
      display: grid;
    }
    .record-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    li {
      grid-template-columns: 5.5rem minmax(0, 1fr) auto;
    }
  }
</style>
