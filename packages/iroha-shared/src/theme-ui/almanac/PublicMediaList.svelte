<script lang="ts">
  // Almanac's media list: the archive's titles as ruled rows on the
  // broadsheet — a portrait cover, or a lettered paper block when a work has
  // none — the title in the theme's serif (CJK titles wrap, never overflow),
  // and the meta line in small caps. The rows and the month/year grouping
  // arrive through the shared PublicMediaRow contract, the same one
  // Grapher's list renders, so nothing the archive publishes is lost; only
  // the composition is Almanac's own.
  import { publicCoverImage } from "../../domain/public-media";
  import type { PublicMediaRow } from "../../domain/public-media";

  let { label, rows }: { label: string; rows: PublicMediaRow[] } = $props();

  // The server orders one year newest first, with a coarse date at the end of
  // its own month or year, so walking the list keeps that order: a heading opens
  // the period, and the rows under it belong to it. The adapter supplies the
  // heading because it owns the date rule: a year-precision row opens a year
  // heading, everything else a month heading, and undated rows fall into their
  // own trailing group.
  const groups = $derived.by(() => {
    const out: { key: string; label: string; rows: PublicMediaRow[] }[] = [];
    for (const row of rows) {
      let group = out.at(-1);
      if (!group || group.key !== row.groupKey) {
        group = { key: row.groupKey, label: row.groupLabel, rows: [] };
        out.push(group);
      }
      group.rows.push(row);
    }
    return out;
  });

  /** The lettered block's character: the title's first grapheme. */
  function coverLetter(title: string): string {
    return [...title.trim()][0] ?? "?";
  }

  /** A stable hue for the lettered block, hashed from the whole title, so the
   * same work always blocks in the same colour at every width and mode. */
  function titleHue(title: string): number {
    let hash = 0;
    for (const character of title) {
      hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
    }
    return hash % 360;
  }
</script>

<section class="media-list-frame" aria-label={label}>
  <ul class="media-list">
    {#each groups as group (group.key)}
      <li class="period-heading"><h3>{group.label}</h3></li>
      {#each group.rows as row (row.id)}
        {@const cover = publicCoverImage(row.coverUrl)}
        <li class="media-row">
          <span class="media-cover">
            {#if cover}
              <img
                src={cover.src}
                width={cover.width}
                height={cover.height}
                loading={cover.loading}
                decoding={cover.decoding}
                alt={cover.alt}
                referrerpolicy="no-referrer"
              />
            {:else}
                <span
                  class="media-cover-letter"
                  style={`--h:${titleHue(row.title)}`}
                  aria-hidden="true"
                >{coverLetter(row.originalTitle ?? row.title)}</span
              >
            {/if}
          </span>
          <div class="media-main">
            {#if row.originalTitle}
              <span class="media-title" lang={row.originalLanguage ?? undefined}
                >{row.originalTitle}</span
              >
              <span class="media-resolved">{row.title}</span>
            {:else}
              <span class="media-title">{row.title}</span>
            {/if}
            <span class="media-meta"
              >{[row.format, row.status, row.progress?.label]
                .filter(Boolean)
                .join(" · ")}
              {#if row.dateText && row.dateTime}
                · {row.dateLabel}
                <time datetime={row.dateTime}>{row.dateText}</time>
              {/if}</span
            >
            {#if row.progress?.bar}
              <progress
                class="media-progress"
                value={row.progress.bar.value}
                max={row.progress.bar.max}
                aria-label={row.progress.label}
              ></progress>
            {/if}
          </div>
        </li>
      {/each}
    {/each}
  </ul>
</section>

<style>
  .media-list-frame {
    min-inline-size: 0;
  }
  .media-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .media-row {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    padding: var(--space-3) 0;
    border-block-end: 1px solid var(--almanac-rule-soft);
  }
  .period-heading {
    margin: var(--space-4) 0 0;
    padding-block-end: var(--space-1);
    border-block-end: 1px solid var(--almanac-rule-soft);
  }
  .period-heading:first-child {
    margin-block-start: 0;
  }
  .period-heading h3 {
    margin: 0;
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 400;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .media-cover {
    flex: 0 0 auto;
    inline-size: 60px;
    block-size: 80px;
    overflow: hidden;
    border: 1px solid var(--almanac-rule-soft);
    background: var(--almanac-paper);
  }
  .media-cover img {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
  /* The lettered paper block stands in for a missing cover (prototype's
     .cv): the title's first grapheme on a paper block tinted by the title's
     stable hue, framed by the soft rule. */
  .media-cover-letter {
    display: grid;
    place-items: center;
    inline-size: 100%;
    block-size: 100%;
    font-family: var(--almanac-font-serif);
    font-size: 1.75rem;
    font-style: italic;
    font-weight: 700;
    background: hsl(var(--h) 30% 78%);
    color: hsl(var(--h) 45% 25%);
  }
  :global(html[data-theme="dark"]) .media-cover-letter {
    background: hsl(var(--h) 22% 24%);
    color: hsl(var(--h) 50% 78%);
  }
  .media-main {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .media-title {
    display: block;
    font-family: var(--almanac-font-serif);
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--almanac-ink);
  }
  .media-resolved {
    display: block;
    margin-block-start: 0.1rem;
    font-family: var(--font-sans);
    font-size: 0.82rem;
    line-height: 1.35;
    color: var(--almanac-ink-muted);
  }
  /* The meta line reads small caps: format, status, counted progress and
     the date, on one letterspaced line. */
  .media-meta {
    display: block;
    margin-block-start: var(--space-1);
    font-family: var(--font-sans);
    font-size: 0.6875rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--almanac-ink-muted);
  }
  .media-meta time {
    font-variant-numeric: tabular-nums;
  }
  /* Native progress keeps its role and value announcement; only the track
     and the filled bar are painted here, as the prototype's hairline
     .prog. The two vendor pseudo-elements cannot share a rule: grouping
     them makes the whole rule invalid. */
  .media-progress {
    appearance: none;
    border: 0 solid;
    overflow: clip;
    display: block;
    inline-size: 100%;
    block-size: 3px;
    max-inline-size: 12rem;
    margin-block-start: var(--space-2);
    border-radius: 0px;
    background: var(--almanac-rule-soft);
  }
  .media-progress::-webkit-progress-bar {
    background: transparent;
  }
  .media-progress::-webkit-progress-value {
    background: var(--almanac-accent);
  }
  .media-progress::-moz-progress-bar {
    background: var(--almanac-accent);
  }
</style>
