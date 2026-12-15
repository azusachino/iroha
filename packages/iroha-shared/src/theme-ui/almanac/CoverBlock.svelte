<script lang="ts">
  // The Almanac cover block: a portrait cover image, or the lettered paper
  // block when the work has none — the title's first grapheme on a paper
  // block tinted by the title's stable hue, framed by the soft rule. One
  // composition for every Almanac list (prototype's .cv), so the media tabs
  // and the books tab never grow second versions.
  import { publicCoverImage } from "../../domain/public-media";
  import { coverLetter, titleHue } from "./cover";

  let {
    /** The same-origin cover path; absent means the lettered block. */
    coverUrl,
    /** The resolved title; drives the lettered block's hue. */
    title,
    /** The work's own title; its first grapheme is the block's letter. */
    originalTitle,
  }: {
    coverUrl?: string | null;
    title: string;
    originalTitle?: string | null;
  } = $props();

  const cover = $derived(publicCoverImage(coverUrl));
</script>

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
      style={`--h:${titleHue(title)}`}
      aria-hidden="true"
      >{coverLetter(originalTitle ?? title)}</span
    >
  {/if}
</span>

<style>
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
</style>
