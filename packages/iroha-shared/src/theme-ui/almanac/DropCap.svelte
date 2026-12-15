<script lang="ts">
  // The Almanac briefing lede: one paragraph whose first letter is set as a
  // drop cap in the accent, the prototype's `.lede::first-letter`.
  let { text }: { text: string } = $props();
</script>

<p class="lede">{text}</p>

<style>
  .lede {
    margin: var(--space-2) 0 0;
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-subhead);
    line-height: 1.55;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
  }
  .lede::first-letter {
    float: left;
    font-size: 3.2em;
    line-height: 0.85;
    padding: 0.06em 0.12em 0 0;
    font-weight: 700;
    color: var(--almanac-accent);
  }
</style>
